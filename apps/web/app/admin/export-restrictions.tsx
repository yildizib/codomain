"use client";

import { useState, type FormEvent } from "react";
import { adminExportRestrictionSchema } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Owner export restrictions",
    account: "Customer account ID",
    site: "Site ID (optional)",
    scope:
      "Leave the site ID blank to restrict exports for the entire account.",
    action: "Action",
    restrict: "Restrict exports",
    lift: "Lift export restriction",
    reason: "Reason",
    apply: "Save export restriction",
    saved: "Export restriction change accepted.",
    invalid: "Enter valid IDs and a reason.",
    missing: "The account or its site could not be found.",
    failed: "The export restriction could not be saved.",
  },
  tr: {
    title: "Hesap dışa aktarım kısıtlamaları",
    account: "Müşteri hesap kimliği",
    site: "Site kimliği (isteğe bağlı)",
    scope:
      "Tüm hesabın dışa aktarımını kısıtlamak için site kimliğini boş bırakın.",
    action: "İşlem",
    restrict: "Dışa aktarımı kısıtla",
    lift: "Dışa aktarım kısıtlamasını kaldır",
    reason: "Neden",
    apply: "Dışa aktarım kısıtlamasını kaydet",
    saved: "Dışa aktarım kısıtlaması değişikliği kabul edildi.",
    invalid: "Geçerli kimlikler ve bir neden girin.",
    missing: "Hesap veya hesaba ait site bulunamadı.",
    failed: "Dışa aktarım kısıtlaması kaydedilemedi.",
  },
};

export function ExportRestrictions({ language }: { language: "en" | "tr" }) {
  const text = copy[language];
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
    <section aria-labelledby="admin-export-restrictions">
      <h2 id="admin-export-restrictions">{text.title}</h2>
      <p id="export-restriction-scope">{text.scope}</p>
      <form onSubmit={submit}>
        <fieldset disabled={busy} aria-labelledby="admin-export-restrictions">
          <label>
            {text.account}
            <input name="accountId" autoComplete="off" required />
          </label>
          <label>
            {text.site}
            <input
              name="siteId"
              autoComplete="off"
              aria-describedby="export-restriction-scope"
            />
          </label>
          <label>
            {text.action}
            <select name="action">
              <option value="restrict">{text.restrict}</option>
              <option value="lift">{text.lift}</option>
            </select>
          </label>
          <label>
            {text.reason}
            <input name="reason" maxLength={500} required />
          </label>
          <button type="submit">{text.apply}</button>
        </fieldset>
      </form>
      {status && <p role="status">{text[status]}</p>}
    </section>
  );
}
