"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "../../src/components/ui/button";
import { Checkbox } from "../../src/components/ui/checkbox";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Notice } from "../../src/components/ui/notice";
import type { EntryFormProps, GoogleEntryProps, Policies } from "./entry-types";
import { PolicyDialog } from "./policy-dialog";
import { OrDivider } from "./sign-in-form";

export function RegisterForm({
  busy,
  onSubmit,
  onMode,
  onGoogle,
  policies,
}: EntryFormProps & GoogleEntryProps & { policies: Policies | undefined }) {
  const t = useTranslations("auth");
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const unavailable = !policies;
  return (
    <form
      onSubmit={(event) => {
        setAttempted(true);
        onSubmit(event);
      }}
      className="flex flex-col gap-[18px]"
    >
      <h1>{t("register.title")}</h1>
      <Button
        fullWidth
        disabled={busy || unavailable}
        onClick={(event) => {
          setAttempted(true);
          onGoogle(event.currentTarget.form!);
        }}
      >
        {t("register.google")}
      </Button>
      <OrDivider />
      <Field label={t("email")}>
        <Input type="email" name="email" autoComplete="email" required />
      </Field>
      <Field label={t("password")} hint={t("register.hint")}>
        <Input
          type="password"
          name="password"
          autoComplete="new-password"
          required
        />
      </Field>
      <fieldset className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <Checkbox
            name="terms"
            required
            checked={terms}
            onChange={(event) => setTerms(event.currentTarget.checked)}
            label={t("register.terms")}
          />
          <PolicyDialog
            policy="terms"
            version={policies?.terms}
            onAccept={() => setTerms(true)}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <Checkbox
            name="privacy"
            required
            checked={privacy}
            onChange={(event) => setPrivacy(event.currentTarget.checked)}
            label={t("register.privacy")}
          />
          <PolicyDialog
            policy="privacy"
            version={policies?.privacy}
            onAccept={() => setPrivacy(true)}
          />
        </div>
      </fieldset>
      {attempted && (!terms || !privacy) && (
        <p role="alert" className="text-small font-semibold text-danger">
          {t("register.needBoth")}
        </p>
      )}
      {unavailable && (
        <Notice tone="danger">{t("register.unavailable")}</Notice>
      )}
      <Button
        type="submit"
        variant="primary"
        fullWidth
        disabled={busy || unavailable}
      >
        {t("register.submit")}
      </Button>
      <p className="text-muted">
        {t("register.haveAccount")}{" "}
        <Button variant="link" disabled={busy} onClick={() => onMode("login")}>
          {t("login.submit")}
        </Button>
      </p>
    </form>
  );
}
