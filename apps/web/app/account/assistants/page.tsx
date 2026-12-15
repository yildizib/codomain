"use client";

import type { McpCredentialCommand } from "@codomain/contracts/mcp-credentials";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPanelApi } from "../../../src/api-client";
import { useCustomerLanguage } from "../../../src/customer-language";
import {
  clients,
  renderSetupPrompt,
  type AssistantClient,
} from "./setup-prompt";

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
    client: "Assistant client",
    setupPrompt: "Setup prompt",
    copyPrompt: "Copy setup prompt",
    copied: "Setup prompt copied.",
    copyFailed: "Copy the prompt from the text field.",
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
    recentOperations: "Recent assistant operations",
    operationsUnavailable: "Assistant operations could not be loaded.",
    site_create: "Create site",
    draft_lease_acquire: "Acquire editing lease",
    draft_lease_heartbeat: "Renew editing lease",
    draft_lease_release: "Release editing lease",
    upload_preflight: "Check upload manifest",
    upload_commit: "Verify and commit upload",
    draft_share: "Share draft link",
    draft_link_revoke: "Revoke draft link",
    version_capture: "Capture version",
    version_publish: "Publish version",
    draft_publish: "Publish draft",
    site_unpublish: "Take site offline",
    site_indexing_set: "Change live indexing",
    draft_routing_set: "Save draft routing",
    preview_link_issue: "Get preview link",
    seo_analyze: "Queue technical SEO analysis",
    draft_reset: "Reset draft",
    preview_link_revoke: "Revoke preview link",
    site_rename: "Change site address",
    site_trash: "Move site to trash",
    pending: "Queued",
    running: "Running",
    completed: "Completed",
    failedOperation: "Failed",
    cancelled: "Cancelled",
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
    client: "Asistan istemcisi",
    setupPrompt: "Kurulum istemi",
    copyPrompt: "Kurulum istemini kopyala",
    copied: "Kurulum istemi kopyalandı.",
    copyFailed: "İstemi metin alanından kopyalayın.",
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
    recentOperations: "Son asistan işlemleri",
    operationsUnavailable: "Asistan işlemleri yüklenemedi.",
    site_create: "Site oluşturma",
    draft_lease_acquire: "Düzenleme kilidini alma",
    draft_lease_heartbeat: "Düzenleme kilidini yenileme",
    draft_lease_release: "Düzenleme kilidini bırakma",
    draft_share: "Taslak bağlantısını paylaşma",
    draft_link_revoke: "Taslak bağlantısını iptal etme",
    version_capture: "Sürüm oluşturma",
    version_publish: "Sürümü yayınlama",
    draft_publish: "Taslağı yayınlama",
    site_unpublish: "Siteyi çevrimdışı alma",
    site_indexing_set: "Canlı dizine eklemeyi değiştirme",
    draft_routing_set: "Taslak yönlendirmelerini kaydetme",
    preview_link_issue: "Önizleme bağlantısı alma",
    seo_analyze: "Teknik SEO analizini sıraya alma",
    draft_reset: "Taslağı sıfırlama",
    preview_link_revoke: "Önizleme bağlantısını iptal etme",
    upload_preflight: "Yükleme listesini doğrulama",
    upload_commit: "Yüklemeyi doğrulama ve kaydetme",
    site_rename: "Site adresini değiştirme",
    site_trash: "Siteyi çöp kutusuna taşıma",
    pending: "Sırada",
    running: "Çalışıyor",
    completed: "Tamamlandı",
    failedOperation: "Başarısız",
    cancelled: "İptal edildi",
    confirm: "Bu anahtar kalıcı olarak iptal edilsin mi?",
  },
};

export default function AssistantCredentialsPage() {
  const [language, setLanguage] = useCustomerLanguage();
  const [rows, setRows] = useState<CredentialList>([]);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<
    "secret" | "replay" | "changed" | "limit"
  >();
  const [secret, setSecret] = useState<string>();
  const [endpoint, setEndpoint] = useState<string>();
  const [client, setClient] = useState<AssistantClient>("codex");
  const [copied, setCopied] = useState<boolean>();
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
    setEndpoint(undefined);
    setCopied(undefined);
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
          setEndpoint(data.endpoint);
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

  const prompt =
    secret && endpoint
      ? renderSetupPrompt(client, language, endpoint, secret)
      : undefined;

  async function copySetupPrompt() {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      setCopied(false);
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
          {prompt && (
            <>
              <label>
                {text.setupPrompt}
                <textarea readOnly value={prompt} />
              </label>
              <button type="button" onClick={() => void copySetupPrompt()}>
                {text.copyPrompt}
              </button>
              {copied !== undefined && (
                <p role="status">{copied ? text.copied : text.copyFailed}</p>
              )}
            </>
          )}
        </>
      )}
      <form onSubmit={issue}>
        <fieldset disabled={busy}>
          <label>
            {text.client}
            <select
              value={client}
              onChange={(event) => {
                const selected = event.target.value;
                if (Object.hasOwn(clients, selected)) {
                  setClient(selected as AssistantClient);
                  setCopied(undefined);
                }
              }}
            >
              {Object.entries(clients).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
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
      <McpOperationHistory language={language} />
    </main>
  );
}

async function loadOperations(signal: AbortSignal) {
  return api.GET("/api/v1/account/mcp-operations", { signal });
}
type RecentOperations = NonNullable<
  Awaited<ReturnType<typeof loadOperations>>["data"]
>;

function McpOperationHistory({ language }: { language: keyof typeof copy }) {
  const [operations, setOperations] = useState<RecentOperations>([]);
  const [unavailable, setUnavailable] = useState(false);
  const text = copy[language];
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
    <aside aria-label={text.recentOperations}>
      <h2>{text.recentOperations}</h2>
      {unavailable && <p role="alert">{text.operationsUnavailable}</p>}
      <ul>
        {operations.map((operation) => {
          const tool = operation.tool;
          const title =
            tool === "site_create" ||
            tool === "site_rename" ||
            tool === "site_trash" ||
            tool === "draft_lease_acquire" ||
            tool === "draft_lease_heartbeat" ||
            tool === "draft_lease_release" ||
            tool === "upload_preflight" ||
            tool === "upload_commit" ||
            tool === "draft_share" ||
            tool === "draft_link_revoke" ||
            tool === "version_capture" ||
            tool === "version_publish" ||
            tool === "draft_publish" ||
            tool === "site_unpublish" ||
            tool === "site_indexing_set" ||
            tool === "draft_routing_set" ||
            tool === "preview_link_issue" ||
            tool === "seo_analyze" ||
            tool === "draft_reset" ||
            tool === "preview_link_revoke"
              ? text[tool]
              : tool;
          const status =
            text[
              operation.status === "failed"
                ? "failedOperation"
                : operation.status
            ];
          return (
            <li key={operation.operationId}>
              {title} · {status} ·{" "}
              <progress
                aria-label={`${title}: ${status}`}
                value={operation.progress}
                max={100}
              />
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
