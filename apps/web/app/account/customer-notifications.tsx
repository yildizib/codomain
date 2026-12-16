"use client";

import { useEffect, useRef, useState } from "react";
import type { NotificationInboxCommand } from "@codomain/contracts/notifications";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const endpoint = "/api/v1/account/notifications";
const loadInbox = (signal: AbortSignal) => api.GET(endpoint, { signal });
type Inbox = NonNullable<Awaited<ReturnType<typeof loadInbox>>["data"]>;
const copy = {
  en: {
    title: "Notifications",
    unread: "Unread",
    empty: "No notifications.",
    failed: "Could not load notifications.",
    actionFailed: "Could not update notifications.",
    read: "Mark as read",
    readAll: "Mark all as read",
    delete: "Delete",
    traffic: "Traffic quota",
    storage: "Storage quota",
    archive: "Your data export is ready",
    support:
      "An administrator started a read-only support session for your account.",
    accountSuspended: "Your account was suspended.",
    "account-deletion-scheduled":
      "An administrator scheduled your account for deletion.",
    "account-deletion-cancelled":
      "An administrator cancelled your account deletion.",
    "site-deletion-scheduled":
      "An administrator scheduled one of your sites for deletion in seven days.",
    "site-deletion-cancelled":
      "An administrator cancelled the deletion of one of your sites.",
    "sessions-ended": "An administrator ended your Codomain sessions.",
    "password-renewal-required":
      "An administrator ended your sessions and required a password reset.",
    "mcp-tokens-revoked":
      "An administrator permanently revoked your MCP tokens.",
    siteSuspended: "One of your sites was suspended.",
    pool: "Account pool",
    site: "Site",
    new: "New notification",
    dismiss: "Dismiss",
  },
  tr: {
    title: "Bildirimler",
    unread: "Okunmamış",
    empty: "Bildirim yok.",
    failed: "Bildirimler yüklenemedi.",
    actionFailed: "Bildirimler güncellenemedi.",
    read: "Okundu olarak işaretle",
    readAll: "Tümünü okundu olarak işaretle",
    delete: "Sil",
    traffic: "Trafik kotası",
    storage: "Depolama kotası",
    archive: "Veri arşiviniz hazır",
    support: "Bir yönetici hesabınız için salt okunur destek oturumu başlattı.",
    accountSuspended: "Hesabınız askıya alındı.",
    "account-deletion-scheduled":
      "Bir yönetici hesabınızın silinmesini planladı.",
    "account-deletion-cancelled":
      "Bir yönetici hesabınızın silinmesini iptal etti.",
    "site-deletion-scheduled":
      "Bir yönetici sitelerinizden birinin yedi gün içinde silinmesini planladı.",
    "site-deletion-cancelled":
      "Bir yönetici sitelerinizden birinin silinmesini iptal etti.",
    "sessions-ended": "Bir yönetici Codomain oturumlarınızı sonlandırdı.",
    "password-renewal-required":
      "Bir yönetici oturumlarınızı sonlandırdı ve parola sıfırlamayı zorunlu kıldı.",
    "mcp-tokens-revoked":
      "Bir yönetici MCP anahtarlarınızı kalıcı olarak iptal etti.",
    siteSuspended: "Sitelerinizden biri askıya alındı.",
    pool: "Hesap havuzu",
    site: "Site",
    new: "Yeni bildirim",
    dismiss: "Kapat",
  },
} as const;

export function CustomerNotifications({
  language,
  csrfToken,
  refresh,
  readOnly = false,
}: {
  language: keyof typeof copy;
  csrfToken: string;
  refresh: number;
  readOnly?: boolean;
}) {
  const text = copy[language];
  const [inbox, setInbox] = useState<Inbox | null>();
  const [open, setOpen] = useState(false);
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

  const formatPercent = new Intl.NumberFormat(language, { style: "percent" });
  const formatBytes = new Intl.NumberFormat(language);
  return (
    <section aria-label={text.title}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="customer-notifications"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">🔔 </span>
        {text.title}
        {inbox && ` (${text.unread}: ${inbox.unread})`}
      </button>
      {toast && (
        <div>
          <p role="status">{text.new}</p>
          <button type="button" onClick={() => setToast(false)}>
            {text.dismiss}
          </button>
        </div>
      )}
      <div id="customer-notifications" hidden={!open}>
        {inbox === null && <p role="status">{text.failed}</p>}
        {failed && <p role="alert">{text.actionFailed}</p>}
        {inbox && (
          <>
            {inbox.notifications.length === 0 && <p>{text.empty}</p>}
            {!readOnly && inbox.unread > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void update({ action: "read-all" })}
              >
                {text.readAll}
              </button>
            )}
            <ul>
              {inbox.notifications.map((entry) => {
                const { id, occurredAt, readAt } = entry;
                const quota = "quota" in entry ? entry.quota : undefined;
                return (
                  <li key={id}>
                    {quota ? (
                      <p>
                        {text[quota.resource]} —{" "}
                        {quota.scope === "site" ? text.site : text.pool}:{" "}
                        {formatPercent.format(quota.threshold / 100)} (
                        {formatBytes.format(BigInt(quota.usedBytes))} /{" "}
                        {formatBytes.format(BigInt(quota.limitBytes))})
                      </p>
                    ) : "supportStarted" in entry ? (
                      <p>{text.support}</p>
                    ) : "administrativeKind" in entry ? (
                      <p>{text[entry.administrativeKind]}</p>
                    ) : "suspensionScope" in entry ? (
                      <p>
                        {entry.suspensionScope === "site"
                          ? text.siteSuspended
                          : text.accountSuspended}
                      </p>
                    ) : (
                      <p>
                        <a href="#owner-exports">{text.archive}</a>
                      </p>
                    )}
                    <time dateTime={occurredAt}>
                      {new Date(occurredAt).toLocaleString(language)}
                    </time>{" "}
                    {!readOnly && !readAt && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void update({ action: "read", id })}
                      >
                        {text.read}
                      </button>
                    )}{" "}
                    {!readOnly && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void update({ action: "delete", id })}
                      >
                        {text.delete}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
