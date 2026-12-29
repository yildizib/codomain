"use client";

import type {
  SiteCatalogEntry,
  SiteLifecycleRequest,
  SiteLifecycleResult,
} from "@codomain/contracts/sites";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { createPanelApi } from "../../src/api-client";

export const api = createPanelApi();
export const siteCatalogKey = ["sites", "lifecycle"] as const;

/** One query cache for a page; reads are not retried on their own. */
export function SitesQueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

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

const units = ["B", "KB", "MB", "GB", "TB", "PB"] as const;

/** Bytes as text in the given language, for example "12.5 MB". */
export function formatBytes(bytes: string, language: string): string {
  let value = Number(bytes);
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const number = new Intl.NumberFormat(language, {
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value);
  return `${number} ${units[unit]}`;
}
