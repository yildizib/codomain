"use client";

import { useEffect, useState, type FormEvent } from "react";
import type {
  AdminSupportSession,
  AdminSupportSite,
} from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Customer support",
    email: "Customer email",
    reason: "Reason for access",
    request: "Send support code",
    verify: "Start read-only support",
    code: "Support email code",
    sent: "Check your administrator email for the support code.",
    active: "Read-only support: you are viewing a customer account.",
    until: "Support ends",
    end: "End support",
    sites: "Customer sites",
    empty: "No sites to inspect.",
    draft: "Draft",
    revision: "Revision",
    versions: "Retained versions",
    version: "Version",
    files: "Files",
    noFiles: "No files.",
    failed: "The support action could not continue.",
    expired: "The support session or code expired.",
    cooldown:
      "A support code was recently requested. Try again when it expires.",
  },
  tr: {
    title: "Müşteri desteği",
    email: "Müşteri e-posta adresi",
    reason: "Erişim nedeni",
    request: "Destek kodu gönder",
    verify: "Salt okunur desteği başlat",
    code: "Destek e-posta kodu",
    sent: "Destek kodu için yönetici e-postanızı kontrol edin.",
    active: "Salt okunur destek: Bir müşteri hesabını görüntülüyorsunuz.",
    until: "Destek bitişi",
    end: "Desteği sonlandır",
    sites: "Müşteri siteleri",
    empty: "İncelenecek site yok.",
    draft: "Taslak",
    revision: "Revizyon",
    versions: "Saklanan sürümler",
    version: "Sürüm",
    files: "Dosyalar",
    noFiles: "Dosya yok.",
    failed: "Destek işlemi tamamlanamadı.",
    expired: "Destek oturumunun veya kodunun süresi doldu.",
    cooldown:
      "Yakın zamanda destek kodu istendi. Kodun süresi dolunca yeniden deneyin.",
  },
};

export function AdminSupport({
  language,
  onActive,
}: {
  language: keyof typeof copy;
  onActive: (active: boolean) => void;
}) {
  const text = copy[language];
  const [grant, setGrant] = useState<AdminSupportSession>();
  const [challenge, setChallenge] = useState<{
    challengeId: string;
    expiresAt: string;
  }>();
  const [selected, setSelected] = useState<AdminSupportSite>();
  const [notice, setNotice] = useState<
    "sent" | "failed" | "expired" | "cooldown"
  >();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    void api
      .GET("/api/v1/admin/support", { signal: request.signal })
      .then(({ data }) => {
        if (!request.signal.aborted && data) {
          setGrant(data);
          onActive(true);
        }
      })
      .catch(() => {
        if (!request.signal.aborted) setNotice("failed");
      });
    return () => request.abort();
  }, [onActive]);
  useEffect(() => {
    const deadline = grant?.expiresAt ?? challenge?.expiresAt;
    if (!deadline) return;
    const timer = setTimeout(
      () => {
        setGrant(undefined);
        setChallenge(undefined);
        setSelected(undefined);
        setNotice("expired");
        onActive(false);
      },
      Math.max(0, Date.parse(deadline) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [grant, challenge, onActive]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setNotice(undefined);
    try {
      if (challenge) {
        const confirmed = await api.POST("/api/v1/admin/support/confirm", {
          body: {
            challengeId: challenge.challengeId,
            code: String(fields.get("code") ?? ""),
          },
        });
        if (!confirmed.data) {
          setNotice("failed");
          return;
        }
        setChallenge(undefined);
        const current = await api.GET("/api/v1/admin/support");
        if (!current.data) {
          setNotice("failed");
          return;
        }
        setGrant(current.data);
        onActive(true);
      } else {
        const { data, response } = await api.POST(
          "/api/v1/admin/support/begin",
          {
            body: {
              email: String(fields.get("email") ?? ""),
              reason: String(fields.get("reason") ?? ""),
            },
          },
        );
        if (!data) {
          setNotice(response.status === 429 ? "cooldown" : "failed");
          return;
        }
        form.reset();
        setChallenge(data);
        setNotice("sent");
      }
    } catch {
      setNotice("failed");
    } finally {
      setBusy(false);
    }
  }

  async function inspect(siteId: string) {
    setBusy(true);
    setNotice(undefined);
    setSelected(undefined);
    try {
      const { data } = await api.GET("/api/v1/admin/support/sites/{siteId}", {
        params: { path: { siteId } },
      });
      if (!data) setNotice("failed");
      else if (Date.parse(data.expiresAt) > Date.now()) setSelected(data);
    } catch {
      setNotice("failed");
    } finally {
      setBusy(false);
    }
  }

  async function end() {
    setBusy(true);
    setNotice(undefined);
    try {
      const { data } = await api.POST("/api/v1/admin/support/end");
      if (!data) {
        setNotice("failed");
        return;
      }
      setSelected(undefined);
      setGrant(undefined);
      onActive(false);
    } catch {
      setNotice("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="admin-support">
      <h2 id="admin-support">{text.title}</h2>
      {notice && <p role="status">{text[notice]}</p>}
      {!grant ? (
        <form onSubmit={(event) => void submit(event)}>
          <fieldset disabled={busy}>
            {challenge ? (
              <label>
                {text.code}
                <input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  required
                />
              </label>
            ) : (
              <>
                <label>
                  {text.email}
                  <input name="email" type="email" required />
                </label>
                <label>
                  {text.reason}
                  <textarea name="reason" maxLength={500} required />
                </label>
              </>
            )}
            <button>{challenge ? text.verify : text.request}</button>
          </fieldset>
        </form>
      ) : (
        <>
          <p role="alert">{text.active}</p>
          <p>
            {text.until}:{" "}
            <time dateTime={grant.expiresAt}>
              {new Date(grant.expiresAt).toLocaleString(language)}
            </time>
          </p>
          <button type="button" disabled={busy} onClick={() => void end()}>
            {text.end}
          </button>
          <h3>{text.sites}</h3>
          {!grant.sites.length && <p>{text.empty}</p>}
          <ul>
            {grant.sites.map((site) => (
              <li key={site.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void inspect(site.id)}
                >
                  {site.name}
                </button>
              </li>
            ))}
          </ul>
          {selected && (
            <article>
              <h3>{selected.site.name}</h3>
              {selected.draft && (
                <>
                  <h4>
                    {text.draft} — {text.revision} {selected.draft.revision}
                  </h4>
                  <FileList
                    files={selected.draft.files}
                    empty={text.noFiles}
                    language={language}
                    siteId={selected.site.id}
                  />
                </>
              )}
              <h4>{text.versions}</h4>
              {selected.versions.map((version) => (
                <section key={version.number}>
                  <h5>
                    {text.version} {version.number}
                  </h5>
                  {version.description && <p>{version.description}</p>}
                  <FileList
                    files={version.files}
                    empty={text.noFiles}
                    language={language}
                    siteId={selected.site.id}
                    version={version.number}
                  />
                </section>
              ))}
            </article>
          )}
        </>
      )}
    </section>
  );
}

function FileList({
  files,
  empty,
  language,
  siteId,
  version,
}: {
  files: { path: string; size: number }[];
  empty: string;
  language: keyof typeof copy;
  siteId: string;
  version?: number;
}) {
  if (files.length === 0) return <p>{empty}</p>;
  return (
    <ul>
      {files.map(({ path, size }) => {
        const query = new URLSearchParams({
          path,
          ...(version === undefined ? {} : { version: String(version) }),
        });
        return (
          <li key={path}>
            <a
              href={`/api/v1/admin/support/sites/${siteId}/file?${query}`}
              download
            >
              <code>{path}</code>
            </a>{" "}
            ({size.toLocaleString(language)} B)
          </li>
        );
      })}
    </ul>
  );
}
