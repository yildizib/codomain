"use client";

import { useState, type FormEvent } from "react";
import {
  adminActionSchema,
  adminRestorePreviewRequestSchema,
  type AdminAction,
  type AdminRestorePreview,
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
    back: "Önizlemeden vazgeç",
    failed:
      "Önizleme veya kod doğrulanamadı. Bilgileri kontrol edin veya yeni bir önizleme isteyin.",
  },
};

type ScopedCommand = Extract<AdminAction, { kind: "scoped-restore" }>;
type Site = AdminRestorePreview["sites"][number];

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

export function ScopedRecovery({ language }: { language: keyof typeof copy }) {
  const text = copy[language];
  const [preview, setPreview] = useState<AdminRestorePreview>();
  const [pending, setPending] = useState<{
    command: ScopedCommand;
    challengeId: string;
  }>();
  const [authorization, setAuthorization] = useState<{ expiresAt: string }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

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
        setAuthorization(data.restoreAuthorization);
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
    <section
      aria-labelledby="admin-scoped-recovery"
      style={{ overflowWrap: "anywhere" }}
    >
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
        <p role="status">
          {text.authorized} {text.authorizationExpires}:{" "}
          <time dateTime={authorization.expiresAt}>
            {authorization.expiresAt}
          </time>
        </p>
      ) : (
        <form onSubmit={(event) => void submit(event)}>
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
      {preview && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setPreview(undefined);
            setPending(undefined);
            setAuthorization(undefined);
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
