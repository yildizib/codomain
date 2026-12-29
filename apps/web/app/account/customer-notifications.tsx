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
import { formatBytes } from "./usage/format-bytes";

const api = createPanelApi();
const endpoint = "/api/v1/account/notifications";
const loadInbox = (signal: AbortSignal) => api.GET(endpoint, { signal });
type Inbox = NonNullable<Awaited<ReturnType<typeof loadInbox>>["data"]>;

/**
 * The inbox: quota warnings, security notices and exports. `language` is
 * accepted for the old account page and ignored; the text follows the
 * active language.
 */
export function CustomerNotifications({
  csrfToken,
  refresh,
  readOnly = false,
}: {
  language?: "en" | "tr";
  csrfToken: string;
  refresh: number;
  readOnly?: boolean;
}) {
  const t = useTranslations("notifications.inbox");
  const locale = useLocale();
  const format = useFormatter();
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

  return (
    <section className="flex flex-col gap-4" aria-label={t("new")}>
      {toast && (
        <Notice tone="info" className="flex items-center justify-between gap-3">
          <span role="status">{t("new")}</span>
          <Button variant="quiet" onClick={() => setToast(false)}>
            {t("dismiss")}
          </Button>
        </Notice>
      )}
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
                  <ListRow key={id} className="items-start">
                    <StatusMark kind={readAt ? "inactive" : "active"}>
                      <span className="sr-only">
                        {readAt ? t("readMark") : t("unreadMark")}
                      </span>
                    </StatusMark>
                    <div className="min-w-0 flex-1">
                      {quota ? (
                        <>
                          <p className={readAt ? "" : "font-semibold"}>
                            {t("quota", {
                              resource: t(quota.resource),
                              scope:
                                quota.scope === "site" ? t("site") : t("pool"),
                              threshold: quota.threshold / 100,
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
                              <Link href="/account/settings#data">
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
                    {!readOnly && !readAt && (
                      <Button
                        variant="quiet"
                        disabled={busy}
                        onClick={() => void update({ action: "read", id })}
                      >
                        {t("read")}
                      </Button>
                    )}
                    {!readOnly && (
                      <IconButton
                        label={t("delete")}
                        disabled={busy}
                        onClick={() => void update({ action: "delete", id })}
                      >
                        <Trash2 aria-hidden="true" size={18} />
                      </IconButton>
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
