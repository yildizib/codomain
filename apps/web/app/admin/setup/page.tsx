"use client";

import { useState, type FormEvent } from "react";
import type { AdminSmtpSettings } from "@codomain/contracts/admin";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { createPanelApi } from "../../../src/api-client";
import { Button } from "../../../src/components/ui/button";
import { Field } from "../../../src/components/ui/field";
import { Input } from "../../../src/components/ui/input";
import { Logo } from "../../../src/components/ui/logo";
import { Notice } from "../../../src/components/ui/notice";
import { PageHeader } from "../../../src/components/ui/page-header";
import { Select } from "../../../src/components/ui/select";
import { SegmentedControl } from "../../../src/components/ui/segmented-control";
import {
  rememberCustomerLanguage,
  useLanguageValue,
} from "../../../src/customer-language";

const api = createPanelApi();
export default function AdminSetupPage() {
  const language = useLanguageValue();
  const t = useTranslations("auth.setup");
  const [step, setStep] = useState<"claim" | "prepare" | "verify" | "done">(
    "claim",
  );
  const [external, setExternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<
    "error" | "smtpTestFailed" | "deliveryFailed"
  >();
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "");
    setBusy(true);
    setStatus(undefined);
    try {
      if (step === "claim") {
        const { data } = await api.POST("/api/v1/admin/setup/claim", {
          body: { token: read("token").trim() },
        });
        if (data?.accepted) setStep("prepare");
        else setStatus("error");
      } else if (step === "prepare") {
        const username = read("username");
        const replyTo = read("replyTo").trim();
        const smtp = {
          connection: external
            ? {
                kind: "external",
                host: read("host").trim(),
                port: Number(read("port")),
                transport: read("transport") === "tls" ? "tls" : "starttls",
                ...(username
                  ? { auth: { username, password: read("smtpPassword") } }
                  : {}),
              }
            : { kind: "local" },
          sender: { name: read("senderName"), address: read("senderAddress") },
          connectionTimeoutMs: Number(read("timeout")) * 1000,
          ...(replyTo ? { replyTo } : {}),
        } satisfies AdminSmtpSettings;
        const { data } = await api.POST("/api/v1/admin/setup/prepare", {
          body: {
            email: read("email"),
            password: read("password"),
            language,
            smtp,
          },
        });
        if (!data) setStatus("error");
        else if (data.status === "smtp-test-failed")
          setStatus("smtpTestFailed");
        else {
          setStep("verify");
          if (data.status === "code-delivery-failed")
            setStatus("deliveryFailed");
        }
      } else if (step === "verify") {
        const { data } = await api.POST("/api/v1/admin/setup/finish", {
          body: { code: read("code").trim() },
        });
        if (data) {
          setRecoveryCodes(data.recoveryCodes);
          setStep("done");
        } else setStatus("error");
      }
    } catch {
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }

  const field = (
    name: string,
    label: string,
    props: Record<string, unknown> = {},
  ) => (
    <Field label={label}>
      <Input name={name} {...props} />
    </Field>
  );
  return (
    <div>
      <main
        id="main"
        lang={language}
        className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col gap-6 px-5 py-8"
      >
        <div className="flex items-center justify-between gap-3">
          <Logo />
          <SegmentedControl
            label={t("language")}
            value={language}
            options={[
              { value: "tr", label: "TR", name: "Türkçe", lang: "tr" },
              { value: "en", label: "EN", name: "English", lang: "en" },
            ]}
            onChange={rememberCustomerLanguage}
          />
        </div>
        <PageHeader title={t("title")} />
        <p>
          <Button asChild variant="link">
            <Link href="/admin">{t("signIn")}</Link>
          </Button>
        </p>
        {status && <Notice tone="danger">{t(status)}</Notice>}
        {step === "done" ? (
          <>
            <p>{t("recovery")}</p>
            <ol className="flex flex-col gap-1">
              {recoveryCodes.map((code) => (
                <li key={code}>
                  <code>{code}</code>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <form key={step} onSubmit={submit}>
            <fieldset disabled={busy} className="flex flex-col gap-[18px]">
              {step === "claim" && (
                <>
                  {field("token", t("token"), {
                    type: "password",
                    required: true,
                    autoComplete: "off",
                  })}
                  <Button type="submit" variant="primary" fullWidth>
                    {t("continue")}
                  </Button>
                </>
              )}
              {step === "prepare" && (
                <>
                  {field("email", t("email"), {
                    type: "email",
                    autoComplete: "email",
                    required: true,
                  })}
                  {field("password", t("password"), {
                    type: "password",
                    autoComplete: "new-password",
                    minLength: 8,
                    maxLength: 128,
                    required: true,
                  })}
                  <Field label={t("smtp")}>
                    <Select
                      value={external ? "external" : "local"}
                      onChange={(event) =>
                        setExternal(event.target.value === "external")
                      }
                    >
                      <option value="local">{t("local")}</option>
                      <option value="external">{t("external")}</option>
                    </Select>
                  </Field>
                  {external && (
                    <>
                      {field("host", t("host"), { required: true })}
                      {field("port", t("port"), {
                        type: "number",
                        min: 1,
                        max: 65535,
                        defaultValue: 587,
                        required: true,
                      })}
                      <Field label={t("transport")}>
                        <Select name="transport">
                          <option value="starttls">STARTTLS</option>
                          <option value="tls">TLS</option>
                        </Select>
                      </Field>
                      {field("username", t("username"), {
                        autoComplete: "off",
                      })}
                      {field("smtpPassword", t("smtpPassword"), {
                        type: "password",
                        autoComplete: "off",
                      })}
                    </>
                  )}
                  {field("senderName", t("senderName"), {
                    defaultValue: "Codomain",
                    required: true,
                  })}
                  {field("senderAddress", t("senderAddress"), {
                    type: "email",
                    required: true,
                  })}
                  {field("replyTo", t("replyTo"), { type: "email" })}
                  {field("timeout", t("timeout"), {
                    type: "number",
                    min: 1,
                    max: 60,
                    defaultValue: 10,
                    required: true,
                  })}
                  <Button type="submit" variant="primary" fullWidth>
                    {t("test")}
                  </Button>
                </>
              )}
              {step === "verify" && (
                <>
                  {field("code", t("code"), {
                    inputMode: "numeric",
                    autoComplete: "one-time-code",
                    pattern: "[0-9]{6}",
                    required: true,
                  })}
                  <Button type="submit" variant="primary" fullWidth>
                    {t("verify")}
                  </Button>
                </>
              )}
            </fieldset>
          </form>
        )}
      </main>
    </div>
  );
}
