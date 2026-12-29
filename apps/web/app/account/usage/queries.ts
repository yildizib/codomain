import { useQuery } from "@tanstack/react-query";
import type { UsageReportQuery } from "@codomain/contracts/sites";
import { createPanelApi } from "../../../src/api-client";

const api = createPanelApi();

/** Throw when a read has no data, so the query shows its error state. */
function need<T>(data: T | undefined): T {
  if (data === undefined) throw new Error("The request failed.");
  return data;
}

export function useSites() {
  return useQuery({
    queryKey: ["sites"],
    queryFn: async ({ signal }) => {
      const { data } = await api.GET("/api/v1/sites/lifecycle", { signal });
      return need(data).filter(
        ({ state }) => state === "online" || state === "offline",
      );
    },
  });
}

export function useStorage() {
  return useQuery({
    queryKey: ["storage"],
    queryFn: async ({ signal }) => {
      const { data } = await api.GET("/api/v1/account/storage", { signal });
      return need(data);
    },
  });
}

export function reportQuery(filters: {
  period: UsageReportQuery["period"];
  from: string;
  until: string;
  siteId: string;
  surface: string;
}) {
  const { period, from, until, siteId, surface } = filters;
  return {
    period,
    from: `${from}T00:00:00Z`,
    until: `${until}T00:00:00Z`,
    ...(siteId && { siteId }),
    ...(surface === "live" || surface === "draft" || surface === "preview"
      ? { surface }
      : {}),
  } satisfies UsageReportQuery;
}

export function useUsageReport(
  query: ReturnType<typeof reportQuery> | undefined,
) {
  return useQuery({
    queryKey: ["usage", query],
    enabled: query !== undefined,
    queryFn: async ({ signal }) => {
      if (!query) throw new Error("No query.");
      const { data } = await api.GET("/api/v1/account/usage", {
        params: { query },
        signal,
      });
      return need(data);
    },
  });
}
