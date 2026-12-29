"use client";

import { Trash2 } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { NotificationInboxCommand } from "@codomain/contracts/notifications";
import { createPanelApi } from "../../src/api-client";
import { Button } from "../../src/components/ui/button";
import { IconButton } from "../../src/components/ui/icon-button";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";
import { StatusMark } from "../../src/components/ui/status-mark";
import { useSiteNames } from "./site-names";
import { formatBytes } from "../../src/format-bytes";

const api = createPanelApi();
const endpoint = "/api/v1/account/notifications";
const loadInbox = (signal: AbortSignal) => api.GET(endpoint, { signal });
type Inbox = NonNullable<Awaited<ReturnType<typeof loadInbox>>["data"]>;

export function useInbox({
  csrfToken,
  refresh,
}: {
  csrfToken: string;
  refresh: number;
}) {
  const [inbox, setInbox] = useState<Inbox | null>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [toast, setToast] = useState(false);
  const known = useRef<Set<string> | undefined>(undefined);
  useEffect(() => {
    if (busy) return;
    const request = new AbortController();
    const receive = (value: Inbox | null) => {
      if (request.signal.aborted) return;
      if (value) {
        const seen = known.current;
        if (
          seen &&
          value.notifications.some(({ id, readAt }) => !readAt && !seen.has(id))
        ) {
          setToast(true);
        }
        known.current = new Set(value.notifications.map(({ id }) => id));
      }
      setInbox(value);
    };
    void loadInbox(request.signal).then(
      ({ data }) => receive(data ?? null),
      () => receive(null),
    );
    return () => request.abort();
  }, [refresh, busy]);

  async function update(body: NotificationInboxCommand) {
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await api.POST(endpoint, {
        body,
        headers: { "X-CSRF-Token": csrfToken },
      });
      if (data) setInbox(data);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return {
    inbox,
    busy,
    failed,
    toast,
    dismissToast: () => setToast(false),
    update,
  };
}

export type InboxModel = ReturnType<typeof useInbox>;

/** The "new notification" message: shown on every page by the customer frame. */
export function InboxToast({ model }: { model: InboxModel }) {
  const t = useTranslations("notifications.inbox");
  if (!model.toast) return null;
  return (
    <Notice tone="info" className="flex items-center justify-between gap-3">
      <span role="status">{t("new")}</span>
      <Button variant="quiet" onClick={model.dismissToast}>
        {t("dismiss")}
      </Button>
    </Notice>
  );
}

/** The inbox list. */
export function InboxList({
  model,
  readOnly,
}: {
  model: InboxModel;
  readOnly: boolean;
}) {
  const t = useTranslations("notifications.inbox");
  const locale = useLocale();
  const format = useFormatter();
  const { inbox, busy, failed, update } = model;
  const names = useSiteNames(
    inbox?.notifications.some((entry) => "quota" in entry) ?? false,
  );
  return (
    <section className="flex flex-col gap-4" aria-label={t("new")}>
      {inbox === undefined && <p role="status">{t("loading")}</p>}
      {inbox === null && <Notice tone="danger">{t("failed")}</Notice>}
      {failed && <Notice tone="danger">{t("actionFailed")}</Notice>}
      {inbox && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted">
              {inbox.unread > 0
                ? t("unread", { count: inbox.unread })
                : t("allRead")}
            </p>
            {!readOnly && inbox.unread > 0 && (
              <Button
                variant="link"
                disabled={busy}
                onClick={() => void update({ action: "read-all" })}
              >
                {t("readAll")}
              </Button>
            )}
          </div>
          {inbox.notifications.length === 0 && (
            <p className="text-muted">{t("empty")}</p>
          )}
          {inbox.notifications.length > 0 && (
            <List>
              {inbox.notifications.map((entry) => {
                const { id, occurredAt, readAt } = entry;
                const quota = "quota" in entry ? entry.quota : undefined;
                return (
                  <ListRow key={id} className="items-start max-desk:flex-wrap">
                    <StatusMark kind={readAt ? "inactive" : "active"}>
                      <span className="sr-only">
                        {readAt ? t("readMark") : t("unreadMark")}
                      </span>
                    </StatusMark>
                    <div className="min-w-0 flex-1">
                      {quota ? (
                        <>
                          <p className={readAt ? "" : "font-semibold"}>
                            {quota.scope === "pool"
                              ? t("quotaPool", {
                                  resource: t(quota.resource),
                                  threshold: quota.threshold / 100,
                                })
                              : t("quotaSite", {
                                  resource: t(quota.resource),
                                  threshold: quota.threshold / 100,
                                  site:
                                    names.get(quota.siteId ?? "") ??
                                    t("unknownSite"),
                                })}
                          </p>
                          <p className="text-small text-muted">
                            {formatBytes(quota.usedBytes, locale)} /{" "}
                            {formatBytes(quota.limitBytes, locale)}
                          </p>
                        </>
                      ) : (
                        <p className={readAt ? "" : "font-semibold"}>
                          {"supportStarted" in entry ? (
                            t("support")
                          ) : "administrativeKind" in entry ? (
                            t(`admin.${entry.administrativeKind}`)
                          ) : "suspensionScope" in entry ? (
                            entry.suspensionScope === "site" ? (
                              t("siteSuspended")
                            ) : (
                              t("accountSuspended")
                            )
                          ) : (
                            <>
                              {t("archive")}{" "}
                              <Link
                                href="/account/settings#data"
                                className="underline underline-offset-4"
                              >
                                {t("archiveLink")}
                              </Link>
                            </>
                          )}
                        </p>
                      )}
                      <p className="text-small text-muted">
                        <time dateTime={occurredAt}>
                          {format.dateTime(new Date(occurredAt), {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </time>
                      </p>
                    </div>
                    {!readOnly && (
                      <div className="ml-auto flex items-center gap-1 max-desk:w-full max-desk:justify-end">
                        {!readAt && (
                          <Button
                            variant="quiet"
                            disabled={busy}
                            onClick={() => void update({ action: "read", id })}
                          >
                            {t("read")}
                          </Button>
                        )}
                        <IconButton
                          label={t("delete")}
                          disabled={busy}
                          onClick={() => void update({ action: "delete", id })}
                        >
                          <Trash2 aria-hidden="true" size={18} />
                        </IconButton>
                      </div>
                    )}
                  </ListRow>
                );
              })}
            </List>
          )}
        </>
      )}
    </section>
  );
}

/** Toast plus list with its own request; kept for the old account page. */
export function CustomerNotifications({
  csrfToken,
  refresh,
  readOnly = false,
}: {
  csrfToken: string;
  refresh: number;
  readOnly?: boolean;
}) {
  const model = useInbox({ csrfToken, refresh });
  return (
    <>
      <InboxToast model={model} />
      <InboxList model={model} readOnly={readOnly} />
    </>
  );
}
