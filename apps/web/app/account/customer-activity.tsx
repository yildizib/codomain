"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { createPanelApi } from "../../src/api-client";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";

const api = createPanelApi();
const loadActivity = (signal: AbortSignal) =>
  api.GET("/api/v1/account/activity", { signal });
type Activity = NonNullable<Awaited<ReturnType<typeof loadActivity>>["data"]>;
const actions = {
  "site.created": "siteCreated",
  "site.trashed": "siteTrashed",
  "site.restored": "siteRestored",
  "site.published": "sitePublished",
  "site.unpublished": "siteUnpublished",
  "upload.committed": "uploadCommitted",
  "site.indexing-enabled": "indexingEnabled",
  "site.indexing-disabled": "indexingDisabled",
  "draft.lease-force-released": "leaseReleased",
  "upload.infected": "uploadBlocked",
} as const;
const isAction = (value: string): value is keyof typeof actions =>
  value in actions;

/** Who did what on the customer's sites; sites are shown by name. */
export function CustomerActivity({
  refresh,
}: {
  language?: "en" | "tr";
  refresh: number;
}) {
  const t = useTranslations("notifications.activity");
  const format = useFormatter();
  const [activity, setActivity] = useState<Activity | null>();
  const [names, setNames] = useState(new Map<string, string>());
  useEffect(() => {
    const request = new AbortController();
    const receive = (value: Activity | null) => {
      if (!request.signal.aborted) setActivity(value);
    };
    void loadActivity(request.signal).then(
      ({ data }) => receive(data ?? null),
      () => receive(null),
    );
    return () => request.abort();
  }, [refresh]);
  useEffect(() => {
    const request = new AbortController();
    void api
      .GET("/api/v1/sites/lifecycle", { signal: request.signal })
      .then(({ data }) => {
        if (data && !request.signal.aborted)
          setNames(new Map(data.map(({ id, name }) => [id, name])));
      })
      .catch(() => undefined);
    return () => request.abort();
  }, []);
  return (
    <section
      className="flex flex-col gap-4"
      aria-labelledby="customer-activity"
    >
      <p id="customer-activity" className="text-muted">
        {t("description")}
      </p>
      {activity === undefined && <p role="status">{t("loading")}</p>}
      {activity === null && <Notice tone="danger">{t("failed")}</Notice>}
      {activity?.length === 0 && <p className="text-muted">{t("empty")}</p>}
      {activity && activity.length > 0 && (
        <List>
          {activity.map(({ id, action, channel, occurredAt, siteId }) => (
            <ListRow key={id} className="flex-col items-start gap-0.5">
              <p className="font-semibold">
                {t("line", {
                  action: isAction(action)
                    ? t(`actions.${actions[action]}`)
                    : action,
                  site: names.get(siteId) ?? t("unknownSite"),
                })}
              </p>
              <p className="text-small text-muted">
                {t("meta", {
                  who: t(channel),
                  when: format.dateTime(new Date(occurredAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                })}
              </p>
            </ListRow>
          ))}
        </List>
      )}
    </section>
  );
}
