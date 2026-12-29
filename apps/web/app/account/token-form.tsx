"use client";

import { useTranslations } from "next-intl";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import type { EntryFormProps } from "./entry-types";

/** The page opened from an emailed link: confirm email or choose a password. */
export function TokenForm({
  kind,
  busy,
  disabled,
  onSubmit,
}: Pick<EntryFormProps, "busy" | "onSubmit"> & {
  kind: "verify" | "newPassword";
  disabled: boolean;
}) {
  const t = useTranslations("auth");
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-[18px]">
      <h1>{t(`${kind}.title`)}</h1>
      {kind === "newPassword" && (
        <Field label={t("password")} hint={t("register.hint")}>
          <Input
            type="password"
            name="password"
            autoComplete="new-password"
            required
          />
        </Field>
      )}
      <Button
        type="submit"
        variant="primary"
        fullWidth
        disabled={busy || disabled}
      >
        {t(`${kind}.submit`)}
      </Button>
    </form>
  );
}
