"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { OnboardingProgress } from "@codomain/contracts/account";
import { createPanelApi } from "../../src/api-client";
import { cn } from "../../src/cn";
import { Button } from "../../src/components/ui/button";
import { Card } from "../../src/components/ui/card";
import { Notice } from "../../src/components/ui/notice";
import { useToast } from "../../src/components/ui/toast";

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

/** The first-site guide. It never names an assistant: one connection detail. */
export function CustomerOnboarding({ csrfToken }: { csrfToken: string }) {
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
      const { data } = await api.POST(route, {
        body: update,
        headers: { "X-CSRF-Token": csrfToken },
      });
      if (data) setProgress(data);
      else setSaveFailed(true);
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

  const index = progress ? steps.indexOf(progress.step) : 0;
  const previous = steps[index - 1];
  const next = steps[index + 1];
  const step = progress?.step ?? "intro";
  const link = links[step];
  return (
    <section aria-labelledby="customer-onboarding">
      <Card padded className="flex flex-col gap-5">
        <h2 id="customer-onboarding">{t("title")}</h2>
        {progress === undefined && <p role="status">{t("loading")}</p>}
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
        {progress?.status === "active" && (
          <div className="grid grid-cols-1 gap-6 desk:grid-cols-[200px_1fr] desk:gap-10">
            <StepList current={index} status={progress.status} />
            <div className="flex flex-col gap-5" aria-live="polite">
              <div className="flex flex-col gap-2">
                <p className="text-small text-muted">
                  {t("step", { current: index + 1, total: steps.length })}
                </p>
                <h3>{t(`${step}.title`)}</h3>
                <p className="text-muted">{t(`${step}.body`)}</p>
              </div>
              {step === "prompt" && (
                <div className="flex flex-col gap-3">
                  <p className="rounded-tile border border-line bg-soft p-4">
                    {t("prompt.text")}
                  </p>
                  <div>
                    <Button disabled={busy} onClick={() => void copyPrompt()}>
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
                  variant={link ? "default" : "primary"}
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
                <Button
                  variant="quiet"
                  disabled={busy}
                  onClick={() => void save({ ...progress, status: "skipped" })}
                >
                  {t("skip")}
                </Button>
              </div>
            </div>
          </div>
        )}
        {progress?.status === "skipped" && (
          <div className="flex flex-wrap items-center gap-3">
            <p>{t("skipped")}</p>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void save({ ...progress, status: "active" })}
            >
              {t("resume")}
            </Button>
          </div>
        )}
        {progress?.status === "complete" && <p>{t("complete")}</p>}
        {progress &&
          (progress.step !== "intro" || progress.status !== "active") && (
            <div>
              <Button
                variant="quiet"
                disabled={busy}
                onClick={() => void save({ step: "intro", status: "active" })}
              >
                {t("restart")}
              </Button>
            </div>
          )}
      </Card>
    </section>
  );
}
