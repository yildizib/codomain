"use client";

import { useState, type FormEvent } from "react";
import {
  maintenanceCommandSchema,
  maintenanceSurfaceSchema,
} from "@codomain/contracts/maintenance";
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

export function Maintenance() {
  const text = useAdminText("maintenance");
  const [clear, setClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"saved" | "failed">();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage(undefined);
    try {
      const start = fields.get("start");
      const input = maintenanceCommandSchema.safeParse({
        surface: fields.get("surface"),
        window: clear
          ? null
          : {
              startsAt: (start
                ? new Date(String(start))
                : new Date()
              ).toISOString(),
              endsAt: new Date(String(fields.get("end") ?? "")).toISOString(),
              description: { en: fields.get("en"), tr: fields.get("tr") },
            },
      });
      if (!input.success) {
        setMessage("failed");
        return;
      }
      const { data } = await api.POST("/api/v1/admin/maintenance", {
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
    <AdminSection id="admin-maintenance" title={text.title}>
      <form className="grid gap-4" onSubmit={(event) => void save(event)}>
        <Field label={text.surface}>
          <Select name="surface">
            {maintenanceSurfaceSchema.options.map((surface) => (
              <option key={surface} value={surface}>
                {text.surfaces[surface]}
              </option>
            ))}
          </Select>
        </Field>
        <Checkbox
          checked={clear}
          onChange={(event) => setClear(event.target.checked)}
          label={text.clear}
        />
        {!clear && (
          <>
            <Field label={text.start}>
              <Input type="datetime-local" name="start" />
            </Field>
            <Field label={text.end}>
              <Input type="datetime-local" name="end" required />
            </Field>
            <Field label={text.english}>
              <Textarea name="en" maxLength={500} required />
            </Field>
            <Field label={text.turkish}>
              <Textarea name="tr" maxLength={500} required />
            </Field>
          </>
        )}
        <Button variant="primary" type="submit" disabled={busy}>
          {text.save}
        </Button>
      </form>
      {message && <Notice>{text[message]}</Notice>}
    </AdminSection>
  );
}
