"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  adminActionSchema,
  adminRestorePreviewRequestSchema,
  type AdminAction,
  type AdminRestorePreview,
  type AdminRestoreStatus,
} from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Scoped recovery",
    hint: "Enter the SHA-256 of a verified preview published by the recovery Worker.",
    digest: "Preview SHA-256",
    load: "Load verified preview",
    point: "Recovery point",
    manifest: "Backup chain SHA-256",
    expires: "Preview expires",
    scope: { account: "Account", site: "Site", version: "Version" },
    draft: "Draft",
    version: "Version",
    hostname: "Site label",
    state: "Site state",
    siteStates: {
      online: "Online",
      offline: "Offline",
      trash: "In trash",
      purging: "Being permanently deleted",
    },
    live: "Live version ID",
    floor: "Minimum version counter",
    added: "Added",
    removed: "Removed",
    replaced: "Replaced",
    reason: "Recovery reason",
    password: "Administrator password",
    send: "Send email code",
    code: "Administrator email code",
    confirm: "Authorize this preview",
    authorized: "This preview was authorized. No data has been restored.",
    authorizationExpires: "Authorization expires",
    applyHint:
      "Starting replaces the scope above with the archived data. The recovery Worker must still be waiting for this preview.",
    apply: "Start recovery",
    unavailable:
      "No request was sent. Check that you are signed in, that the recovery Worker is waiting for this preview and that the authorization has not expired.",
    queued: "The recovery is queued for the Worker.",
    running: "The recovery is running. Keep this page open to see its outcome.",
    succeeded: "The recovery is complete. Backup of the replaced data:",
    restoreFailed:
      "The recovery failed and no data was replaced. To retry this authorization before its deadline, start the Worker again for the same preview. Otherwise publish a fresh preview.",
    unknown:
      "The outcome is unknown. Do not start another recovery until you have checked the audit log for this authorization and request:",
    recheck: "Check the outcome again",
    back: "Discard preview",
    failed:
      "The preview or code could not be verified. Check the details or request a fresh preview.",
  },
  tr: {
    title: "Seçili kapsamı geri yükleme",
    hint: "Kurtarma Worker’ının yayımladığı doğrulanmış önizlemenin SHA-256 özetini girin.",
    digest: "Önizleme SHA-256 özeti",
    load: "Doğrulanmış önizlemeyi aç",
    point: "Kurtarma noktası",
    manifest: "Yedek zincirinin SHA-256 özeti",
    expires: "Önizleme son geçerlilik zamanı",
    scope: { account: "Hesap", site: "Site", version: "Sürüm" },
    draft: "Taslak",
    version: "Sürüm",
    hostname: "Site etiketi",
    state: "Site durumu",
    siteStates: {
      online: "Yayında",
      offline: "Yayın dışı",
      trash: "Çöp kutusunda",
      purging: "Kalıcı olarak siliniyor",
    },
    live: "Yayındaki sürüm kimliği",
    floor: "Asgari sürüm sayacı",
    added: "Eklenecek",
    removed: "Kaldırılacak",
    replaced: "Değiştirilecek",
    reason: "Geri yükleme nedeni",
    password: "Yönetici parolası",
    send: "E-posta kodu gönder",
    code: "Yönetici e-posta kodu",
    confirm: "Bu önizlemeyi yetkilendir",
    authorized: "Bu önizleme yetkilendirildi. Henüz veri geri yüklenmedi.",
    authorizationExpires: "Yetki son geçerlilik zamanı",
    applyHint:
      "Başlattığınızda yukarıdaki kapsam arşivdeki verilerle değiştirilir. Kurtarma Worker’ı bu önizleme için hâlâ bekliyor olmalıdır.",
    apply: "Geri yüklemeyi başlat",
    unavailable:
      "Hiçbir istek gönderilmedi. Oturumunuzun açık olduğunu, kurtarma Worker’ının bu önizleme için beklediğini ve yetkinin süresinin dolmadığını kontrol edin.",
    queued: "Geri yükleme Worker için sıraya alındı.",
    running: "Geri yükleme sürüyor. Sonucu görmek için bu sayfayı açık tutun.",
    succeeded: "Geri yükleme tamamlandı. Değiştirilen verilerin yedeği:",
    restoreFailed:
      "Geri yükleme başarısız oldu ve hiçbir veri değiştirilmedi. Bu yetkiyi süresi dolmadan yeniden denemek için Worker’ı aynı önizlemeyle tekrar başlatın. Aksi halde yeni bir önizleme yayımlayın.",
    unknown:
      "Sonuç bilinmiyor. Denetim kaydında bu yetki ve isteği kontrol etmeden yeni bir geri yükleme başlatmayın:",
    recheck: "Sonucu yeniden denetle",
    back: "Önizlemeden vazgeç",
    failed:
      "Önizleme veya kod doğrulanamadı. Bilgileri kontrol edin veya yeni bir önizleme isteyin.",
  },
};

type ScopedCommand = Extract<AdminAction, { kind: "scoped-restore" }>;
type Site = AdminRestorePreview["sites"][number];
type Recovery = AdminRestoreStatus & { requestId: string };

const pollMilliseconds = 2000;
// The API answers with these only before it queues anything.
const refusedStatuses = [400, 401, 403, 409];

async function readRecovery(requestId: string): Promise<Recovery> {
  const { data } = await api
    .POST("/api/v1/admin/recovery/status", { body: { requestId } })
    .catch(() => ({ data: undefined }));
  return { ...(data ?? { status: "unknown" }), requestId };
}

function isActive(recovery: Recovery | undefined) {
  return recovery?.status === "queued" || recovery?.status === "running";
}

function FileImpact({
  files,
  text,
}: {
  files: NonNullable<Site["draftFiles"]>;
  text: (typeof copy)[keyof typeof copy];
}) {
  return (
    <ul>
      {(["added", "removed", "replaced"] as const).map((change) => (
        <li key={change}>
          {text[change]}: {files[change].length}
          {files[change].length > 0 && (
            <ul>
              {files[change].map((path) => (
                <li key={path}>
                  <code>{path}</code>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

function RecoveryOutcome({
  status,
  recovery: { backupId, requestId },
  authorizationId,
  text,
  busy,
  onRecheck,
}: {
  status: Exclude<Recovery["status"], "failed">;
  recovery: Recovery;
  authorizationId: string;
  text: (typeof copy)[keyof typeof copy];
  busy: boolean;
  onRecheck: () => void;
}) {
  if (status === "unknown")
    return (
      <>
        <p role="alert">
          {text.unknown} <code>{authorizationId}</code> /{" "}
          <code>{requestId}</code>
        </p>
        <button type="button" disabled={busy} onClick={onRecheck}>
          {text.recheck}
        </button>
      </>
    );
  return (
    <p role="status">
      {text[status]} {backupId && <code>{backupId}</code>}
    </p>
  );
}

export function ScopedRecovery({ language }: { language: keyof typeof copy }) {
  const text = copy[language];
  const [preview, setPreview] = useState<AdminRestorePreview>();
  const [pending, setPending] = useState<{
    command: ScopedCommand;
    challengeId: string;
  }>();
  const [authorization, setAuthorization] = useState<{
    id: string;
    expiresAt: string;
    command: ScopedCommand;
  }>();
  const [recovery, setRecovery] = useState<Recovery>();
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!recovery || !isActive(recovery)) return;
    let current = true;
    const timer = setTimeout(async () => {
      const next = await readRecovery(recovery.requestId);
      if (current) setRecovery(next);
    }, pollMilliseconds);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [recovery]);

  // A lost response may still have started the recovery, so it is never sent
  // again from here. Only the recorded outcome is read.
  async function apply({ id, command }: NonNullable<typeof authorization>) {
    const requestId = crypto.randomUUID();
    setBusy(true);
    setRefused(false);
    try {
      const { data, response } = await api.POST(
        "/api/v1/admin/recovery/apply",
        { body: { command, authorizationId: id, requestId } },
      );
      if (refusedStatuses.includes(response.status)) setRefused(true);
      else setRecovery({ ...(data ?? { status: "unknown" }), requestId });
    } catch {
      setRecovery({ status: "unknown", requestId });
    } finally {
      setBusy(false);
    }
  }

  async function recheck(requestId: string) {
    setBusy(true);
    setRecovery(await readRecovery(requestId));
    setBusy(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setFailed(false);
    try {
      if (!preview) {
        const request = adminRestorePreviewRequestSchema.parse({
          previewSha256: String(fields.get("digest") ?? "").trim(),
        });
        const { data } = await api.POST("/api/v1/admin/recovery/preview", {
          body: request,
        });
        if (!data) throw new Error("Preview not available");
        setPreview(data);
      } else if (pending) {
        const { data } = await api.POST("/api/v1/admin/actions/confirm", {
          body: { ...pending, code: String(fields.get("code") ?? "") },
        });
        if (!data?.restoreAuthorization)
          throw new Error("Authorization not available");
        setPending(undefined);
        setAuthorization({
          ...data.restoreAuthorization,
          command: pending.command,
        });
      } else {
        const password = String(fields.get("password") ?? "");
        const passwordInput = form.querySelector<HTMLInputElement>(
          'input[name="password"]',
        );
        if (passwordInput) passwordInput.value = "";
        const command = adminActionSchema.parse({
          kind: "scoped-restore",
          target: preview.target,
          backupManifestSha256: preview.backupManifestSha256,
          previewSha256: preview.previewSha256,
          reason: fields.get("reason"),
        });
        if (command.kind !== "scoped-restore" || !password)
          throw new Error("Invalid authorization input");
        const { data } = await api.POST("/api/v1/admin/actions/begin", {
          body: { command, password },
        });
        if (!data) throw new Error("Challenge not available");
        setPending({ command, challengeId: data.challengeId });
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="admin-scoped-recovery">
      <h2 id="admin-scoped-recovery">{text.title}</h2>
      {preview && (
        <>
          <p>
            {text.scope[preview.target.scope]}:{" "}
            <code>{preview.target.accountId}</code>
            {"siteId" in preview.target && (
              <>
                {" "}
                / <code>{preview.target.siteId}</code>
              </>
            )}
            {"versionId" in preview.target && (
              <>
                {" "}
                / <code>{preview.target.versionId}</code>
              </>
            )}
          </p>
          <dl>
            <dt>{text.point}</dt>
            <dd>
              <code>{preview.point}</code>
            </dd>
            <dt>{text.manifest}</dt>
            <dd>
              <code>{preview.backupManifestSha256}</code>
            </dd>
            <dt>{text.digest}</dt>
            <dd>
              <code>{preview.previewSha256}</code>
            </dd>
            <dt>{text.expires}</dt>
            <dd>
              <time dateTime={preview.expiresAt}>{preview.expiresAt}</time>
            </dd>
          </dl>
          {preview.sites.map((site) => (
            <section key={site.siteId}>
              <h3>
                {text.scope.site}: <code>{site.siteId}</code>
              </h3>
              <p>
                {text.hostname}: {site.currentHostname ?? "—"} →{" "}
                {site.archivedHostname ?? "—"}
              </p>
              <p>
                {text.state}:{" "}
                {site.currentSiteState
                  ? text.siteStates[site.currentSiteState]
                  : "—"}{" "}
                →{" "}
                {site.archivedSiteState
                  ? text.siteStates[site.archivedSiteState]
                  : "—"}
              </p>
              <p>
                {text.live}: {site.currentLiveVersionId ?? "—"} →{" "}
                {site.archivedLiveVersionId ?? "—"}
              </p>
              <p>
                {text.floor}: {site.minimumVersionFloor}
              </p>
              {site.draftFiles && (
                <>
                  <h4>{text.draft}</h4>
                  <FileImpact files={site.draftFiles} text={text} />
                </>
              )}
              {site.versions.map((version) => (
                <div key={version.id}>
                  <h4>
                    {text.version}: {version.currentNumber ?? "—"} →{" "}
                    {version.archivedNumber ?? "—"}
                  </h4>
                  <FileImpact files={version.files} text={text} />
                </div>
              ))}
            </section>
          ))}
        </>
      )}
      {authorization ? (
        recovery && recovery.status !== "failed" ? (
          <RecoveryOutcome
            status={recovery.status}
            recovery={recovery}
            authorizationId={authorization.id}
            text={text}
            busy={busy}
            onRecheck={() => void recheck(recovery.requestId)}
          />
        ) : (
          <>
            {recovery && <p role="alert">{text.restoreFailed}</p>}
            <p role="status">
              {text.authorized} {text.authorizationExpires}:{" "}
              <time dateTime={authorization.expiresAt}>
                {authorization.expiresAt}
              </time>
            </p>
            <p>{text.applyHint}</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void apply(authorization)}
            >
              {text.apply}
            </button>
            {refused && <p role="alert">{text.unavailable}</p>}
          </>
        )
      ) : (
        <form
          // A new step must not inherit what was typed into the previous one.
          key={!preview ? "preview" : pending ? "code" : "approval"}
          onSubmit={(event) => void submit(event)}
        >
          {!preview ? (
            <>
              <p>{text.hint}</p>
              <label>
                {text.digest}
                <input
                  name="digest"
                  autoComplete="off"
                  pattern="[a-f0-9]{64}"
                  required
                />
              </label>
              <button disabled={busy}>{text.load}</button>
            </>
          ) : pending ? (
            <>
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
              <button disabled={busy}>{text.confirm}</button>
            </>
          ) : (
            <>
              <label>
                {text.reason}
                <input name="reason" required />
              </label>
              <label>
                {text.password}
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <button disabled={busy}>{text.send}</button>
            </>
          )}
        </form>
      )}
      {preview && !isActive(recovery) && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setPreview(undefined);
            setPending(undefined);
            setAuthorization(undefined);
            setRecovery(undefined);
            setRefused(false);
            setFailed(false);
          }}
        >
          {text.back}
        </button>
      )}
      {failed && <p role="alert">{text.failed}</p>}
    </section>
  );
}
