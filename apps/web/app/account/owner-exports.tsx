"use client";

import { useEffect, useState, type FormEvent } from "react";
import type {
  OwnerActionChallenge,
  OwnerExport,
} from "@codomain/contracts/privacy";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Data exports",
    request: "Send export code",
    confirm: "Request export",
    code: "Email verification code",
    sent: "Check your email for the export code.",
    expiredCode: "The export code expired. Request another code.",
    unavailable: "The export action could not continue.",
    cooldown:
      "An export or verification code was recently requested. Try again later.",
    download: "Download ZIP",
    until: "Download deadline",
    queued: "Preparing",
    ready: "Ready",
    failed: "Preparation failed",
    expired: "Expired",
  },
  tr: {
    title: "Veri dışa aktarma",
    request: "Dışa aktarma kodu gönder",
    confirm: "Dışa aktarmayı iste",
    code: "E-posta doğrulama kodu",
    sent: "Kod için e-postanızı kontrol edin.",
    expiredCode: "Dışa aktarma kodunun süresi doldu. Yeni kod isteyin.",
    unavailable: "Dışa aktarma işlemi tamamlanamadı.",
    cooldown:
      "Yakın zamanda bir dışa aktarma veya doğrulama kodu istendi. Daha sonra yeniden deneyin.",
    download: "ZIP’i indir",
    until: "Son indirme tarihi",
    queued: "Hazırlanıyor",
    ready: "Hazır",
    failed: "Hazırlanamadı",
    expired: "Süresi doldu",
  },
};

export function OwnerExports({
  language,
  csrfToken,
}: {
  language: keyof typeof copy;
  csrfToken: string;
}) {
  const text = copy[language];
  const [entries, setEntries] = useState<OwnerExport[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [challenge, setChallenge] = useState<OwnerActionChallenge>();
  const [notice, setNotice] = useState<
    "sent" | "expiredCode" | "unavailable" | "cooldown"
  >();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        const { data } = await api.GET("/api/v1/account/privacy/exports", {
          signal: request.signal,
        });
        if (request.signal.aborted) return;
        if (!data) {
          setNotice("unavailable");
          return;
        }
        setEntries(data);
        if (
          data.some(({ status }) => status === "queued" || status === "ready")
        )
          timer = window.setTimeout(() => void load(), 5_000);
      } catch {
        if (!request.signal.aborted) setNotice("unavailable");
      }
    }
    void load();
    return () => {
      request.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [refresh]);
  useEffect(() => {
    if (!challenge) return;
    const timer = window.setTimeout(
      () => {
        setChallenge(undefined);
        setNotice("expiredCode");
      },
      Math.max(0, Date.parse(challenge.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [challenge]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const params = { header: { "X-CSRF-Token": csrfToken } };
    setBusy(true);
    setNotice(undefined);
    try {
      if (challenge) {
        const code = String(new FormData(form).get("code") ?? "");
        const result = await api.POST(
          "/api/v1/account/privacy/exports/confirm",
          {
            params,
            body: { id: challenge.id, code },
          },
        );
        if (!result.data) {
          setNotice(
            result.response.status === 429 ? "cooldown" : "unavailable",
          );
          return;
        }
        form.reset();
        setChallenge(undefined);
        setRefresh((version) => version + 1);
      } else {
        const result = await api.POST("/api/v1/account/privacy/exports/begin", {
          params,
          body: {},
        });
        if (!result.data) {
          setNotice(
            result.response.status === 429 ? "cooldown" : "unavailable",
          );
          return;
        }
        setChallenge(result.data);
        setNotice("sent");
      }
    } catch {
      setNotice("unavailable");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="owner-exports">
      <h2 id="owner-exports">{text.title}</h2>
      <form onSubmit={(event) => void submit(event)}>
        {challenge && (
          <label>
            {text.code}{" "}
            <input
              name="code"
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              required
            />
          </label>
        )}
        <button type="submit" disabled={busy}>
          {challenge ? text.confirm : text.request}
        </button>
      </form>
      {notice && <p role="status">{text[notice]}</p>}
      {entries.length > 0 && (
        <ul>
          {entries.map(({ id, requestedAt, status, expiresAt }) => (
            <li key={id}>
              <time dateTime={requestedAt}>
                {new Date(requestedAt).toLocaleString(language)}
              </time>
              {" — "}
              {text[status]}
              {status === "ready" && expiresAt && (
                <>
                  {" — "}
                  {text.until}:{" "}
                  <time dateTime={expiresAt}>
                    {new Date(expiresAt).toLocaleString(language)}
                  </time>
                  {" — "}
                  <a
                    href={`/api/v1/account/privacy/exports/${id}/download`}
                    download
                  >
                    {text.download}
                  </a>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
