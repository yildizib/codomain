import { randomUUID } from "node:crypto";
import {
  IsNull,
  MoreThan,
  QueryFailedError,
  type EntityManager,
} from "typeorm";
import type { SiteOwner } from "../application/allocate-site.js";
import type {
  SiteAddressChange,
  SiteAddressStore,
} from "../application/change-site-address.js";
import { claimHostname } from "./hostname-claims.js";
import {
  hostnameClaims,
  isSiteSuspended,
  siteAddressChanges,
  sites,
} from "./site-schema.js";

export const reservationMs = 2 * 60 * 60 * 1000;
const changeWindowMs = 24 * 60 * 60 * 1000;

interface SiteAddressPorts {
  lockEligibleOwner(
    manager: EntityManager,
    accountId: string,
  ): Promise<boolean>;
  addressChangeLimit(
    manager: EntityManager,
    accountId: string,
  ): Promise<number>;
  availableLabels(labels: string[]): Promise<string[]>;
  rotateDraftLink?(
    manager: EntityManager,
    siteId: string,
    generation: number,
  ): Promise<void>;
}

export class PostgresSiteAddress implements SiteAddressStore {
  constructor(
    private readonly database: EntityManager,
    private readonly ports: SiteAddressPorts,
    private readonly mandatoryLabels: ReadonlySet<string>,
  ) {}

  availableLabels(labels: string[]) {
    return this.ports.availableLabels(labels);
  }

  async change(
    owner: SiteOwner,
    siteId: string,
    label: string,
  ): Promise<SiteAddressChange> {
    try {
      return await this.database.transaction(async (manager) => {
        if (!(await this.ports.lockEligibleOwner(manager, owner.accountId))) {
          return { status: "owner-ineligible" };
        }
        const siteRows = manager.getRepository(sites);
        const site = await siteRows.findOne({
          where: {
            id: siteId,
            accountId: owner.accountId,
            trashExpiresAt: IsNull(),
          },
          lock: { mode: "pessimistic_write" },
        });
        if (!site || isSiteSuspended(site)) return { status: "not-found" };
        const claims = manager.getRepository(hostnameClaims);
        const former = await claims.findOneByOrFail({ siteId });
        if (label === former.label) return { status: "unchanged", label };
        if (this.mandatoryLabels.has(label))
          return { status: "address-unavailable" };

        const now = new Date();
        const reversionWhere = {
          label,
          formerSiteId: siteId,
          siteId: IsNull(),
          expiresAt: MoreThan(now),
          reserved: false,
        };
        const reversion = await claims.findOne({
          where: reversionWhere,
          lock: { mode: "pessimistic_write" },
        });
        const history = manager.getRepository(siteAddressChanges);
        if (!reversion) {
          const limit = await this.ports.addressChangeLimit(
            manager,
            owner.accountId,
          );
          const count = await history.countBy({
            siteId,
            changedAt: MoreThan(new Date(now.getTime() - changeWindowMs)),
            reversion: false,
          });
          if (count >= limit) return { status: "change-limit", limit };
        }

        await claims.update(
          { label: former.label, siteId },
          {
            siteId: null,
            formerSiteId: siteId,
            expiresAt: new Date(now.getTime() + reservationMs),
          },
        );
        if (reversion) {
          const moved = await claims.update(reversionWhere, {
            siteId,
            formerSiteId: null,
            expiresAt: null,
          });
          if (moved.affected !== 1)
            throw new Error("Former site address changed during reversion.");
        } else {
          await claimHostname(manager, label, siteId, now);
        }
        await siteRows.increment({ id: siteId }, "linkGeneration", 1);
        await this.ports.rotateDraftLink?.(
          manager,
          siteId,
          site.linkGeneration + 1,
        );
        await history.insert({
          id: randomUUID(),
          siteId,
          fromLabel: former.label,
          toLabel: label,
          changedAt: now,
          reversion: reversion !== null,
        });
        return { status: "changed", label };
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driver: unknown = error.driverError;
        if (
          driver &&
          typeof driver === "object" &&
          "code" in driver &&
          "constraint" in driver &&
          driver.code === "23505" &&
          driver.constraint === "pk_sites_hostname_label"
        ) {
          return { status: "address-unavailable" };
        }
      }
      throw error;
    }
  }
}
