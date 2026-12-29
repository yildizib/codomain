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
import { Notice } from "../../src/components/ui/notice";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { AdminSection } from "./admin-section";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();

type ScopedCommand = Extract<AdminAction, { kind: "scoped-restore" }>;
type ScopedText = ReturnType<typeof useAdminText<"scopedRecovery">>;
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
  text: ScopedText;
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
  text: ScopedText;
  busy: boolean;
  onRecheck: () => void;
}) {
  if (status === "unknown")
    return (
      <>
        <Notice tone="danger">
          {text.unknown} <code>{authorizationId}</code> /{" "}
          <code>{requestId}</code>
        </Notice>
        <Button type="button" disabled={busy} onClick={onRecheck}>
          {text.recheck}
        </Button>
      </>
    );
  return (
    <Notice>
      {text[status]} {backupId && <code>{backupId}</code>}
    </Notice>
  );
}

export function ScopedRecovery() {
  const text = useAdminText("scopedRecovery");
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
    <AdminSection id="admin-scoped-recovery" title={text.title}>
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
            {recovery && <Notice tone="danger">{text.restoreFailed}</Notice>}
            <Notice>
              {text.authorized} {text.authorizationExpires}:{" "}
              <time dateTime={authorization.expiresAt}>
                {authorization.expiresAt}
              </time>
            </Notice>
            <p>{text.applyHint}</p>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void apply(authorization)}
            >
              {text.apply}
            </Button>
            {refused && <Notice tone="danger">{text.unavailable}</Notice>}
          </>
        )
      ) : (
        <form
          className="grid gap-4"
          // A new step must not inherit what was typed into the previous one.
          key={!preview ? "preview" : pending ? "code" : "approval"}
          onSubmit={(event) => void submit(event)}
        >
          {!preview ? (
            <>
              <p>{text.hint}</p>
              <Field label={text.digest}>
                <Input
                  name="digest"
                  autoComplete="off"
                  pattern="[a-f0-9]{64}"
                  required
                />
              </Field>
              <Button variant="primary" type="submit" disabled={busy}>
                {text.load}
              </Button>
            </>
          ) : pending ? (
            <>
              <Field label={text.code}>
                <Input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  required
                />
              </Field>
              <Button variant="primary" type="submit" disabled={busy}>
                {text.confirm}
              </Button>
            </>
          ) : (
            <>
              <Field label={text.reason}>
                <Input name="reason" required />
              </Field>
              <Field label={text.password}>
                <Input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </Field>
              <Button variant="primary" type="submit" disabled={busy}>
                {text.send}
              </Button>
            </>
          )}
        </form>
      )}
      {preview && !isActive(recovery) && (
        <Button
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
        </Button>
      )}
      {failed && <Notice tone="danger">{text.failed}</Notice>}
    </AdminSection>
  );
}
