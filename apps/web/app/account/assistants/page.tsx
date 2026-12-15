"use client";

import type { McpCredentialCommand } from "@codomain/contracts/mcp-credentials";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPanelApi } from "../../../src/api-client";

const api = createPanelApi();
type CredentialList = NonNullable<
  Awaited<ReturnType<typeof loadCredentials>>["data"]
>;

function loadCredentials(signal?: AbortSignal) {
  return api.GET("/api/v1/account/mcp-credentials", signal ? { signal } : {});
}

const copy = {
  en: {
    title: "Assistant credentials",
    account: "Account",
    name: "Credential name",
    duration: "Lifetime",
    days: "days",
    year: "1 year",
    never: "No expiry",
    issue: "Create credential",
    active: "Active",
    inactive: "Inactive",
    revoked: "Revoked",
    expired: "Expired",
    rename: "Rename",
    revoke: "Revoke",
    deactivate: "Deactivate",
    reactivate: "Reactivate",
    refresh: "Refresh",
    secret: "Copy this credential now. It will not be shown again.",
    replay:
      "Credential already created. Revoke it and create another if you lost it.",
    warning:
      "Keep the credential private. It can remain in an assistant conversation history.",
    failed: "The request could not be completed. Try again.",
    limit: "Active credential limit reached",
    changed: "Credential updated.",
    protectionPending: "Recovery protection pending",
    confirm: "Permanently revoke this credential?",
  },
  tr: {
    title: "Asistan erişim anahtarları",
    account: "Hesap",
    name: "Anahtar adı",
    duration: "Geçerlilik süresi",
    days: "gün",
    year: "1 yıl",
    never: "Süresiz",
    issue: "Anahtar oluştur",
    active: "Etkin",
    inactive: "Devre dışı",
    revoked: "İptal edildi",
    expired: "Süresi doldu",
    rename: "Yeniden adlandır",
    revoke: "İptal et",
    deactivate: "Devre dışı bırak",
    reactivate: "Yeniden etkinleştir",
    refresh: "Yenile",
    secret: "Bu anahtarı şimdi kopyalayın. Bir daha gösterilmeyecek.",
    replay:
      "Anahtar zaten oluşturuldu. Anahtarı kaybettiyseniz iptal edip yeni bir anahtar oluşturun.",
    warning: "Anahtarı gizli tutun. Asistanın sohbet geçmişinde kalabilir.",
    failed: "İstek tamamlanamadı. Tekrar deneyin.",
    limit: "Etkin anahtar sınırına ulaşıldı",
    changed: "Anahtar güncellendi.",
    protectionPending: "Kurtarma kaydı korumaya alınmayı bekliyor",
    confirm: "Bu anahtar kalıcı olarak iptal edilsin mi?",
  },
};

export default function AssistantCredentialsPage() {
  const [language, setLanguage] = useState<keyof typeof copy>("en");
  const [rows, setRows] = useState<CredentialList>([]);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<
    "secret" | "replay" | "changed" | "limit"
  >();
  const [secret, setSecret] = useState<string>();
  const [limit, setLimit] = useState<number>();
  const pending = useRef<{ input: string; key: string } | undefined>(undefined);
  const text = copy[language];

  useEffect(() => {
    const controller = new AbortController();
    void loadCredentials(controller.signal)
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (data) setRows(data);
        else setFailed(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [refresh]);

  const reload = () => setRefresh((value) => value + 1);

  async function submit(command: McpCredentialCommand) {
    setBusy(true);
    setFailed(false);
    setStatus(undefined);
    setSecret(undefined);
    try {
      const { data: session } = await api.GET("/api/v1/account/session");
      if (!session?.verified) {
        setFailed(true);
        return;
      }
      const input = JSON.stringify(command);
      if (pending.current?.input !== input)
        pending.current = { input, key: crypto.randomUUID() };
      const { data, response } = await api.POST(
        "/api/v1/account/mcp-credentials",
        {
          params: { header: { "Idempotency-Key": pending.current.key } },
          headers: { "X-CSRF-Token": session.csrfToken },
          body: command,
        },
      );
      if (data || response.status < 500) pending.current = undefined;
      switch (data?.status) {
        case "issued":
          setSecret(data.secret);
          setStatus(data.secret ? "secret" : "replay");
          reload();
          break;
        case "changed":
          setStatus("changed");
          reload();
          break;
        case "limit":
          setLimit(data.limit);
          setStatus("limit");
          break;
        default:
          setFailed(true);
          reload();
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const duration = form.get("duration");
    const days =
      duration === "never"
        ? null
        : duration === "7"
          ? 7
          : duration === "30"
            ? 30
            : duration === "365"
              ? 365
              : 90;
    void submit({
      action: "issue",
      name: String(form.get("name") ?? ""),
      days,
    });
  }

  return (
    <main lang={language}>
      <Link href="/account">{text.account}</Link>
      <h1>{text.title}</h1>
      <select
        aria-label="Language / Dil"
        value={language}
        onChange={(event) =>
          setLanguage(event.target.value === "tr" ? "tr" : "en")
        }
      >
        <option value="en">English</option>
        <option value="tr">Türkçe</option>
      </select>
      <button
        type="button"
        onClick={() => {
          setFailed(false);
          reload();
        }}
      >
        {text.refresh}
      </button>
      {failed && <p role="alert">{text.failed}</p>}
      {status && (
        <p role="status">
          {text[status]}
          {status === "limit" && ` (${limit})`}
        </p>
      )}
      {secret && (
        <>
          <p>
            <code>{secret}</code>
          </p>
          <p>{text.warning}</p>
        </>
      )}
      <form onSubmit={issue}>
        <fieldset disabled={busy}>
          <label>
            {text.name}
            <input name="name" required maxLength={100} />
          </label>
          <label>
            {text.duration}
            <select name="duration" defaultValue="90">
              {[7, 30, 90].map((days) => (
                <option value={days} key={days}>
                  {days} {text.days}
                </option>
              ))}
              <option value="365">{text.year}</option>
              <option value="never">{text.never}</option>
            </select>
          </label>
          <button>{text.issue}</button>
        </fieldset>
      </form>
      {rows.map((row) => (
        <section key={row.id}>
          <h2>{row.name}</h2>
          {row.protectionPending && <p>{text.protectionPending}</p>}
          <p>
            {text[row.state]}
            {row.expiresAt && (
              <>
                {" "}
                ·{" "}
                <time dateTime={row.expiresAt}>
                  {new Date(row.expiresAt).toLocaleDateString(language, {
                    timeZone: "UTC",
                  })}
                </time>
              </>
            )}
          </p>
          {row.state !== "revoked" && (
            <fieldset disabled={busy}>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit({
                    action: "rename",
                    id: row.id,
                    name: String(
                      new FormData(event.currentTarget).get("name") ?? "",
                    ),
                  });
                }}
              >
                <label>
                  {text.name}
                  <input
                    name="name"
                    key={row.name}
                    defaultValue={row.name}
                    required
                    maxLength={100}
                  />
                </label>
                <button>{text.rename}</button>
              </form>
              {row.state === "active" && (
                <button
                  type="button"
                  onClick={() =>
                    void submit({ action: "deactivate", id: row.id })
                  }
                >
                  {text.deactivate}
                </button>
              )}
              {row.state === "inactive" && (
                <button
                  type="button"
                  onClick={() =>
                    void submit({ action: "reactivate", id: row.id })
                  }
                >
                  {text.reactivate}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(text.confirm))
                    void submit({ action: "revoke", id: row.id });
                }}
              >
                {text.revoke}
              </button>
            </fieldset>
          )}
        </section>
      ))}
    </main>
  );
}
