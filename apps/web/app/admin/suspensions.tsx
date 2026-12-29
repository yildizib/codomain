"use client";

import { useState, type FormEvent } from "react";
import { adminSuspensionSchema } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Textarea } from "../../src/components/ui/textarea";
import { Select } from "../../src/components/ui/select";
import { AdminSection } from "./admin-section";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();

export function Suspensions({
  accountId,
  siteId,
  onCancel,
}: {
  accountId?: string;
  siteId?: string;
  /** When given (inside a dialog), a quiet cancel button sits left of confirm. */
  onCancel?: () => void;
}) {
  const text = useAdminText("suspensions");
  const [action, setAction] = useState<"suspend" | "lift">("suspend");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<
    "saved" | "invalid" | "missing" | "failed"
  >();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const siteId = String(fields.get("siteId") ?? "").trim();
    const date = String(fields.get("endsAt") ?? "");
    const endsAt = date ? new Date(date) : undefined;
    if (endsAt && !(endsAt.getTime() > Date.now())) {
      setStatus("invalid");
      return;
    }
    const input = adminSuspensionSchema.safeParse({
      accountId: String(fields.get("accountId") ?? "").trim(),
      ...(siteId && { siteId }),
      action,
      reason: fields.get("reason"),
      ...(action === "suspend" && { endsAt: endsAt?.toISOString() ?? null }),
    });
    if (!input.success) {
      setStatus("invalid");
      return;
    }
    setBusy(true);
    setStatus(undefined);
    try {
      const { siteId, ...command } = input.data;
      const { data, response } = await api.POST("/api/v1/admin/suspensions", {
        body: { ...command, ...(siteId && { siteId }) },
      });
      setStatus(
        data?.accepted
          ? "saved"
          : response.status === 404
            ? "missing"
            : "failed",
      );
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminSection id="admin-suspensions" title={text.title}>
      {!accountId && <p id="suspension-scope">{text.scope}</p>}
      <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
        {accountId ? (
          <input type="hidden" name="accountId" value={accountId} />
        ) : (
          <Field label={text.account}>
            <Input name="accountId" autoComplete="off" required />
          </Field>
        )}
        {accountId ? (
          siteId && <input type="hidden" name="siteId" value={siteId} />
        ) : (
          <Field label={text.site}>
            <Input
              name="siteId"
              autoComplete="off"
              aria-describedby="suspension-scope"
            />
          </Field>
        )}
        <Field label={text.action}>
          <Select
            value={action}
            onChange={(event) =>
              setAction(event.target.value === "lift" ? "lift" : "suspend")
            }
          >
            <option value="suspend">{text.suspend}</option>
            <option value="lift">{text.lift}</option>
          </Select>
        </Field>
        {action === "suspend" && (
          <Field label={text.endsAt}>
            <Input name="endsAt" type="datetime-local" />
          </Field>
        )}
        <Field label={text.reason}>
          <Textarea name="reason" required maxLength={500} />
        </Field>
        <div className="flex flex-wrap justify-end gap-3">
          {onCancel && (
            <Button variant="quiet" onClick={onCancel}>
              {text.cancel}
            </Button>
          )}
          <Button
            variant={action === "suspend" ? "danger" : "primary"}
            type="submit"
            disabled={busy}
          >
            {text.apply}
          </Button>
        </div>
      </form>
      {status && <Notice>{text[status]}</Notice>}
    </AdminSection>
  );
}
