"use client";

import { useEffect, useState, type FormEvent } from "react";
import type {
  AdminAccounts,
  AdminAccountAction,
} from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Select } from "../../src/components/ui/select";
import { AdminSection } from "./admin-section";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();

export function Administrators() {
  const language = useLanguageValue();
  const text = useAdminText("administrators");
  const [accounts, setAccounts] = useState<AdminAccounts>([]);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState<"failed" | "conflict">();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    void api
      .GET("/api/v1/admin/accounts", { signal: request.signal })
      .then(({ data }) => {
        if (request.signal.aborted) return;
        if (data) setAccounts(data);
        else setNotice("failed");
      })
      .catch(() => {
        if (!request.signal.aborted) setNotice("failed");
      });
    return () => request.abort();
  }, [refresh]);

  async function update(
    send: () => Promise<{ response: Response }>,
    form?: HTMLFormElement,
  ) {
    setBusy(true);
    setNotice(undefined);
    try {
      const { response } = await send();
      if (!response.ok) {
        setNotice(response.status === 409 ? "conflict" : "failed");
        return;
      }
      form?.reset();
      setRefresh((previous) => previous + 1);
    } catch {
      setNotice("failed");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void update(
      () =>
        api.POST("/api/v1/admin/accounts", {
          body: {
            email: String(fields.get("email") ?? ""),
            password: String(fields.get("password") ?? ""),
            language: fields.get("language") === "tr" ? "tr" : "en",
          },
        }),
      form,
    );
  }

  function change(id: string, action: AdminAccountAction) {
    if (action === "delete" && !window.confirm(text.confirm)) return;
    void update(() =>
      api.POST("/api/v1/admin/accounts/change", { body: { id, action } }),
    );
  }

  return (
    <AdminSection id="administrators" title={text.title}>
      <form className="grid gap-4" onSubmit={submit}>
        <fieldset className="grid min-w-0 gap-3 border-0 p-0" disabled={busy}>
          <Field label={text.email}>
            <Input name="email" type="email" autoComplete="off" required />
          </Field>
          <Field label={text.password}>
            <Input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
            />
          </Field>
          <Field label={text.language}>
            <Select name="language" defaultValue={language}>
              <option value="en">English</option>
              <option value="tr">Türkçe</option>
            </Select>
          </Field>
          <Button variant="primary">{text.add}</Button>
        </fieldset>
      </form>
      {notice && <Notice tone="danger">{text[notice]}</Notice>}
      <ul>
        {accounts.map(({ id, email, verifiedAt, disabledAt }) => {
          const action = disabledAt ? "enable" : "disable";
          return (
            <li key={id}>
              <span>
                {email} —{" "}
                {disabledAt
                  ? text.disabled
                  : verifiedAt
                    ? text.active
                    : text.pending}
              </span>
              <Button
                type="button"
                disabled={busy}
                onClick={() => change(id, action)}
              >
                {text[action]}
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() => change(id, "delete")}
              >
                {text.delete}
              </Button>
            </li>
          );
        })}
      </ul>
    </AdminSection>
  );
}
