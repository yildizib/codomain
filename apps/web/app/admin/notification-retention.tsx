"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { AdminSection } from "./admin-section";
import { useAdminText } from "./use-admin-text";
import { notificationRetentionSchema } from "@codomain/contracts/notifications";

const api = createPanelApi();
const endpoint = "/api/v1/admin/notification-retention";

export function NotificationRetention() {
  const text = useAdminText("notificationRetention");
  const [days, setDays] = useState<number>();
  const [status, setStatus] = useState<"failed" | "saved">();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    void api.GET(endpoint, { signal: request.signal }).then(
      ({ data }) => {
        if (request.signal.aborted) return;
        const parsed = notificationRetentionSchema.safeParse(data);
        if (parsed.success) setDays(parsed.data.days);
        else setStatus("failed");
      },
      () => {
        if (!request.signal.aborted) setStatus("failed");
      },
    );
    return () => request.abort();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("days");
    const input = notificationRetentionSchema.safeParse({
      days: Number(value),
    });
    if (!input.success) {
      setStatus("failed");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.POST(endpoint, { body: input.data });
      if (data) {
        setDays(data.days);
        setStatus("saved");
      } else setStatus("failed");
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminSection id="notification-retention" title={text.title}>
      <p className="text-muted">{text.description}</p>
      {days !== undefined && (
        <form
          className="grid gap-4"
          key={days}
          onSubmit={(event) => void save(event)}
        >
          <Field label={text.days} className="max-w-xs">
            <Input
              type="number"
              name="days"
              min={1}
              max={3650}
              required
              defaultValue={days}
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" type="submit" disabled={busy}>
              {text.save}
            </Button>
          </div>
        </form>
      )}
      {status && <Notice>{text[status]}</Notice>}
    </AdminSection>
  );
}
