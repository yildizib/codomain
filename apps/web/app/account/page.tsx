"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import type { SignInResponse } from "@codomain/contracts/account";
import { subscribeToPanelEvents } from "../../src/session/panel-events";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import {
  rememberCustomerLanguage,
  useLanguageValue,
} from "../../src/customer-language";
import { AuthLayout } from "./auth-layout";
import { CheckEmail } from "./check-email";
import { CustomerHome, type Restriction } from "./customer-home";
import { EmailForm } from "./email-form";
import type { Mode, Policies } from "./entry-types";
import { LoginContinuation, type PendingLogin } from "./login-continuation";
import { RegisterForm } from "./register-form";
import { SignInForm } from "./sign-in-form";
import { TokenForm } from "./token-form";

const api = createPanelApi();

type Session = { verified: boolean; csrfToken: string };
type Notification = { text: string; tone: "info" | "danger" };

export default function AccountPage() {
  const language = useLanguageValue();
  const t = useTranslations("auth");
  const [mode, setMode] = useState<Mode>("login");
  const [token, setToken] = useState("");
  const [session, setSession] = useState<Session>();
  const [restriction, setRestriction] = useState<Restriction>("unknown");
  const [policies, setPolicies] = useState<Policies>();
  const [notice, setNotice] = useState<Notification>();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingLogin>();
  const [sentTo, setSentTo] = useState("");
  const [overviewVersion, setOverviewVersion] = useState(0);
  const headers = { "Accept-Language": language };
  const say = (text: string, tone: Notification["tone"] = "info") =>
    setNotice({ text, tone });

  useEffect(() => {
    const request = new AbortController();
    const query = new URLSearchParams(window.location.search);
    const requested = query.get("language");
    if (requested === "en" || requested === "tr")
      rememberCustomerLanguage(requested);
    if (query.get("mode") === "register") setMode("register");
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const action = fragment.get("action");
    if (action === "verify-email" || action === "reset-password") {
      setMode(action);
      setToken(fragment.get("token") ?? "");
      window.history.replaceState(null, "", window.location.pathname);
    }
    const google = fragment.get("google");
    if (google) {
      window.history.replaceState(null, "", window.location.pathname);
      if (google === "otp-required") {
        const expiresAt = Number(fragment.get("expiresAt"));
        const resendAt = Number(fragment.get("resendAt"));
        if (expiresAt > 0 && resendAt > 0)
          setPending({ status: "otp-required", expiresAt, resendAt });
      } else if (google === "session-limit") {
        void api
          .GET("/api/v1/account/login/sessions", { signal: request.signal })
          .then(({ data }) => {
            if (!request.signal.aborted) setPending(data);
          })
          .catch(() => {
            if (!request.signal.aborted)
              say(t("notice.googleDenied"), "danger");
          });
      } else if (google === "linked") say(t("notice.googleLinked"));
      else if (google !== "issued") say(t("notice.googleDenied"), "danger");
    }
    void api
      .GET("/api/v1/account/session", { signal: request.signal })
      .then(({ data }) => {
        if (!request.signal.aborted) setSession(data);
      })
      .catch(() => undefined);
    void api
      .GET("/api/v1/account/policies", { signal: request.signal })
      .then(({ data }) => {
        if (!request.signal.aborted) setPolicies(data);
      })
      .catch(() => undefined);
    return () => request.abort();
    // The first render decides how the page was opened; run once.
  }, []);

  const verified = session?.verified === true;
  useEffect(() => {
    if (!verified) return;
    const request = new AbortController();
    setRestriction("unknown");
    void api
      .GET("/api/v1/account/privacy", { signal: request.signal })
      .then(({ data }) => {
        if (request.signal.aborted || !data) return;
        setRestriction(
          data.suspended
            ? "suspended"
            : data.deletionDueAt
              ? "deletion"
              : "none",
        );
      })
      .catch(() => undefined);
    const refreshOverview = () => setOverviewVersion((version) => version + 1);
    const refresh = () => {
      refreshOverview();
      void api
        .GET("/api/v1/account/session", { signal: request.signal })
        .then(({ data, response }) => {
          // Only 401 means "no session"; an outage keeps what is known.
          if (!request.signal.aborted && (data || response.status === 401))
            setSession(data);
        })
        .catch(() => undefined);
    };
    const unsubscribeSession = subscribeToPanelEvents(
      ["refresh", "error"],
      refresh,
    );
    const unsubscribeOverview = subscribeToPanelEvents(
      ["jobs.changed", "notifications.changed"],
      refreshOverview,
    );
    return () => {
      request.abort();
      unsubscribeSession();
      unsubscribeOverview();
    };
  }, [verified]);

  function acceptSignIn(data: SignInResponse) {
    if ("verified" in data) {
      setSession(data);
      setPending(undefined);
    } else {
      setPending(data);
    }
  }

  async function startGoogle(form: HTMLFormElement) {
    const fields = new FormData(form);
    const remember = fields.has("remember");
    const registering = mode === "register";
    if (
      registering &&
      (!policies || !fields.has("terms") || !fields.has("privacy"))
    ) {
      form.reportValidity();
      return;
    }
    setBusy(true);
    setNotice(undefined);
    try {
      const { data, error } = await api.POST("/api/v1/account/google/start", {
        headers,
        body:
          registering && policies
            ? {
                kind: "register",
                remember,
                registration: { language, policies },
              }
            : { kind: "login", remember },
      });
      if (data) window.location.assign(data.url);
      else say(error?.message ?? t("notice.unavailable"), "danger");
    } catch {
      say(t("notice.unavailable"), "danger");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");
    const remember = fields.has("remember");
    setBusy(true);
    setNotice(undefined);
    try {
      switch (mode) {
        case "login": {
          const { data, error } = await api.POST("/api/v1/account/login", {
            headers,
            body: { email, password, remember },
          });
          if (data) acceptSignIn(data);
          else say(error?.message ?? t("notice.unavailable"), "danger");
          break;
        }
        case "register": {
          if (!policies || !fields.get("terms") || !fields.get("privacy"))
            return;
          const { error } = await api.POST("/api/v1/account/register", {
            headers,
            body: { email, password, language, policies },
          });
          if (error) say(error.message, "danger");
          else setSentTo(email);
          break;
        }
        case "resend":
        case "reset-request": {
          const path =
            mode === "resend"
              ? "/api/v1/account/verification/resend"
              : "/api/v1/account/password-reset/request";
          const { error } = await api.POST(path, { headers, body: { email } });
          if (error) say(error.message, "danger");
          else say(t("notice.accepted"));
          break;
        }
        case "verify-email": {
          const { error } = await api.POST(
            "/api/v1/account/verification/consume",
            { headers, body: { token } },
          );
          if (error) say(error.message, "danger");
          else {
            setToken("");
            setMode("login");
            const { data } = await api.GET("/api/v1/account/session", {
              headers,
            });
            setSession(data);
            say(t("notice.verified"));
          }
          break;
        }
        case "reset-password": {
          const { error } = await api.POST(
            "/api/v1/account/password-reset/consume",
            { headers, body: { token, password } },
          );
          if (error) say(error.message, "danger");
          else {
            setToken("");
            setMode("login");
            setSession(undefined);
            say(t("notice.reset"));
          }
          break;
        }
      }
      form.reset();
    } catch {
      say(t("notice.unavailable"), "danger");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (!session) return;
    setBusy(true);
    try {
      const { error } = await api.POST("/api/v1/account/logout", {
        headers,
        params: { header: { "X-CSRF-Token": session.csrfToken } },
      });
      if (error) say(error.message, "danger");
      else setSession(undefined);
    } catch {
      say(t("notice.unavailable"), "danger");
    } finally {
      setBusy(false);
    }
  }

  async function recheckSession() {
    setBusy(true);
    try {
      const { data } = await api.GET("/api/v1/account/session", { headers });
      setSession(data);
    } catch {
      say(t("notice.unavailable"), "danger");
    } finally {
      setBusy(false);
    }
  }

  async function resendTo(email: string) {
    setBusy(true);
    try {
      const { error } = await api.POST("/api/v1/account/verification/resend", {
        headers,
        body: { email },
      });
      if (error) say(error.message, "danger");
      else say(t("notice.accepted"));
    } catch {
      say(t("notice.unavailable"), "danger");
    } finally {
      setBusy(false);
    }
  }

  const fromEmailLink = mode === "verify-email" || mode === "reset-password";
  const change = (next: Mode) => {
    setMode(next);
    setSentTo("");
    setNotice(undefined);
  };
  const formProps = {
    busy,
    onSubmit: (e: FormEvent<HTMLFormElement>) => void submit(e),
    onMode: change,
  };
  const onGoogle = (form: HTMLFormElement) => void startGoogle(form);

  if (session?.verified && !fromEmailLink) {
    return (
      <CustomerHome
        language={language}
        csrfToken={session.csrfToken}
        refresh={overviewVersion}
        restriction={restriction}
        notice={notice?.text ?? ""}
      />
    );
  }

  return (
    <AuthLayout language={language}>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {pending ? (
        <LoginContinuation
          pending={pending}
          language={language}
          onContinue={acceptSignIn}
          onCancel={() => setPending(undefined)}
        />
      ) : fromEmailLink ? (
        <TokenForm
          {...formProps}
          kind={mode === "verify-email" ? "verify" : "newPassword"}
          disabled={!token}
        />
      ) : sentTo ? (
        <CheckEmail
          email={sentTo}
          busy={busy}
          onContinue={() => change("login")}
          onResend={() => void resendTo(sentTo)}
          onSignOut={() => change("login")}
        />
      ) : session ? (
        mode === "resend" ? (
          <EmailForm {...formProps} kind="resend" />
        ) : (
          <CheckEmail
            busy={busy}
            onContinue={() => void recheckSession()}
            onResend={() => change("resend")}
            onSignOut={() => void logout()}
          />
        )
      ) : mode === "register" ? (
        <RegisterForm {...formProps} onGoogle={onGoogle} policies={policies} />
      ) : mode === "reset-request" || mode === "resend" ? (
        <EmailForm
          {...formProps}
          kind={mode === "resend" ? "resend" : "reset"}
        />
      ) : (
        <SignInForm {...formProps} onGoogle={onGoogle} />
      )}
    </AuthLayout>
  );
}
