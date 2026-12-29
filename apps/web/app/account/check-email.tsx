"use client";

import { useTranslations } from "next-intl";
import { Button } from "../../src/components/ui/button";

/** Shown to a customer whose email is not verified yet. */
export function CheckEmail({
  email,
  busy,
  onContinue,
  onResend,
  onSignOut,
}: {
  /** The address the link went to, when this page knows it. */
  email?: string;
  busy: boolean;
  onContinue: () => void;
  onResend: () => void;
  onSignOut: () => void;
}) {
  const t = useTranslations("auth");
  return (
    <section className="flex flex-col gap-[18px]">
      <h1>{t("mail.title")}</h1>
      {email ? (
        <p>{t.rich("mail.body", { email, b: (chunks) => <b>{chunks}</b> })}</p>
      ) : (
        <>
          <p>{t("mail.pending")}</p>
          <p>{t("mail.bodyUnknown")}</p>
        </>
      )}
      <Button variant="primary" fullWidth disabled={busy} onClick={onContinue}>
        {t("mail.continue")}
      </Button>
      <p className="text-muted">
        {t("mail.missing")}{" "}
        <Button variant="link" disabled={busy} onClick={onResend}>
          {t("mail.resend")}
        </Button>
      </p>
      <p>
        <Button variant="link" disabled={busy} onClick={onSignOut}>
          {t("mail.signOut")}
        </Button>
      </p>
    </section>
  );
}
