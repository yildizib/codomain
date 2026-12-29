"use client";

import { useTranslations } from "next-intl";
import { Button } from "../../src/components/ui/button";
import { Checkbox } from "../../src/components/ui/checkbox";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import type { EntryFormProps, GoogleEntryProps } from "./entry-types";

/** The divider between the Google button and the email fields. */
export function OrDivider() {
  const t = useTranslations("auth");
  return (
    <div className="flex items-center gap-3.5 text-[13.5px] text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
      {t("or")}
    </div>
  );
}

export function SignInForm({
  busy,
  onSubmit,
  onMode,
  onGoogle,
}: EntryFormProps & GoogleEntryProps) {
  const t = useTranslations("auth");
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-[18px]">
      <h1>{t("login.title")}</h1>
      <Button
        fullWidth
        disabled={busy}
        onClick={(event) => onGoogle(event.currentTarget.form!)}
      >
        {t("login.google")}
      </Button>
      <OrDivider />
      <Field label={t("email")}>
        <Input type="email" name="email" autoComplete="email" required />
      </Field>
      <Field label={t("password")}>
        <Input
          type="password"
          name="password"
          autoComplete="current-password"
          required
        />
      </Field>
      <div className="flex items-center justify-between gap-3">
        <Checkbox name="remember" label={t("login.remember")} />
        <Button
          variant="link"
          className="text-small"
          disabled={busy}
          onClick={() => onMode("reset-request")}
        >
          {t("login.forgot")}
        </Button>
      </div>
      <Button type="submit" variant="primary" fullWidth disabled={busy}>
        {t("login.submit")}
      </Button>
      <p className="text-muted">
        {t("login.noAccount")}{" "}
        <Button
          variant="link"
          disabled={busy}
          onClick={() => onMode("register")}
        >
          {t("login.register")}
        </Button>
      </p>
    </form>
  );
}
