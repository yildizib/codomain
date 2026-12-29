"use client";

import type {
  DraftReset,
  Publication,
  VersionLifecycle,
} from "@codomain/contracts/sites";
import { useRef } from "react";
import { createPanelApi } from "../../../src/api-client";

export const api = createPanelApi();

/**
 * Session proof plus an idempotency key. The key is kept while the same
 * request is repeated after an uncertain result (a lost response or a 5xx), so
 * the server can recognise the retry; it is dropped once the server answered.
 */
export function useCredentials(siteId: string) {
  const retry = useRef<{ body: string; key: string } | undefined>(undefined);
  async function credentials(route: string, body: object) {
    const { data: session } = await api.GET("/api/v1/account/session");
    if (!session?.verified) throw new Error("Session unavailable.");
    const serialized = JSON.stringify([route, body]);
    if (retry.current?.body !== serialized)
      retry.current = { body: serialized, key: crypto.randomUUID() };
    return {
      params: {
        path: { siteId },
        header: { "Idempotency-Key": retry.current.key },
      },
      headers: { "X-CSRF-Token": session.csrfToken },
    };
  }
  function settle(response: Response) {
    if (response.status < 500) retry.current = undefined;
  }
  return { credentials, settle };
}

export type DraftGuard = Pick<DraftReset, "draftId" | "revision">;

/** Results that ask the customer what to do with the draft changes. */
export function needsDecision(status: string) {
  return (
    status === "decision-required" ||
    status === "target-would-be-evicted" ||
    status === "missing-index" ||
    status === "invalid-sitemap" ||
    status === "version-limit"
  );
}

/** Every version, publication and draft-reset call of one site. */
export function useVersionApi(siteId: string) {
  const { credentials, settle } = useCredentials(siteId);
  const path = { siteId };
  return {
    async list() {
      const { data } = await api.GET("/api/v1/sites/{siteId}/versions", {
        params: { path },
      });
      if (!data) throw new Error("Could not list versions.");
      return data;
    },
    async draft() {
      const { data } = await api.GET("/api/v1/sites/{siteId}/draft-lease", {
        params: { path },
      });
      if (data?.status !== "read") throw new Error("Draft unavailable.");
      return data;
    },
    async lifecycle(body: VersionLifecycle) {
      const route = "/api/v1/sites/{siteId}/versions";
      const { data, response } = await api.POST(route, {
        ...(await credentials(route, body)),
        body,
      });
      settle(response);
      if (!data) throw new Error("Could not update version.");
      return data;
    },
    async publication(body: Publication) {
      const route = "/api/v1/sites/{siteId}/publication";
      const replacement =
        body.kind === "publish" ? body.replacement : undefined;
      const payload =
        body.kind === "unpublish"
          ? body
          : {
              kind: body.kind,
              versionId: body.versionId,
              ...(replacement && {
                replacement: {
                  draftId: replacement.draftId,
                  revision: replacement.revision,
                  ...(replacement.decision && {
                    decision: replacement.decision,
                  }),
                },
              }),
            };
      const { data, response } = await api.POST(route, {
        ...(await credentials(route, body)),
        body: payload,
      });
      settle(response);
      if (!data) throw new Error("Could not update publication.");
      return data;
    },
    async reset(body: DraftReset) {
      const route = "/api/v1/sites/{siteId}/draft-reset";
      const { data, response } = await api.POST(route, {
        ...(await credentials(route, body)),
        body: {
          draftId: body.draftId,
          revision: body.revision,
          target: body.target,
          ...(body.decision && { decision: body.decision }),
        },
      });
      settle(response);
      if (!data) throw new Error("Could not reset draft.");
      return data;
    },
  };
}
