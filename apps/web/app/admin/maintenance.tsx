"use client";

import { useState, type FormEvent } from "react";
import {
  maintenanceCommandSchema,
  maintenanceSurfaceSchema,
  type MaintenanceSurface,
} from "@codomain/contracts/maintenance";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Textarea } from "../../src/components/ui/textarea";
import { Checkbox } from "../../src/components/ui/checkbox";
import { Dialog, DialogContent } from "../../src/components/ui/dialog";
import { List, ListRow } from "../../src/components/ui/list";
import { fill, useAdminText } from "./use-admin-text";

const api = createPanelApi();

export function Maintenance() {
  const text = useAdminText("maintenance");
  const [surface, setSurface] = useState<MaintenanceSurface>();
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
      if (!surface) return;
      const input = maintenanceCommandSchema.safeParse({
        surface,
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

  function close(open: boolean) {
    if (open) return;
    setSurface(undefined);
    setClear(false);
    setMessage(undefined);
  }

  return (
    <>
      <List aria-label={text.list}>
        {maintenanceSurfaceSchema.options.map((item) => (
          <ListRow key={item}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{text.surfaces[item]}</p>
              {item === "live" && (
                <p className="text-small text-muted">{text.liveHint}</p>
              )}
            </div>
            <Button onClick={() => setSurface(item)}>{text.take}</Button>
          </ListRow>
        ))}
      </List>
      <Dialog open={surface !== undefined} onOpenChange={close}>
        {surface && (
          <DialogContent
            title={fill(text.dialogTitle, { service: text.surfaces[surface] })}
            description={text.dialogHelp}
            closeLabel={text.close}
          >
            <form className="grid gap-4" onSubmit={(event) => void save(event)}>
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
              {message && <Notice>{text[message]}</Notice>}
              <Button variant="primary" type="submit" disabled={busy}>
                {text.save}
              </Button>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
