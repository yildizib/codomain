"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { createPanelApi } from "../../src/api-client";
import { LanguageSwitch } from "../../src/components/shell/language-switch";
import { Button } from "../../src/components/ui/button";
import { Checkbox } from "../../src/components/ui/checkbox";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Logo } from "../../src/components/ui/logo";
import { Notice } from "../../src/components/ui/notice";
import {
  rememberCustomerLanguage,
  useLanguageValue,
} from "../../src/customer-language";
import { fill, useAdminText } from "./use-admin-text";

const api = createPanelApi();

/** Administrator sign-in: password, email code or recovery code. */
export function AdminSignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const text = useAdminText("signIn");
  const language = useLanguageValue();
  const [step, setStep] = useState<"login" | "otp">("login");
  const [recovery, setRecovery] = useState(false);
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[]>();
  const [status, setStatus] = useState<"failed" | "unavailable">();
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (seconds < 1) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "");
    setBusy(true);
    setStatus(undefined);
    try {
      if (step === "login") {
        const { data } = await api.POST("/api/v1/admin/login", {
          body: {
            email: read("email"),
            password: read("password"),
            ...(recovery ? { recoveryCode: read("recovery").trim() } : {}),
          },
        });
        if (data?.status === "signed-in") onSignedIn();
        else if (data?.status === "otp-required") {
          setStep("otp");
          setSeconds(60);
        } else
          setStatus(
            data?.status === "mail-unavailable" ? "unavailable" : "failed",
          );
      } else {
        const { data } = await api.POST("/api/v1/admin/login/verify", {
          body: { code: read("code") },
        });
        if (!data?.accepted) setStatus("failed");
        else if (data.recoveryCodes?.length)
          setNewRecoveryCodes(data.recoveryCodes);
        else onSignedIn();
      }
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setStatus(undefined);
    try {
      const { data, response } = await api.POST("/api/v1/admin/login/resend");
      if (data?.status === "otp-required") setSeconds(60);
      else if (data?.status === "mail-unavailable") {
        setSeconds(60);
        setStatus("unavailable");
      } else {
        const retryAfter = Number(response.headers.get("Retry-After"));
        if (response.status === 429 && retryAfter > 0) setSeconds(retryAfter);
        setStatus("failed");
      }
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      id="main"
      lang={language}
      className="grid min-h-dvh place-items-center bg-bg p-4 text-ink desk:p-6"
    >
      <div className="flex w-full max-w-[360px] flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Logo />
            <span className="text-h2 font-medium text-muted">
              {language === "tr" ? "Yönetim" : "Administration"}
            </span>
          </span>
          <LanguageSwitch
            language={language}
            onChange={rememberCustomerLanguage}
            short
          />
        </div>
        {newRecoveryCodes ? (
          <section className="flex flex-col gap-4">
            <h1>{text.saveCodes}</h1>
            <p className="text-muted">{text.saveCodesBody}</p>
            <ol className="flex flex-col gap-1 rounded-tile border border-line bg-surface p-4 font-mono text-small">
              {newRecoveryCodes.map((code) => (
                <li key={code}>
                  <code>{code}</code>
                </li>
              ))}
            </ol>
            <Button variant="primary" fullWidth onClick={onSignedIn}>
              {text.saved}
            </Button>
          </section>
        ) : (
          <form
            key={step}
            className="flex flex-col gap-[18px]"
            onSubmit={(event) => void submit(event)}
          >
            <h1>{step === "login" ? text.title : text.codeTitle}</h1>
            {step === "otp" && <p className="text-muted">{text.codeBody}</p>}
            {status && (
              <Notice tone="danger">
                {status === "failed" ? text.failed : text.unavailable}
              </Notice>
            )}
            <fieldset disabled={busy} className="flex flex-col gap-[18px]">
              {step === "login" ? (
                <>
                  <Field label={text.email}>
                    <Input
                      name="email"
                      type="email"
                      autoComplete="username"
                      required
                    />
                  </Field>
                  <Field label={text.password}>
                    <Input
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                    />
                  </Field>
                  <Checkbox
                    label={text.recovery}
                    checked={recovery}
                    onChange={(event) => setRecovery(event.target.checked)}
                  />
                  {recovery && (
                    <Field label={text.recoveryCode}>
                      <Input
                        name="recovery"
                        type="password"
                        autoComplete="off"
                        required
                      />
                    </Field>
                  )}
                  <Button type="submit" variant="primary" fullWidth>
                    {recovery ? text.signIn : text.continue}
                  </Button>
                  <Link href="/admin/setup" className="font-semibold">
                    {text.setup}
                  </Link>
                </>
              ) : (
                <>
                  <Field label={text.code}>
                    <Input
                      name="code"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      autoComplete="one-time-code"
                      required
                    />
                  </Field>
                  <Button type="submit" variant="primary" fullWidth>
                    {text.signIn}
                  </Button>
                  <Button
                    variant="link"
                    disabled={seconds > 0}
                    onClick={() => void resend()}
                  >
                    {seconds > 0
                      ? fill(text.resendWait, { seconds })
                      : text.resend}
                  </Button>
                  <Button
                    variant="link"
                    onClick={() => {
                      setStatus(undefined);
                      setStep("login");
                    }}
                  >
                    {text.restart}
                  </Button>
                </>
              )}
            </fieldset>
          </form>
        )}
      </div>
    </main>
  );
}
