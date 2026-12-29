"use client";

import { useState, type FormEvent } from "react";
import type { AdminSmtpSettings } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Select } from "../../src/components/ui/select";
import { AdminSection } from "./admin-section";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();

export function SmtpSettings() {
  const text = useAdminText("smtpSettings");
  const [external, setExternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"changed" | "failed">();

  async function replace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const read = (name: string) => String(fields.get(name) ?? "");
    const username = read("username");
    const password = read("password");
    const replyTo = read("replyTo").trim();
    const body = {
      connection: external
        ? {
            kind: "external",
            host: read("host").trim(),
            port: Number(read("port")),
            transport: read("transport") === "tls" ? "tls" : "starttls",
            ...(username || password ? { auth: { username, password } } : {}),
          }
        : { kind: "local" },
      sender: { name: read("senderName"), address: read("senderAddress") },
      connectionTimeoutMs: Number(read("timeout")) * 1000,
      ...(replyTo && { replyTo }),
    } satisfies AdminSmtpSettings;
    setBusy(true);
    setStatus(undefined);
    try {
      const { data } = await api.POST("/api/v1/admin/smtp", { body });
      setStatus(data?.status === "changed" ? "changed" : "failed");
      if (data?.status === "changed") {
        form.reset();
        setExternal(false);
      }
    } catch {
      setStatus("failed");
    } finally {
      const secret = form.elements.namedItem("password");
      if (secret instanceof HTMLInputElement) secret.value = "";
      setBusy(false);
    }
  }

  return (
    <AdminSection id="smtp-settings" title={text.title}>
      <form className="grid gap-4" onSubmit={replace}>
        <fieldset className="grid min-w-0 gap-3 border-0 p-0" disabled={busy}>
          <Field label={text.title}>
            <Select
              value={external ? "external" : "local"}
              onChange={(event) =>
                setExternal(event.target.value === "external")
              }
            >
              <option value="local">{text.local}</option>
              <option value="external">{text.external}</option>
            </Select>
          </Field>
          {external && (
            <>
              <Field label={text.host}>
                <Input name="host" required />
              </Field>
              <Field label={text.port}>
                <Input
                  name="port"
                  type="number"
                  min={1}
                  max={65535}
                  defaultValue={587}
                  required
                />
              </Field>
              <Field label={text.transport}>
                <Select name="transport">
                  <option value="starttls">STARTTLS</option>
                  <option value="tls">TLS</option>
                </Select>
              </Field>
              <Field label={text.username}>
                <Input name="username" autoComplete="off" />
              </Field>
              <Field label={text.password}>
                <Input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                />
              </Field>
            </>
          )}
          <Field label={text.senderName}>
            <Input name="senderName" defaultValue="Codomain" required />
          </Field>
          <Field label={text.senderAddress}>
            <Input name="senderAddress" type="email" required />
          </Field>
          <Field label={text.replyTo}>
            <Input name="replyTo" type="email" />
          </Field>
          <Field label={text.timeout}>
            <Input
              name="timeout"
              type="number"
              min={1}
              max={60}
              defaultValue={10}
              required
            />
          </Field>
          <Button variant="primary" type="submit">
            {text.submit}
          </Button>
        </fieldset>
      </form>
      {status && <Notice>{text[status]}</Notice>}
    </AdminSection>
  );
}
