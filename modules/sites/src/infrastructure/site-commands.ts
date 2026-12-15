import { isIP } from "node:net";
import type { EntityManager } from "typeorm";
import { AllocateSite } from "../application/allocate-site.js";
import { ChangeSiteAddress } from "../application/change-site-address.js";
import { normalizePlatformLabel } from "../domain/site-address.js";
import { PostgresSiteAddress } from "./postgres-site-address.js";
import { PostgresSiteAllocation } from "./postgres-site-allocation.js";
import { PostgresSiteTrash } from "./postgres-site-trash.js";

export function readPlatformAddresses(
  env: NodeJS.ProcessEnv,
  panelOrigin: string,
) {
  const suffix = (env.CODOMAIN_SITE_SUFFIX || "codomain.test").toLowerCase();
  if (
    suffix.length > 253 ||
    !suffix.includes(".") ||
    isIP(suffix) ||
    !suffix
      .split(".")
      .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  ) {
    throw new Error("Invalid platform site suffix.");
  }
  const labels = new Set(["panel"]);
  for (const value of env.CODOMAIN_RESERVED_SITE_LABELS
    ? env.CODOMAIN_RESERVED_SITE_LABELS.split(",")
    : []) {
    const label = normalizePlatformLabel(value.trim());
    if (!label) throw new Error("Invalid reserved site label.");
    labels.add(label);
  }
  const hostname = new URL(panelOrigin).hostname;
  if (hostname.endsWith(`.${suffix}`)) {
    const label = hostname.slice(0, -(suffix.length + 1));
    if (!label.includes(".")) labels.add(label);
  }
  return { suffix, labels };
}

type AllocationPorts = ConstructorParameters<typeof PostgresSiteAllocation>[1];
type AddressPorts = ConstructorParameters<typeof PostgresSiteAddress>[1];
type TrashPorts = ConstructorParameters<typeof PostgresSiteTrash>[1];
type SiteCommandPorts = Pick<AllocationPorts, "createDraft"> &
  Pick<AddressPorts, "addressChangeLimit" | "rotateDraftLink"> &
  TrashPorts & {
    recordCreation: AllocationPorts["recordActivity"];
  };

export function createSiteCommands(
  manager: EntityManager,
  ports: SiteCommandPorts,
  addresses: ReturnType<typeof readPlatformAddresses>,
) {
  const allocation = new PostgresSiteAllocation(
    manager,
    {
      lockCapacity: ports.lockCapacity,
      lockEligibleOwner: ports.lockEligibleOwner,
      createDraft: ports.createDraft,
      recordActivity: ports.recordCreation,
    },
    addresses.labels,
  );
  return {
    allocation: new AllocateSite(allocation),
    address: new ChangeSiteAddress(
      new PostgresSiteAddress(
        manager,
        {
          lockEligibleOwner: ports.lockEligibleOwner,
          addressChangeLimit: ports.addressChangeLimit,
          ...(ports.rotateDraftLink && {
            rotateDraftLink: ports.rotateDraftLink,
          }),
          availableLabels: (labels) => allocation.availableLabels(labels),
        },
        addresses.labels,
      ),
    ),
    trash: new PostgresSiteTrash(manager, ports),
    hostname: (label: string) => `${label}.${addresses.suffix}`,
  };
}
