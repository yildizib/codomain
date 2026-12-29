"use client";

import { NextIntlClientProvider, useTranslations } from "next-intl";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { cn } from "../src/cn";
import { Button } from "../src/components/ui/button";
import { Logo } from "../src/components/ui/logo";
import { rememberCustomerLanguage } from "../src/customer-language";
import { messagesFor } from "../src/i18n/messages";

type Locale = "en" | "tr";
const steps = ["one", "two", "three", "four"] as const;
const problems = ["1", "2", "3", "4"] as const;
const questions = ["1", "2", "3", "4"] as const;
const tabs = ["ask", "show", "publish", "back"] as const;
type Tab = (typeof tabs)[number];

/** The route decides the language: "/" is English and "/tr" is Turkish. */
export function Landing({ locale }: { locale: Locale }) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messagesFor(locale)}
      onError={() => undefined}
    >
      <LandingPage locale={locale} />
    </NextIntlClientProvider>
  );
}

function SiteMock({
  stage,
  label,
}: {
  stage: "draft" | "preview" | "live";
  label: string;
}) {
  const t = useTranslations("landing.demo.site");
  const live = stage === "live";
  return (
    <div
      role="img"
      aria-label={label}
      className="overflow-hidden rounded-tile border border-line bg-[#f0ede6] p-4 text-[#1b1f1c]"
    >
      <div className="flex items-center justify-between text-[11px]">
        <b className="text-[14px]">{live ? t("name") : "atlas"}</b>
        <span className="flex gap-3">
          <span>{t("projects")}</span>
          <span>{t("studio")}</span>
          <span>{t("contact")}</span>
        </span>
      </div>
      <p className="mt-3 text-[22px] font-semibold leading-tight tracking-tight">
        {live ? t("since") : t("headline")}
      </p>
      <div className="mt-3 flex h-20 items-end gap-2" aria-hidden="true">
        <span className="h-16 w-1/4 bg-[#b9703f]" />
        <span className="h-20 w-1/4 bg-[#8fa3ad]" />
        <span
          className={cn(
            "w-1/4",
            stage === "draft" ? "h-14 bg-[#1b1f1c]" : "h-16 bg-[#b9b09f]",
          )}
        />
      </div>
    </div>
  );
}

function Heading({ children, id }: { children: ReactNode; id: string }) {
  return (
    <h2
      id={id}
      className="text-[28px] font-semibold leading-[1.1] tracking-[-0.03em] desk:text-[34px]"
    >
      {children}
    </h2>
  );
}

function LandingPage({ locale }: { locale: Locale }) {
  const t = useTranslations("landing");
  const common = useTranslations("common");
  const [tab, setTab] = useState<Tab>("ask");
  const stage = tab === "ask" ? "draft" : tab === "show" ? "preview" : "live";
  const account = `/account?language=${locale}`;
  const register = `/account?language=${locale}&mode=register`;
  return (
    <div>
      <main
        lang={locale}
        className="mx-auto flex max-w-[1180px] flex-col gap-20 px-5 pb-10 text-[17px] desk:gap-28 desk:px-10"
      >
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
          <Link href={locale === "tr" ? "/tr" : "/"} aria-label="Codomain">
            <Logo />
          </Link>
          <nav
            aria-label={t("nav.label")}
            className="hidden gap-7 text-small text-muted desk:flex"
          >
            <a href="#how">{t("nav.how")}</a>
            <a href="#solves">{t("nav.solves")}</a>
            <a href="#panel">{t("nav.panel")}</a>
            <a href="#faq">{t("nav.questions")}</a>
          </nav>
          <div className="flex items-center gap-2">
            <span
              role="group"
              aria-label={common("language")}
              className="inline-flex gap-1 rounded-control border border-line bg-surface p-0.5 text-small font-semibold"
            >
              {(["tr", "en"] as const).map((code) => (
                <Link
                  key={code}
                  href={code === "tr" ? "/tr" : "/"}
                  hrefLang={code}
                  lang={code}
                  aria-label={common(`languages.${code}`)}
                  aria-current={code === locale ? "true" : undefined}
                  onClick={() => rememberCustomerLanguage(code)}
                  className={cn(
                    "inline-flex min-h-10 min-w-11 items-center justify-center rounded-[8px] px-2.5",
                    code === locale ? "bg-primary text-on-primary" : "text-ink",
                  )}
                >
                  {code.toUpperCase()}
                </Link>
              ))}
            </span>
            <Button asChild variant="quiet" className="hidden desk:inline-flex">
              <Link href={account}>{t("signIn")}</Link>
            </Button>
            <Button asChild variant="primary">
              <Link href={register}>{t("start")}</Link>
            </Button>
          </div>
        </header>

        <section className="flex max-w-[820px] flex-col gap-5">
          <h1 className="text-[42px] font-semibold leading-[1.05] tracking-[-0.035em] desk:text-[52px]">
            {t("hero.title")}
          </h1>
          <p className="max-w-[640px] text-muted">{t("hero.lead")}</p>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="primary">
              <Link href={register}>{t("start")}</Link>
            </Button>
            <Button asChild>
              <Link href={account}>{t("signIn")}</Link>
            </Button>
          </div>
        </section>

        <section
          aria-label={t("demo.label")}
          className="-mt-8 rounded-panel bg-soft p-5 desk:p-8"
        >
          <div role="tablist" className="mb-6 flex flex-wrap gap-1">
            {tabs.map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={tab === name}
                onClick={() => setTab(name)}
                className={cn(
                  "min-h-11 rounded-control px-4 text-small font-semibold",
                  tab === name ? "bg-surface text-ink" : "text-muted",
                )}
              >
                {t(`demo.tabs.${name}`)}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="grid gap-6 desk:grid-cols-2">
            <div className="flex flex-col justify-end gap-3 text-small">
              <p className="ml-auto max-w-[90%] rounded-tile bg-primary p-3.5 text-on-primary">
                {t(`demo.${tab}.say`)}
              </p>
              <p className="max-w-[90%] rounded-tile bg-surface p-3.5">
                {t(`demo.${tab}.answer`)}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-small font-semibold">
                {t(`demo.${tab}.status`)}
              </p>
              <SiteMock stage={stage} label={t("demo.site.alt")} />
              <p className="text-caption text-muted">{t(`demo.${tab}.note`)}</p>
            </div>
          </div>
        </section>

        <section
          id="how"
          aria-labelledby="how-title"
          className="flex flex-col gap-6"
        >
          <div className="flex flex-col gap-3">
            <Heading id="how-title">{t("steps.title")}</Heading>
            <p className="text-muted">{t("steps.lead")}</p>
          </div>
          <ol className="grid gap-6 desk:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step} className="border-t-2 border-primary pt-3">
                <span className="text-small text-muted">{index + 1}</span>
                <h3 className="text-[17px] font-semibold">
                  {t(`steps.${step}`)}
                </h3>
                <p className="text-small text-muted">
                  {t(`steps.${step}Text`)}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section
          id="solves"
          aria-labelledby="solves-title"
          className="flex flex-col gap-6"
        >
          <Heading id="solves-title">{t("solves.title")}</Heading>
          <ul className="border-b border-line">
            {problems.map((n) => (
              <li
                key={n}
                className="grid gap-2 border-t border-line py-5 desk:grid-cols-2 desk:gap-10"
              >
                <p className="text-[19px] font-semibold tracking-tight">
                  {t(`solves.q${n}`)}
                </p>
                <p className="text-small text-muted">{t(`solves.a${n}`)}</p>
              </li>
            ))}
          </ul>
        </section>

        <section
          id="panel"
          aria-labelledby="panel-title"
          className="flex flex-col gap-6"
        >
          <div className="flex flex-col gap-3">
            <Heading id="panel-title">{t("panel.title")}</Heading>
            <p className="text-muted">{t("panel.lead")}</p>
          </div>
          <div className="grid gap-6 desk:grid-cols-3">
            {(["draft", "preview", "live"] as const).map((name) => (
              <figure key={name} className="flex flex-col gap-2">
                <figcaption className="font-semibold">
                  {t(`panel.${name}`)}
                </figcaption>
                <SiteMock stage={name} label={t("demo.site.alt")} />
                <p className="text-small text-muted">
                  {t(`panel.${name}Text`)}
                </p>
              </figure>
            ))}
          </div>
          <p className="text-muted">{t("panel.more")}</p>
        </section>

        <section className="flex max-w-[560px] flex-col gap-3">
          <div className="flex flex-col gap-3">
            <h2 className="text-[27px] font-semibold tracking-tight">
              {t("free.title")}
            </h2>
            <ul className="text-small">
              <li className="border-t border-line py-3">
                <b>{t("free.sitesValue")}</b> {t("free.sitesText")}
              </li>
              <li className="border-t border-line py-3">
                <b>{t("free.storageValue")}</b> {t("free.storageText")}
              </li>
              <li className="border-t border-line py-3">
                {t("free.trafficLabel")} <b>{t("free.trafficValue")}</b>{" "}
                {t("free.trafficText")}
              </li>
            </ul>
            <p className="text-caption text-muted">{t("free.note")}</p>
          </div>
        </section>

        <section
          id="faq"
          aria-labelledby="faq-title"
          className="flex flex-col gap-6"
        >
          <Heading id="faq-title">{t("faq.title")}</Heading>
          <div className="border-b border-line">
            {questions.map((n) => (
              <details key={n} className="group border-t border-line py-4">
                <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
                  {t(`faq.q${n}`)}
                </summary>
                <p className="max-w-[640px] pt-2 text-small text-muted">
                  {t(`faq.a${n}`)}
                </p>
              </details>
            ))}
          </div>
        </section>

        <section className="flex flex-col items-start gap-5 rounded-panel bg-[#0f5138] p-8 text-white desk:p-14">
          <h2 className="max-w-[420px] text-[38px] font-semibold leading-[1.05] tracking-[-0.03em] desk:text-[52px]">
            {t("cta")}
          </h2>
          <Button
            asChild
            className="border-white bg-white text-[#0f5138] hover:bg-white hover:text-[#0f5138]"
          >
            <Link href={register}>{t("start")}</Link>
          </Button>
        </section>

        <footer
          aria-label={t("footer.label")}
          className="flex flex-wrap items-center justify-between gap-4 text-small"
        >
          <Logo />
          <span className="flex gap-6">
            <Link href={register} className="underline underline-offset-4">
              {t("footer.terms")}
            </Link>
            <Link href={account} className="underline underline-offset-4">
              {t("signIn")}
            </Link>
          </span>
        </footer>
      </main>
    </div>
  );
}
