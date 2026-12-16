"use client";

import { useEffect, useState, type FormEvent } from "react";
import type {
  AdminAccounts,
  AdminAccountAction,
} from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Administrators",
    email: "Administrator email",
    password: "Initial password",
    language: "Administrator language",
    add: "Add administrator",
    enable: "Enable",
    disable: "Disable",
    delete: "Delete",
    active: "Active",
    disabled: "Disabled",
    pending: "Awaiting email verification",
    failed: "Administrator management could not continue.",
    conflict:
      "The address is already in use or the action would remove the last active administrator.",
    confirm: "Delete this administrator?",
  },
  tr: {
    title: "Yöneticiler",
    email: "Yönetici e-posta adresi",
    password: "İlk parola",
    language: "Yönetici dili",
    add: "Yönetici ekle",
    enable: "Etkinleştir",
    disable: "Devre dışı bırak",
    delete: "Sil",
    active: "Etkin",
    disabled: "Devre dışı",
    pending: "E-posta doğrulaması bekleniyor",
    failed: "Yönetici işlemi tamamlanamadı.",
    conflict:
      "Bu adres zaten kullanılıyor veya işlem son etkin yöneticiyi kaldıracak.",
    confirm: "Bu yönetici silinsin mi?",
  },
};

export function Administrators({ language }: { language: keyof typeof copy }) {
  const text = copy[language];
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
    <section aria-labelledby="administrators">
      <h2 id="administrators">{text.title}</h2>
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <label>
            {text.email}
            <input name="email" type="email" autoComplete="off" required />
          </label>
          <label>
            {text.password}
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
            />
          </label>
          <label>
            {text.language}
            <select name="language" defaultValue={language}>
              <option value="en">English</option>
              <option value="tr">Türkçe</option>
            </select>
          </label>
          <button>{text.add}</button>
        </fieldset>
      </form>
      {notice && <p role="alert">{text[notice]}</p>}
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
              <button
                type="button"
                disabled={busy}
                onClick={() => change(id, action)}
              >
                {text[action]}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => change(id, "delete")}
              >
                {text.delete}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
