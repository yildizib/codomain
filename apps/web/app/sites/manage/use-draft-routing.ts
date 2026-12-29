"use client";

import type { DraftRouting } from "@codomain/contracts/mcp-sites";
import { useState } from "react";
import { api, useCredentials } from "./use-site-api";

const route = "/api/v1/sites/{siteId}/draft-routing";

/** Draft routing (single-page fallback and redirects), read when first needed. */
export function useDraftRouting(siteId: string) {
  const { credentials, settle } = useCredentials(siteId);
  const [routing, setRouting] = useState<DraftRouting>();
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");

  async function load() {
    setState("loading");
    try {
      const { data } = await api.GET(route, {
        params: { path: { siteId } },
      });
      if (!data) throw new Error("Draft routing unavailable.");
      setRouting(data);
      setState("idle");
    } catch {
      setState("failed");
    }
  }

  /**
   * The draft changed elsewhere: take its revision so the next save can work.
   * Unchanged redirects keep their identity, so unsaved edits stay on screen.
   */
  async function refresh() {
    const { data } = await api.GET(route, { params: { path: { siteId } } });
    if (!data) return;
    setRouting((previous) =>
      previous &&
      JSON.stringify(previous.settings.redirects) ===
        JSON.stringify(data.settings.redirects)
        ? {
            ...data,
            settings: {
              ...data.settings,
              redirects: previous.settings.redirects,
            },
          }
        : data,
    );
  }

  /** Returns the result status; throws when the outcome is uncertain. */
  async function save(body: DraftRouting) {
    const { data, response } = await api.POST(route, {
      ...(await credentials(route, body)),
      body,
    });
    settle(route, response);
    if (!data) throw new Error("Could not save routing.");
    if (data.status === "saved" || data.status === "unchanged")
      setRouting({ ...body, draftId: data.draftId, revision: data.revision });
    // A failed refresh changes nothing: the next save reports "stale" again.
    if (data.status === "stale") await refresh().catch(() => undefined);
    return data.status;
  }

  return { routing, state, load, save };
}

export type DraftRoutingState = ReturnType<typeof useDraftRouting>;
