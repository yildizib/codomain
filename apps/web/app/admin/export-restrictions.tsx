"use client";

import { useState, type FormEvent } from "react";
import { adminExportRestrictionSchema } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Select } from "../../src/components/ui/select";
import { AdminSection } from "./admin-section";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();

export function ExportRestrictions({ accountId }: { accountId?: string }) {
  const text = useAdminText("exportRestrictions");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<
    "saved" | "invalid" | "missing" | "failed"
  >();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const siteId = String(fields.get("siteId") ?? "").trim();
    const input = adminExportRestrictionSchema.safeParse({
      accountId: String(fields.get("accountId") ?? "").trim(),
      ...(siteId && { siteId }),
      action: fields.get("action"),
      reason: fields.get("reason"),
    });
    if (!input.success) {
      setStatus("invalid");
      return;
    }
    setBusy(true);
    setStatus(undefined);
    try {
      const { siteId, ...command } = input.data;
      const { data, response } = await api.POST(
        "/api/v1/admin/export-restrictions",
        {
          body: { ...command, ...(siteId && { siteId }) },
        },
      );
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
    <AdminSection id="admin-export-restrictions" title={text.title}>
      <p id="export-restriction-scope">{text.scope}</p>
      <form className="grid gap-4" onSubmit={submit}>
        <fieldset
          className="grid min-w-0 gap-3 border-0 p-0"
          disabled={busy}
          aria-labelledby="admin-export-restrictions"
        >
          {accountId ? (
            <input type="hidden" name="accountId" value={accountId} />
          ) : (
            <Field label={text.account}>
              <Input name="accountId" autoComplete="off" required />
            </Field>
          )}
          {!accountId && (
            <Field label={text.site}>
              <Input
                name="siteId"
                autoComplete="off"
                aria-describedby="export-restriction-scope"
              />
            </Field>
          )}
          <Field label={text.action}>
            <Select name="action">
              <option value="restrict">{text.restrict}</option>
              <option value="lift">{text.lift}</option>
            </Select>
          </Field>
          <Field label={text.reason}>
            <Input name="reason" maxLength={500} required />
          </Field>
          <Button variant="primary" type="submit">
            {text.apply}
          </Button>
        </fieldset>
      </form>
      {status && <Notice>{text[status]}</Notice>}
    </AdminSection>
  );
}
