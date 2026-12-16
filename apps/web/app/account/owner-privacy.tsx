"use client";

import { useEffect, useState, type FormEvent } from "react";
import type {
  OwnerActionChallenge,
  OwnerPrivacyStatus,
} from "@codomain/contracts/privacy";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();

const copy = {
  en: {
    title: "Privacy and account deletion",
    loading: "Loading privacy settings…",
    unavailable:
      "The privacy action could not continue. Check your details or try again.",
    sent: "Check your email to confirm this action.",
    description:
      "Deleting your account takes your sites offline immediately. You have seven days to cancel before your account and content are permanently deleted.",
    pending:
      "Deletion is pending. Your Dashboard is read-only. Cancelling preserves your content and addresses; sites and assistant credentials stay offline until you restore them.",
    deadline: "Scheduled deletion",
    administratorPending:
      "An administrator scheduled this deletion. You can export your data. Only an administrator can cancel this deletion.",
    remaining: (days: number) =>
      days === 0 ? "Deletion is due now." : `${days} day(s) remaining.`,
    request: "Send deletion code",
    cancel: "Send cancellation code",
    confirmDeletion: "Confirm account deletion",
    confirmCancellation: "Confirm cancellation",
    expired: "This code expired. Request a new one.",
    password: "Current password",
    code: "Email verification code",
    verifyGoogle: "Sign in again with Google",
  },
  tr: {
    title: "Gizlilik ve hesap silme",
    loading: "Gizlilik ayarları yükleniyor…",
    unavailable:
      "Gizlilik işlemi tamamlanamadı. Bilgilerinizi kontrol edin veya yeniden deneyin.",
    sent: "Bu işlemi onaylamak için e-postanızı kontrol edin.",
    description:
      "Hesap silme işlemi sitelerinizi hemen yayından kaldırır. Hesabınız ve içeriğiniz kalıcı olarak silinmeden önce işlemi iptal etmek için yedi gününüz var.",
    pending:
      "Silme işlemi bekliyor. Kontrol paneli salt okunurdur. İptal, içeriğinizi ve adreslerinizi korur; siteler ve asistan anahtarları siz yeniden etkinleştirene kadar devre dışı kalır.",
    deadline: "Planlanan silme tarihi",
    administratorPending:
      "Bu silme işlemini bir yönetici planladı. Verilerinizi dışa aktarabilirsiniz. İşlemi yalnızca bir yönetici iptal edebilir.",
    remaining: (days: number) =>
      days === 0 ? "Silme zamanı geldi." : `${days} gün kaldı.`,
    request: "Silme kodu gönder",
    cancel: "İptal kodu gönder",
    confirmDeletion: "Hesabı silmeyi onayla",
    confirmCancellation: "İptali onayla",
    expired: "Kodun süresi doldu. Yeni bir kod isteyin.",
    password: "Mevcut parola",
    code: "E-posta doğrulama kodu",
    verifyGoogle: "Google ile yeniden giriş yap",
  },
};

export function OwnerPrivacy({
  language,
  csrfToken,
  onStatus,
}: {
  language: keyof typeof copy;
  csrfToken: string;
  onStatus: (status: OwnerPrivacyStatus) => void;
}) {
  const text = copy[language];
  const [status, setStatus] = useState<OwnerPrivacyStatus>();
  const [challenge, setChallenge] = useState<OwnerActionChallenge>();
  const [notice, setNotice] = useState<"sent" | "unavailable" | "expired">();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const request = new AbortController();
    void api.GET("/api/v1/account/privacy", { signal: request.signal }).then(
      ({ data }) => {
        if (request.signal.aborted) return;
        if (!data) {
          setNotice("unavailable");
          return;
        }
        setStatus(data);
        onStatus(data);
      },
      () => {
        if (!request.signal.aborted) setNotice("unavailable");
      },
    );
    return () => request.abort();
  }, [onStatus]);
  const dueAt = status?.deletionDueAt;
  useEffect(() => {
    if (!dueAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [dueAt]);
  const purpose = dueAt ? "cancel-deletion" : "schedule-deletion";
  useEffect(() => {
    if (!challenge) return;
    const timer = window.setTimeout(
      () => {
        setChallenge(undefined);
        setNotice("expired");
      },
      Math.max(0, Date.parse(challenge.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [challenge]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setNotice(undefined);
    const params = { header: { "X-CSRF-Token": csrfToken } };
    try {
      if (challenge) {
        const { data } = await api.POST(
          "/api/v1/account/privacy/deletion/confirm",
          {
            params,
            body: {
              purpose,
              id: challenge.id,
              code: String(fields.get("code") ?? ""),
            },
          },
        );
        if (!data) {
          setNotice("unavailable");
          return;
        }
        form.reset();
        setChallenge(undefined);
        setStatus(data);
        setNow(Date.now());
        onStatus(data);
      } else {
        const { data } = await api.POST(
          "/api/v1/account/privacy/deletion/begin",
          {
            params,
            body:
              purpose === "cancel-deletion"
                ? { purpose }
                : {
                    purpose,
                    ...(status?.reauthentication === "password" && {
                      password: String(fields.get("password") ?? ""),
                    }),
                  },
          },
        );
        if (!data) {
          setNotice("unavailable");
          return;
        }
        form.reset();
        setChallenge(data);
        setNotice("sent");
      }
    } catch {
      setNotice("unavailable");
    } finally {
      setBusy(false);
    }
  }

  async function verifyGoogle() {
    setBusy(true);
    try {
      const { data } = await api.POST("/api/v1/account/google/start", {
        body: { kind: "login", remember: false },
      });
      if (data) window.location.assign(data.url);
      else setNotice("unavailable");
    } catch {
      setNotice("unavailable");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="owner-privacy">
      <h2 id="owner-privacy">{text.title}</h2>
      {!status && !notice && <p role="status">{text.loading}</p>}
      {status && (
        <>
          <p>
            {status.administratorDeletion
              ? text.administratorPending
              : dueAt
                ? text.pending
                : text.description}
          </p>
          {dueAt && (
            <p>
              {text.deadline}:{" "}
              <time dateTime={dueAt}>
                {new Date(dueAt).toLocaleString(language)}
              </time>
              {" — "}
              {text.remaining(
                Math.max(0, Math.ceil((Date.parse(dueAt) - now) / 86_400_000)),
              )}
            </p>
          )}
          {status.administratorDeletion ? null : !dueAt &&
            status.reauthentication === "google" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void verifyGoogle()}
            >
              {text.verifyGoogle}
            </button>
          ) : (
            <form onSubmit={(event) => void submit(event)}>
              {challenge ? (
                <>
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
                  <button type="submit" disabled={busy}>
                    {dueAt ? text.confirmCancellation : text.confirmDeletion}
                  </button>
                </>
              ) : (
                <>
                  {!dueAt && status.reauthentication === "password" && (
                    <label>
                      {text.password}{" "}
                      <input
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        required
                      />
                    </label>
                  )}
                  <button type="submit" disabled={busy}>
                    {dueAt ? text.cancel : text.request}
                  </button>
                </>
              )}
            </form>
          )}
        </>
      )}
      {notice && <p role="status">{text[notice]}</p>}
    </section>
  );
}
