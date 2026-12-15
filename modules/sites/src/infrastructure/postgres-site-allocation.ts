import { randomUUID } from "node:crypto";
import {
  In,
  IsNull,
  MoreThan,
  Not,
  QueryFailedError,
  type DataSource,
  type EntityManager,
} from "typeorm";
import type {
  NewSite,
  SiteAllocation,
  SiteAllocationStore,
  SiteOwner,
} from "../application/allocate-site.js";
import { hostnameClaims, sites } from "./site-schema.js";
import { claimHostname } from "./hostname-claims.js";

interface SiteAllocationPorts {
  lockCapacity(
    manager: EntityManager,
    accountId: string,
  ): Promise<{
    limit: number;
    inUse: number;
    allocate(): Promise<void>;
  }>;
  lockEligibleOwner(
    manager: EntityManager,
    accountId: string,
  ): Promise<boolean>;
  createDraft(
    manager: EntityManager,
    siteId: string,
    at: Date,
  ): Promise<string>;
  recordActivity(
    manager: EntityManager,
    owner: SiteOwner,
    siteId: string,
    at: Date,
  ): Promise<void>;
}

export class PostgresSiteAllocation implements SiteAllocationStore {
  constructor(
    private readonly database: Pick<
      DataSource,
      "transaction" | "getRepository"
    >,
    private readonly ports: SiteAllocationPorts,
    private readonly mandatoryLabels: ReadonlySet<string>,
  ) {}

  async create(command: NewSite): Promise<SiteAllocation> {
    if (this.mandatoryLabels.has(command.label))
      return { status: "address-unavailable" };
    try {
      return await this.database.transaction(async (manager) => {
        const { owner } = command;
        const capacity = await this.ports.lockCapacity(
          manager,
          owner.accountId,
        );
        if (!(await this.ports.lockEligibleOwner(manager, owner.accountId)))
          return { status: "owner-ineligible" };
        if (capacity.inUse >= capacity.limit)
          return {
            status: "capacity",
            limit: capacity.limit,
            inUse: capacity.inUse,
          };
        const siteId = randomUUID();
        const at = new Date();
        await manager.getRepository(sites).insert({
          id: siteId,
          accountId: owner.accountId,
          name: command.name,
          nameKey: command.nameKey,
          description: command.description,
          createdAt: at,
          state: "offline",
        });
        await claimHostname(manager, command.label, siteId, at);
        const draftId = await this.ports.createDraft(manager, siteId, at);
        await capacity.allocate();
        await this.ports.recordActivity(manager, owner, siteId, at);
        return { status: "created", siteId, draftId };
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driver: unknown = error.driverError;
        if (
          driver &&
          typeof driver === "object" &&
          "code" in driver &&
          "constraint" in driver
        ) {
          if (
            driver.code === "23505" &&
            driver.constraint === "pk_sites_hostname_label"
          )
            return { status: "address-unavailable" };
          if (
            driver.code === "23505" &&
            driver.constraint === "uq_sites_owner_name"
          )
            return { status: "name-unavailable" };
          if (
            driver.code === "23503" &&
            driver.constraint === "fk_usage_site_capacity_account"
          )
            return { status: "owner-ineligible" };
        }
      }
      throw error;
    }
  }

  async availableLabels(labels: string[]): Promise<string[]> {
    const candidates = labels.filter(
      (label) => !this.mandatoryLabels.has(label),
    );
    if (!candidates.length) return [];
    const label = In(candidates);
    const claims = await this.database.getRepository(hostnameClaims).findBy([
      { label, reserved: true },
      { label, siteId: Not(IsNull()) },
      { label, expiresAt: MoreThan(new Date()) },
    ]);
    const claimed = new Set(claims.map(({ label }) => label));
    return candidates.filter((label) => !claimed.has(label));
  }
}
