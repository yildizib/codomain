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
import { Dialog, DialogContent } from "../../src/components/ui/dialog";
import { List, ListRow } from "../../src/components/ui/list";
import { PageHeader } from "../../src/components/ui/page-header";
import { StatusMark } from "../../src/components/ui/status-mark";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();

export function Administrators() {
  const language = useLanguageValue();
  const text = useAdminText("administrators");
  const [accounts, setAccounts] = useState<AdminAccounts>([]);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState<"failed" | "conflict">();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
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
      setAdding(false);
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
    <>
      <PageHeader
        title={text.pageTitle}
        description={text.description}
        action={
          <Button
            variant="primary"
            onClick={() => {
              setNotice(undefined);
              setAdding(true);
            }}
          >
            {text.add}
          </Button>
        }
      />
      {notice && !adding && <Notice tone="danger">{text[notice]}</Notice>}
      <section aria-labelledby="administrators" className="grid min-w-0 gap-3">
        <h2 id="administrators" className="sr-only">
          {text.title}
        </h2>
        {accounts.length > 0 && (
          <List>
            {accounts.map(
              ({ id, email, language: own, verifiedAt, disabledAt }) => {
                const action = disabledAt ? "enable" : "disable";
                return (
                  <ListRow
                    key={id}
                    className="flex-wrap items-center justify-between gap-x-4 gap-y-2"
                  >
                    <div className="grid min-w-0 flex-1 basis-56 gap-0.5">
                      <p className="break-all font-semibold">{email}</p>
                      <p className="text-small text-muted">
                        {own === "tr" ? "Türkçe" : "English"}
                      </p>
                    </div>
                    <StatusMark
                      kind={
                        disabledAt
                          ? "inactive"
                          : verifiedAt
                            ? "active"
                            : "draft"
                      }
                    >
                      {disabledAt
                        ? text.disabled
                        : verifiedAt
                          ? text.active
                          : text.pending}
                    </StatusMark>
                    <div className="flex flex-wrap gap-1">
                      <Button
                        variant="quiet"
                        disabled={busy}
                        aria-label={`${text[action]}: ${email}`}
                        onClick={() => change(id, action)}
                      >
                        {text[action]}
                      </Button>
                      <Button
                        variant="quiet"
                        disabled={busy}
                        aria-label={`${text.delete}: ${email}`}
                        onClick={() => change(id, "delete")}
                      >
                        {text.delete}
                      </Button>
                    </div>
                  </ListRow>
                );
              },
            )}
          </List>
        )}
      </section>
      <Dialog
        open={adding}
        onOpenChange={(open) => !open && !busy && setAdding(false)}
      >
        <DialogContent
          title={text.dialogTitle}
          description={text.dialogHelp}
          closeLabel={text.close}
        >
          <form className="grid gap-4" onSubmit={submit}>
            <fieldset
              className="grid min-w-0 gap-4 border-0 p-0"
              disabled={busy}
            >
              <Field label={text.email}>
                <Input name="email" type="email" autoComplete="off" required />
              </Field>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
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
              </div>
              {notice && <Notice tone="danger">{text[notice]}</Notice>}
              <div className="flex flex-wrap gap-3">
                <Button variant="primary" type="submit">
                  {text.add}
                </Button>
                <Button variant="quiet" onClick={() => setAdding(false)}>
                  {text.cancel}
                </Button>
              </div>
            </fieldset>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
