import {
  normalizePlatformLabel,
  siteDescription,
  siteName,
} from "../domain/site-address.js";

export interface SiteOwner {
  accountId: string;
  channel: "panel" | "mcp";
}

export interface NewSite {
  owner: SiteOwner;
  name: string;
  nameKey: string;
  label: string;
  description: string | null;
}

export type SiteAllocation =
  | { status: "created"; siteId: string; draftId: string }
  | { status: "capacity"; limit: number; inUse: number }
  | { status: "name-unavailable" | "address-unavailable" | "owner-ineligible" };

export interface SiteAllocationStore {
  create(command: NewSite): Promise<SiteAllocation>;
  availableLabels(labels: string[]): Promise<string[]>;
}

export class AllocateSite {
  constructor(private readonly allocation: SiteAllocationStore) {}

  async create(
    owner: SiteOwner,
    input: { name: string; label: string; description?: string },
  ) {
    const name = siteName(input.name);
    if (!name) return { status: "invalid-name" } as const;
    const label = normalizePlatformLabel(input.label);
    if (!label) return { status: "invalid-address" } as const;
    const description =
      input.description === undefined
        ? null
        : siteDescription(input.description);
    if (description === undefined)
      return { status: "invalid-description" } as const;
    const result = await this.allocation.create({
      owner,
      name: name.display,
      nameKey: name.ownerKey,
      label,
      description,
    });
    if (result.status === "created") return { ...result, label };
    if (result.status !== "address-unavailable") return result;
    return {
      ...result,
      suggestions: await suggestSiteLabels(this.allocation, label),
    };
  }
}

export async function suggestSiteLabels(
  allocation: Pick<SiteAllocationStore, "availableLabels">,
  label: string,
): Promise<string[]> {
  const candidate = (suffix: string) =>
    `${label.slice(0, 31 - suffix.length).replace(/-$/, "")}-${suffix}`;
  const choices = await allocation.availableLabels(
    Array.from({ length: 20 }, (_, index) => candidate(String(index + 2))),
  );
  if (choices.length < 5)
    choices.push(
      ...(await allocation.availableLabels([
        ...new Set(
          Array.from({ length: 20 }, () =>
            candidate(crypto.randomUUID().slice(0, 8)),
          ),
        ),
      ])),
    );
  if (choices.length < 5)
    throw new Error("Unable to find five available platform labels.");
  return choices.slice(0, 5);
}
