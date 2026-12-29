"use client";

import { useState, type FormEvent } from "react";
import { adminActionSchema, type AdminAction } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Textarea } from "../../src/components/ui/textarea";
import { Select } from "../../src/components/ui/select";
import { Checkbox } from "../../src/components/ui/checkbox";
import { AdminSection } from "./admin-section";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();

export function AdministrativeActions({
  accountId,
  operation: fixedOperation,
  platformOnly = false,
}: {
  accountId?: string;
  operation?: "deletion" | "end-sessions" | "revoke-mcp";
  platformOnly?: boolean;
}) {
  const text = useAdminText("administrativeActions");
  const [pending, setPending] = useState<{
    command: Exclude<AdminAction, { kind: "scoped-restore" }>;
    challengeId: string;
  }>();
  const [status, setStatus] = useState<"sent" | "accepted" | "failed">();
  const [busy, setBusy] = useState(false);
  const [operation, setOperation] = useState<
    "deletion" | "end-sessions" | "revoke-mcp"
  >(fixedOperation ?? (platformOnly ? "end-sessions" : "deletion"));
  const [platform, setPlatform] = useState(platformOnly);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setStatus(undefined);
    try {
      if (pending) {
        const { data } = await api.POST("/api/v1/admin/actions/confirm", {
          body: { ...pending, code: String(fields.get("code") ?? "") },
        });
        if (data?.accepted) {
          setPending(undefined);
          setStatus("accepted");
        } else {
          setStatus("failed");
        }
        return;
      }
      const siteId = String(fields.get("siteId") ?? "").trim();
      const accountId = String(fields.get("accountId") ?? "").trim();
      const reason = fields.get("reason");
      const input = adminActionSchema.safeParse(
        operation === "deletion"
          ? {
              kind: siteId ? "site-deletion" : "account-deletion",
              ...(siteId && { siteId }),
              accountId,
              action: fields.get("action"),
              reason,
            }
          : {
              kind: operation,
              target: platform
                ? { scope: "platform" }
                : { scope: "account", accountId },
              reason,
              ...(operation === "end-sessions" && {
                requirePasswordRenewal: fields.has("renewal"),
              }),
            },
      );
      const password = String(fields.get("password") ?? "");
      const passwordInput = form.querySelector<HTMLInputElement>(
        'input[name="password"]',
      );
      if (passwordInput) passwordInput.value = "";
      if (!input.success || input.data.kind === "scoped-restore" || !password) {
        setStatus("failed");
        return;
      }
      const { data } = await api.POST("/api/v1/admin/actions/begin", {
        body: { command: input.data, password },
      });
      if (data) {
        setPending({ command: input.data, challengeId: data.challengeId });
        setStatus("sent");
      } else {
        setStatus("failed");
      }
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }
  const command = pending?.command;

  return (
    <AdminSection id="admin-deletion" title={text.title}>
      <p>{text.description}</p>
      <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
        {pending ? (
          <>
            <p>
              {command &&
                ("target" in command
                  ? `${text[command.kind]}${command.target.scope === "platform" ? `: ${text.platform}` : ""}`
                  : text[command.action])}
            </p>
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
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                setPending(undefined);
                setStatus(undefined);
              }}
            >
              {text.back}
            </Button>
          </>
        ) : (
          <>
            {!fixedOperation && !platformOnly && (
              <Field label={text.action}>
                <Select
                  value={operation}
                  onChange={(event) => {
                    const selected = event.target.value;
                    setOperation(
                      selected === "end-sessions" || selected === "revoke-mcp"
                        ? selected
                        : "deletion",
                    );
                    setPlatform(false);
                  }}
                >
                  <option value="deletion">{text.deletion}</option>
                  <option value="end-sessions">{text["end-sessions"]}</option>
                  <option value="revoke-mcp">{text["revoke-mcp"]}</option>
                </Select>
              </Field>
            )}
            {operation !== "deletion" && !accountId && !platformOnly && (
              <Checkbox
                checked={platform}
                onChange={(event) => setPlatform(event.target.checked)}
                label={text.platform}
              />
            )}
            {!platform &&
              (accountId ? (
                <input type="hidden" name="accountId" value={accountId} />
              ) : (
                <Field label={text.account}>
                  <Input name="accountId" autoComplete="off" required />
                </Field>
              ))}
            {operation === "end-sessions" && (
              <Checkbox name="renewal" label={text.renewal} />
            )}
            {operation === "deletion" && (
              <>
                <Field label={text.site}>
                  <Input name="siteId" autoComplete="off" />
                </Field>
                <Field label={text.action}>
                  <Select name="action">
                    <option value="schedule">{text.schedule}</option>
                    <option value="cancel">{text.cancel}</option>
                  </Select>
                </Field>
              </>
            )}
            <Field label={text.reason}>
              <Textarea name="reason" maxLength={500} required />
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
              {text.begin}
            </Button>
          </>
        )}
      </form>
      {status && <Notice>{text[status]}</Notice>}
    </AdminSection>
  );
}
