"use client";

import { useTranslations } from "next-intl";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import type { EntryFormProps } from "./entry-types";

/** Asks for an email address: password reset or a new verification link. */
export function EmailForm({
  kind,
  busy,
  onSubmit,
  onMode,
}: EntryFormProps & { kind: "reset" | "resend" }) {
  const t = useTranslations("auth");
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-[18px]">
      <h1>{t(`${kind}.title`)}</h1>
      <Field label={t("email")}>
        <Input type="email" name="email" autoComplete="email" required />
      </Field>
      <Button type="submit" variant="primary" fullWidth disabled={busy}>
        {t(`${kind}.submit`)}
      </Button>
      <p>
        <Button variant="link" disabled={busy} onClick={() => onMode("login")}>
          {t("back")}
        </Button>
      </p>
    </form>
  );
}
