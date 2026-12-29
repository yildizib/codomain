"use client";

import { useState, type FormEvent } from "react";
import { adminLimitSchema } from "@codomain/contracts/admin";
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

export function Limits({ accountId }: { accountId?: string }) {
  const text = useAdminText("limits");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"saved" | "failed">();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = fields.get("value");
    const input = adminLimitSchema.safeParse({
      resource: fields.get("resource"),
      accountId: String(fields.get("accountId") ?? "").trim() || null,
      value: value ? Number(value) : null,
      reason: fields.get("reason"),
    });
    if (!input.success) {
      setMessage("failed");
      return;
    }
    setBusy(true);
    setMessage(undefined);
    try {
      const { data } = await api.POST("/api/v1/admin/limits", {
        body: input.data,
      });
      setMessage(data?.accepted ? "saved" : "failed");
    } catch {
      setMessage("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminSection id="admin-limits" title={text.title}>
      <form className="grid gap-4" onSubmit={(event) => void save(event)}>
        <Field label={text.resource}>
          <Select name="resource">
            {Object.entries(text.resources).map(([resource, label]) => (
              <option key={resource} value={resource}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {accountId ? (
          <input type="hidden" name="accountId" value={accountId} />
        ) : (
          <Field label={text.account}>
            <Input name="accountId" autoComplete="off" />
          </Field>
        )}
        <Field label={text.value}>
          <Input name="value" type="number" min={0} step={1} />
        </Field>
        <Field label={text.reason}>
          <Textarea name="reason" maxLength={500} required />
        </Field>
        <Button variant="primary" type="submit" disabled={busy}>
          {text.button}
        </Button>
      </form>
      {message && <Notice>{text[message]}</Notice>}
    </AdminSection>
  );
}
