"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { OnboardingProgress } from "@codomain/contracts/account";
import { createPanelApi } from "../../src/api-client";
import { cn } from "../../src/cn";
import { Button } from "../../src/components/ui/button";
import { Logo } from "../../src/components/ui/logo";
import { Notice } from "../../src/components/ui/notice";
import { SegmentedControl } from "../../src/components/ui/segmented-control";
import { useToast } from "../../src/components/ui/toast";
import {
  rememberCustomerLanguage,
  type CustomerLanguage,
} from "../../src/customer-language";

const api = createPanelApi();
const route = "/api/v1/account/onboarding";
const steps = [
  "intro",
  "site",
  "credential",
  "connection",
  "prompt",
  "publish",
] as const;
type Step = (typeof steps)[number];
const links: Partial<Record<Step, { href: string; label: string }>> = {
  site: { href: "/sites", label: "action.site" },
  credential: { href: "/account/assistants", label: "action.assistants" },
  connection: { href: "/account/assistants", label: "action.assistants" },
  publish: { href: "/sites/manage", label: "action.manage" },
};

function StepList({ current, status }: { current: number; status: string }) {
  const t = useTranslations("onboarding");
  return (
    <ol
      aria-label={t("stepsLabel")}
      className="flex gap-1.5 desk:flex-col desk:gap-0"
    >
      {steps.map((step, index) => {
        const state =
          status === "complete" || index < current
            ? "done"
            : index === current
              ? "now"
              : "later";
        return (
          <li
            key={step}
            {...(state === "now" ? { "aria-current": "step" as const } : {})}
            className={cn(
              "flex flex-1 items-center gap-3.5 desk:min-h-12 desk:flex-none",
              state === "later" ? "text-muted" : "text-ink",
              state === "now" ? "font-semibold" : "font-medium",
            )}
          >
            <i
              aria-hidden="true"
              className={cn(
                "h-2 w-full rounded-[3px_5px_3px_3px] border-[1.5px] desk:size-5 desk:flex-none desk:rounded-[4px_10px_4px_4px] desk:border-2",
                state === "later" && "border-dashed border-line-strong",
                state !== "later" && "border-solid border-primary",
                state === "done" && "bg-primary",
              )}
            />
            <span className="sr-only desk:not-sr-only">
              {t(`${step}.label`)}
            </span>
            {state === "done" && <span className="sr-only">✓</span>}
          </li>
        );
      })}
    </ol>
  );
}

async function postProgress(update: OnboardingProgress, csrfToken: string) {
  const { data } = await api.POST(route, {
    body: update,
    headers: { "X-CSRF-Token": csrfToken },
  });
  return data;
}

/** Settings entry: starts the guide again from its first step. */
export function RestartGuideButton({ csrfToken }: { csrfToken: string }) {
  const t = useTranslations("onboarding");
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">(
    "idle",
  );
  async function restart() {
    setState("busy");
    try {
      const data = await postProgress(
        { step: "intro", status: "active" },
        csrfToken,
      );
      setState(data ? "done" : "failed");
    } catch {
      setState("failed");
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3" aria-live="polite">
      {state === "done" ? (
        <Button asChild variant="primary">
          <Link href="/account">{t("openGuide")}</Link>
        </Button>
      ) : (
        <Button disabled={state === "busy"} onClick={() => void restart()}>
          {t("restart")}
        </Button>
      )}
      {state === "failed" && <Notice tone="danger">{t("saveFailed")}</Notice>}
    </div>
  );
}

/**
 * The first-site guide. While it is active it is a full page of its own;
 * otherwise the normal overview is shown. It never names an
 * assistant: one connection detail.
 */
export function CustomerOnboarding({
  csrfToken,
  language,
  overview,
}: {
  csrfToken: string;
  language: CustomerLanguage;
  /** The normal page; `banner` carries the guide's own notices. */
  overview: (banner: ReactNode) => ReactNode;
}) {
  const t = useTranslations("onboarding");
  const toast = useToast();
  const [progress, setProgress] = useState<OnboardingProgress | null>();
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    function receive(value: OnboardingProgress | null) {
      if (!request.signal.aborted) setProgress(value);
    }
    void api.GET(route, { signal: request.signal }).then(
      ({ data }) => receive(data ?? null),
      () => receive(null),
    );
    return () => request.abort();
  }, [reload]);

  async function save(update: OnboardingProgress) {
    setBusy(true);
    setSaveFailed(false);
    try {
      const data = await postProgress(update, csrfToken);
      if (data) {
        setProgress(data);
        if (data.status === "complete") toast.show(t("complete"));
      } else setSaveFailed(true);
    } catch {
      setSaveFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(t("prompt.text"));
      toast.show(t("prompt.copied"));
    } catch {
      /* Copying is a convenience; the text stays visible to select. */
    }
  }

  if (progress === undefined) {
    return (
      <p role="status" className="p-5 text-muted">
        {t("loading")}
      </p>
    );
  }
  if (progress === null || progress.status !== "active") {
    return overview(
      <>
        {progress === null && (
          <Notice
            tone="danger"
            action={
              <Button
                variant="quiet"
                onClick={() => {
                  setProgress(undefined);
                  setReload(reload + 1);
                }}
              >
                {t("retry")}
              </Button>
            }
          >
            {t("failed")}
          </Notice>
        )}
        {saveFailed && <Notice tone="danger">{t("saveFailed")}</Notice>}
        {progress?.status === "skipped" && (
          <Notice
            action={
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => void save({ ...progress, status: "active" })}
              >
                {t("resume")}
              </Button>
            }
          >
            {t("skipped")}
          </Notice>
        )}
      </>,
    );
  }

  const index = steps.indexOf(progress.step);
  const previous = steps[index - 1];
  const next = steps[index + 1];
  const step = progress.step;
  const link = links[step];
  return (
    <div>
      <main
        id="main"
        lang={language}
        className="mx-auto flex min-h-dvh max-w-[1000px] flex-col gap-[26px] px-4 pt-4 pb-12 desk:gap-11 desk:px-10 desk:pt-7 desk:pb-[72px]"
      >
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Logo />
          <div className="flex flex-wrap items-center gap-1">
            <SegmentedControl
              label={t("language")}
              value={language}
              options={[
                { value: "tr", label: "TR", name: "Türkçe", lang: "tr" },
                { value: "en", label: "EN", name: "English", lang: "en" },
              ]}
              onChange={rememberCustomerLanguage}
            />
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => void save({ ...progress, status: "skipped" })}
            >
              {t("skip")}
            </Button>
          </div>
        </header>
        <div className="grid grid-cols-1 items-start gap-[26px] desk:grid-cols-[250px_minmax(0,1fr)] desk:gap-14">
          <StepList current={index} status={progress.status} />
          <div className="flex flex-col gap-[26px]" aria-live="polite">
            {saveFailed && <Notice tone="danger">{t("saveFailed")}</Notice>}
            <div className="flex flex-col gap-2">
              <p className="text-small text-muted">
                {t("step", { current: index + 1, total: steps.length })}
              </p>
              <h1>{t(`${step}.title`)}</h1>
              <p className="text-muted">{t(`${step}.body`)}</p>
            </div>
            {step === "prompt" && (
              <div className="flex flex-col gap-3">
                <p className="rounded-tile border border-line bg-soft p-[18px] text-[14px] leading-[1.6] [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {t("prompt.text")}
                </p>
                <div>
                  <Button
                    variant="primary"
                    disabled={busy}
                    onClick={() => void copyPrompt()}
                  >
                    {t("prompt.copy")}
                  </Button>
                </div>
              </div>
            )}
            {link && (
              <div>
                <Button asChild variant="primary">
                  <Link href={link.href}>{t(link.label as never)}</Link>
                </Button>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={link || step === "prompt" ? "default" : "primary"}
                disabled={busy}
                onClick={() =>
                  void save(
                    next
                      ? { step: next, status: "active" }
                      : { ...progress, status: "complete" },
                  )
                }
              >
                {next ? t("next") : t("finish")}
              </Button>
              {previous && (
                <Button
                  variant="quiet"
                  disabled={busy}
                  onClick={() =>
                    void save({ step: previous, status: "active" })
                  }
                >
                  {t("back")}
                </Button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
