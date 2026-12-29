"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { createPanelApi } from "../../../src/api-client";
import { List, ListRow } from "../../../src/components/ui/list";
import { Notice } from "../../../src/components/ui/notice";
import { Progress } from "../../../src/components/ui/progress";
import { StatusMark } from "../../../src/components/ui/status-mark";

const api = createPanelApi();
const loadOperations = (signal: AbortSignal) =>
  api.GET("/api/v1/account/mcp-operations", { signal });
type Operations = NonNullable<
  Awaited<ReturnType<typeof loadOperations>>["data"]
>;

const knownTools = [
  "site_create",
  "draft_lease_acquire",
  "draft_lease_heartbeat",
  "draft_lease_release",
  "upload_preflight",
  "upload_commit",
  "draft_share",
  "draft_link_revoke",
  "version_capture",
  "version_publish",
  "draft_publish",
  "site_unpublish",
  "site_indexing_set",
  "draft_routing_set",
  "preview_link_issue",
  "seo_analyze",
  "draft_reset",
  "preview_link_revoke",
  "site_rename",
  "site_trash",
] as const;
const isKnownTool = (tool: string): tool is (typeof knownTools)[number] =>
  (knownTools as readonly string[]).includes(tool);

/** What the assistants did lately; refreshed when the server reports jobs. */
export function McpOperationHistory() {
  const t = useTranslations("assistants.operations");
  const [operations, setOperations] = useState<Operations>([]);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let request: AbortController | undefined;
    function refresh() {
      request?.abort();
      const active = new AbortController();
      request = active;
      void loadOperations(active.signal)
        .then(({ data }) => {
          if (active.signal.aborted) return;
          setUnavailable(!data);
          if (data) setOperations(data);
        })
        .catch(() => {
          if (!active.signal.aborted) setUnavailable(true);
        });
    }
    const events =
      typeof window.EventSource === "function"
        ? new window.EventSource("/api/v1/events")
        : undefined;
    events?.addEventListener("refresh", refresh);
    events?.addEventListener("jobs.changed", refresh);
    refresh();
    return () => {
      events?.close();
      request?.abort();
    };
  }, []);

  return (
    <section className="flex flex-col gap-3" aria-labelledby="operations-title">
      <h2 id="operations-title">{t("title")}</h2>
      {unavailable && <Notice tone="danger">{t("unavailable")}</Notice>}
      {operations.length > 0 && (
        <List>
          {operations.map((operation) => {
            const title = isKnownTool(operation.tool)
              ? t(`tool.${operation.tool}`)
              : t("tool.other");
            const state = t(`state.${operation.status}`);
            return (
              <ListRow key={operation.operationId} className="flex-wrap">
                <p className="min-w-[200px] flex-1 font-semibold">{title}</p>
                <StatusMark
                  kind={operation.status === "failed" ? "error" : "preview"}
                >
                  {state}
                </StatusMark>
                <Progress
                  label={`${title}: ${state}`}
                  value={operation.progress}
                  className="w-full desk:w-40"
                />
              </ListRow>
            );
          })}
        </List>
      )}
    </section>
  );
}
