"use client";

import { useState, type FormEvent } from "react";
import { adminActionSchema, type AdminAction } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    title: "Customer deletion and emergency access",
    description:
      "Scheduling blocks access to the selected account or site and starts a seven-day countdown.",
    account: "Customer account ID",
    site: "Site ID (optional)",
    reason: "Reason",
    action: "Action",
    schedule: "Schedule deletion",
    cancel: "Cancel deletion",
    password: "Administrator password",
    code: "Administrator email code",
    begin: "Send confirmation code",
    confirm: "Confirm action",
    back: "Discard confirmation",
    sent: "Check your administrator email for the code.",
    accepted: "The action was applied.",
    failed:
      "The action could not continue. Check the details or request a fresh code.",
    deletion: "Deletion",
    "end-sessions": "End customer sessions",
    "revoke-mcp": "Permanently revoke MCP tokens",
    platform: "All customer accounts",
    renewal: "Require local-password renewal before the next sign-in",
  },
  tr: {
    title: "Müşteri silme ve acil erişim işlemleri",
    description:
      "Silme işlemi planlandığında seçilen hesaba veya siteye erişim engellenir ve yedi günlük süre başlar.",
    account: "Müşteri hesap kimliği",
    site: "Site kimliği (isteğe bağlı)",
    reason: "Neden",
    action: "İşlem",
    schedule: "Silmeyi planla",
    cancel: "Silmeyi iptal et",
    password: "Yönetici parolası",
    code: "Yönetici e-posta kodu",
    begin: "Onay kodu gönder",
    confirm: "İşlemi onayla",
    back: "Onaydan vazgeç",
    sent: "Kod için yönetici e-posta adresinizi kontrol edin.",
    accepted: "İşlem uygulandı.",
    failed:
      "İşlem tamamlanamadı. Bilgileri kontrol edin veya yeni kod isteyin.",
    deletion: "Silme",
    "end-sessions": "Müşteri oturumlarını sonlandır",
    "revoke-mcp": "MCP anahtarlarını kalıcı olarak iptal et",
    platform: "Tüm müşteri hesapları",
    renewal: "Sonraki girişten önce yerel parolanın yenilenmesini zorunlu kıl",
  },
};

export function AdministrativeActions({
  language,
}: {
  language: keyof typeof copy;
}) {
  const text = copy[language];
  const [pending, setPending] = useState<{
    command: Exclude<AdminAction, { kind: "scoped-restore" }>;
    challengeId: string;
  }>();
  const [status, setStatus] = useState<"sent" | "accepted" | "failed">();
  const [busy, setBusy] = useState(false);
  const [operation, setOperation] = useState<
    "deletion" | "end-sessions" | "revoke-mcp"
  >("deletion");
  const [platform, setPlatform] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setStatus(undefined);
    try {
      if (pending) {
        const { data } = await api.POST("/api/v1/admin/actions/confirm", {
          body: { ...pending, code: String(fields.get("code") ?? "") },
        });
        if (data?.accepted) {
          setPending(undefined);
          setStatus("accepted");
        } else {
          setStatus("failed");
        }
        return;
      }
      const siteId = String(fields.get("siteId") ?? "").trim();
      const accountId = String(fields.get("accountId") ?? "").trim();
      const reason = fields.get("reason");
      const input = adminActionSchema.safeParse(
        operation === "deletion"
          ? {
              kind: siteId ? "site-deletion" : "account-deletion",
              ...(siteId && { siteId }),
              accountId,
              action: fields.get("action"),
              reason,
            }
          : {
              kind: operation,
              target: platform
                ? { scope: "platform" }
                : { scope: "account", accountId },
              reason,
              ...(operation === "end-sessions" && {
                requirePasswordRenewal: fields.has("renewal"),
              }),
            },
      );
      const password = String(fields.get("password") ?? "");
      const passwordInput = form.querySelector<HTMLInputElement>(
        'input[name="password"]',
      );
      if (passwordInput) passwordInput.value = "";
      if (!input.success || input.data.kind === "scoped-restore" || !password) {
        setStatus("failed");
        return;
      }
      const { data } = await api.POST("/api/v1/admin/actions/begin", {
        body: { command: input.data, password },
      });
      if (data) {
        setPending({ command: input.data, challengeId: data.challengeId });
        setStatus("sent");
      } else {
        setStatus("failed");
      }
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }
  const command = pending?.command;

  return (
    <section aria-labelledby="admin-deletion">
      <h2 id="admin-deletion">{text.title}</h2>
      <p>{text.description}</p>
      <form onSubmit={(event) => void submit(event)}>
        {pending ? (
          <>
            <p>
              {command &&
                ("target" in command
                  ? `${text[command.kind]}: ${command.target.scope === "platform" ? text.platform : command.target.accountId}`
                  : `${text[command.action]}: ${command.kind === "site-deletion" ? command.siteId : command.accountId}`)}
            </p>
            <label>
              {text.code}
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                required
              />
            </label>
            <button type="submit" disabled={busy}>
              {text.confirm}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPending(undefined);
                setStatus(undefined);
              }}
            >
              {text.back}
            </button>
          </>
        ) : (
          <>
            <label>
              {text.action}
              <select
                value={operation}
                onChange={(event) => {
                  const selected = event.target.value;
                  setOperation(
                    selected === "end-sessions" || selected === "revoke-mcp"
                      ? selected
                      : "deletion",
                  );
                  setPlatform(false);
                }}
              >
                <option value="deletion">{text.deletion}</option>
                <option value="end-sessions">{text["end-sessions"]}</option>
                <option value="revoke-mcp">{text["revoke-mcp"]}</option>
              </select>
            </label>
            {operation !== "deletion" && (
              <label>
                <input
                  type="checkbox"
                  checked={platform}
                  onChange={(event) => setPlatform(event.target.checked)}
                />
                {text.platform}
              </label>
            )}
            {!platform && (
              <label>
                {text.account}
                <input name="accountId" autoComplete="off" required />
              </label>
            )}
            {operation === "end-sessions" && (
              <label>
                <input name="renewal" type="checkbox" />
                {text.renewal}
              </label>
            )}
            {operation === "deletion" && (
              <>
                <label>
                  {text.site}
                  <input name="siteId" autoComplete="off" />
                </label>
                <label>
                  {text.action}
                  <select name="action">
                    <option value="schedule">{text.schedule}</option>
                    <option value="cancel">{text.cancel}</option>
                  </select>
                </label>
              </>
            )}
            <label>
              {text.reason}
              <textarea name="reason" maxLength={500} required />
            </label>
            <label>
              {text.password}
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <button type="submit" disabled={busy}>
              {text.begin}
            </button>
          </>
        )}
      </form>
      {status && <p role="status">{text[status]}</p>}
    </section>
  );
}
