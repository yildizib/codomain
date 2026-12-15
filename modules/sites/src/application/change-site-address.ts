import { normalizePlatformLabel } from "../domain/site-address.js";
import {
  suggestSiteLabels,
  type SiteAllocationStore,
  type SiteOwner,
} from "./allocate-site.js";

export type SiteAddressChange =
  | { status: "changed" | "unchanged"; label: string }
  | {
      status:
        | "invalid-address"
        | "address-unavailable"
        | "not-found"
        | "owner-ineligible";
    }
  | { status: "change-limit"; limit: number };

export interface SiteAddressStore extends Pick<
  SiteAllocationStore,
  "availableLabels"
> {
  change(
    owner: SiteOwner,
    siteId: string,
    label: string,
  ): Promise<SiteAddressChange>;
}

export class ChangeSiteAddress {
  constructor(private readonly addresses: SiteAddressStore) {}

  async execute(owner: SiteOwner, siteId: string, requestedLabel: string) {
    const label = normalizePlatformLabel(requestedLabel);
    if (!label) return { status: "invalid-address" } as const;
    const result = await this.addresses.change(owner, siteId, label);
    if (result.status !== "address-unavailable") return result;
    return {
      ...result,
      suggestions: await suggestSiteLabels(this.addresses, label),
    };
  }
}
