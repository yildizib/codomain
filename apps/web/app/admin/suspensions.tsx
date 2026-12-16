"use client";

import { useState, type FormEvent } from "react";
import { adminSuspensionSchema } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Account and site suspensions",
    account: "Customer account ID",
    site: "Site ID (optional)",
    scope: "Leave the site ID blank to apply the action to the account.",
    action: "Action",
    suspend: "Suspend",
    lift: "Lift suspension",
    endsAt: "Ends at (local time; leave blank for no expiry)",
    reason: "Reason",
    apply: "Apply restriction",
    saved: "Suspension change accepted.",
    invalid: "Enter valid IDs, a reason, and a future end time if specified.",
    missing: "The account or its site could not be found.",
    failed: "The suspension change could not be saved.",
  },
  tr: {
    title: "Hesap ve site askıya alma",
    account: "Müşteri hesap kimliği",
    site: "Site kimliği (isteğe bağlı)",
    scope: "İşlemi hesaba uygulamak için site kimliğini boş bırakın.",
    action: "İşlem",
    suspend: "Askıya al",
    lift: "Askıyı kaldır",
    endsAt: "Bitiş (yerel saat; süresiz işlem için boş bırakın)",
    reason: "Neden",
    apply: "Kısıtlamayı uygula",
    saved: "Askıya alma değişikliği kabul edildi.",
    invalid:
      "Geçerli kimlikler, bir neden ve varsa gelecekteki bitiş zamanını girin.",
    missing: "Hesap veya hesaba ait site bulunamadı.",
    failed: "Askıya alma değişikliği kaydedilemedi.",
  },
};

export function Suspensions({ language }: { language: keyof typeof copy }) {
  const text = copy[language];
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
    <section aria-labelledby="admin-suspensions">
      <h2 id="admin-suspensions">{text.title}</h2>
      <p id="suspension-scope">{text.scope}</p>
      <form onSubmit={(event) => void submit(event)}>
        <label>
          {text.account}
          <input name="accountId" autoComplete="off" required />
        </label>
        <label>
          {text.site}
          <input
            name="siteId"
            autoComplete="off"
            aria-describedby="suspension-scope"
          />
        </label>
        <label>
          {text.action}
          <select
            value={action}
            onChange={(event) =>
              setAction(event.target.value === "lift" ? "lift" : "suspend")
            }
          >
            <option value="suspend">{text.suspend}</option>
            <option value="lift">{text.lift}</option>
          </select>
        </label>
        {action === "suspend" && (
          <label>
            {text.endsAt}
            <input name="endsAt" type="datetime-local" />
          </label>
        )}
        <label>
          {text.reason}
          <textarea name="reason" required maxLength={500} />
        </label>
        <button type="submit" disabled={busy}>
          {text.apply}
        </button>
      </form>
      {status && <p role="status">{text[status]}</p>}
    </section>
  );
}
