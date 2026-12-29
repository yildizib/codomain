"use client";

import type {
  SiteCatalogEntry,
  SiteLifecycleRequest,
  SiteLifecycleResult,
} from "@codomain/contracts/sites";
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { createPanelApi } from "../../src/api-client";

export const api = createPanelApi();
export const siteCatalogKey = ["sites", "lifecycle"] as const;

export function useSiteCatalog() {
  return useQuery({
    queryKey: siteCatalogKey,
    queryFn: async ({ signal }): Promise<SiteCatalogEntry[]> => {
      const { data } = await api.GET("/api/v1/sites/lifecycle", { signal });
      if (!data) throw new Error("The site list could not be loaded.");
      return data;
    },
  });
}

export type LifecycleOutcome =
  | { kind: "done"; result: SiteLifecycleResult }
  | { kind: "sign-in" }
  | { kind: "failed" };

/**
 * Sends one site lifecycle request. The idempotency key is kept until the
 * server answered, so a repeated click after a lost response is a retry of the
 * same request, never a second one.
 */
export function useSiteLifecycle() {
  const pending = useRef<{ input: string; key: string } | undefined>(undefined);
  return async (body: SiteLifecycleRequest): Promise<LifecycleOutcome> => {
    try {
      const { data: session } = await api.GET("/api/v1/account/session");
      if (!session?.verified) return { kind: "sign-in" };
      const input = JSON.stringify(body);
      if (pending.current?.input !== input)
        pending.current = { input, key: crypto.randomUUID() };
      const { data, response } = await api.POST("/api/v1/sites/lifecycle", {
        params: { header: { "Idempotency-Key": pending.current.key } },
        headers: { "X-CSRF-Token": session.csrfToken },
        body,
      });
      if (data || response.status < 500) pending.current = undefined;
      return data ? { kind: "done", result: data } : { kind: "failed" };
    } catch {
      return { kind: "failed" };
    }
  };
}
