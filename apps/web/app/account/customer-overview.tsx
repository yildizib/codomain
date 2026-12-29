"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createPanelApi } from "../../src/api-client";
import { Button } from "../../src/components/ui/button";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";
import { PageHeader } from "../../src/components/ui/page-header";
import { recentUsageWindow } from "../../src/recent-usage";
import { NewSiteDialog } from "../sites/new-site-dialog";
import { SiteRow, siteHref } from "../sites/site-row";
import { formatBytes } from "../../src/format-bytes";
import { PageQueryProvider } from "../query-provider";
import { useSiteCatalog } from "../sites/site-data";

const api = createPanelApi();

function useActivity() {
  return useQuery({
    queryKey: ["account", "activity"],
    queryFn: async ({ signal }) => {
      const { data } = await api.GET("/api/v1/account/activity", { signal });
      if (!data) throw new Error("Activity could not be loaded.");
      return data;
    },
  });
}

function useJobs() {
  return useQuery({
    queryKey: ["account", "mcp-operations"],
    queryFn: async ({ signal }) => {
      const { data } = await api.GET("/api/v1/account/mcp-operations", {
        signal,
      });
      if (!data) throw new Error("Jobs could not be loaded.");
      return data;
    },
  });
}

function useUsage() {
  return useQuery({
    queryKey: ["account", "usage", "recent"],
    queryFn: async ({ signal }) => {
      const { from, until } = recentUsageWindow();
      const { data } = await api.GET("/api/v1/account/usage", {
        params: {
          query: {
            period: "day",
            from: `${from}T00:00:00Z`,
            until: `${until}T00:00:00Z`,
          },
        },
        signal,
      });
      if (!data) throw new Error("Usage could not be loaded.");
      return data;
    },
  });
}

/** Message keys for the activity actions the panel can describe. */
const activityKeys = {
  "site.created": "site-created",
  "site.trashed": "site-trashed",
  "site.restored": "site-restored",
  "site.published": "site-published",
  "site.unpublished": "site-unpublished",
  "upload.committed": "upload-committed",
  "site.indexing-enabled": "site-indexing-enabled",
  "site.indexing-disabled": "site-indexing-disabled",
  "draft.lease-force-released": "draft-lease-force-released",
  "upload.infected": "upload-infected",
} as const;
const isActivityAction = (
  action: string,
): action is keyof typeof activityKeys => Object.hasOwn(activityKeys, action);

export function CustomerOverview(props: {
  language: "en" | "tr";
  refresh: number;
}) {
  return (
    <PageQueryProvider>
      <Overview refresh={props.refresh} />
    </PageQueryProvider>
  );
}

function Overview({ refresh }: { refresh: number }) {
  const t = useTranslations("overview");
  const ts = useTranslations("sites");
  const language = useLocale();
  const queryClient = useQueryClient();
  const catalog = useSiteCatalog();
  const activity = useActivity();
  const jobs = useJobs();
  const usage = useUsage();
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string>();
  const first = useRef(refresh);

  useEffect(() => {
    if (first.current === refresh) return;
    first.current = refresh;
    void queryClient.invalidateQueries();
  }, [refresh, queryClient]);

  const sites = (catalog.data ?? []).filter(
    ({ state }) => state === "online" || state === "offline",
  );
  const names = new Map((catalog.data ?? []).map(({ id, name }) => [id, name]));
  const recent = [...(activity.data ?? [])]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, 4);

  function when(iso: string) {
    const date = new Date(iso);
    const now = new Date();
    const minutes = Math.round((now.getTime() - date.getTime()) / 60_000);
    if (minutes >= 0 && minutes < 60)
      return new Intl.RelativeTimeFormat(language, { style: "short" }).format(
        -Math.max(minutes, 1),
        "minute",
      );
    const time = new Intl.DateTimeFormat(language, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
    const startOfDay = (value: Date) =>
      new Date(value.getFullYear(), value.getMonth(), value.getDate());
    const days = Math.round(
      (startOfDay(now).getTime() - startOfDay(date).getTime()) / 86_400_000,
    );
    if (days === 0) return t("when.today", { time });
    if (days === 1) return t("when.yesterday", { time });
    return new Intl.DateTimeFormat(language, {
      day: "numeric",
      month: "long",
    }).format(date);
  }

  return (
    <>
      <PageHeader title={t("greeting")} />
      {message && <Notice>{message}</Notice>}
      {catalog.isPending ? (
        <p role="status">{t("loading")}</p>
      ) : catalog.isError ? (
        <Notice
          tone="danger"
          action={
            <Button onClick={() => void catalog.refetch()}>{t("retry")}</Button>
          }
        >
          {t("unavailable.sites")}
        </Notice>
      ) : (
        <Hero sites={sites} onNewSite={() => setCreating(true)} />
      )}
      <div className="grid grid-cols-1 items-start gap-6 desk:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="flex min-w-0 flex-col gap-3.5">
          <div className="flex items-center justify-between gap-4">
            <h2>{t("sites")}</h2>
            <Button variant="link" onClick={() => setCreating(true)}>
              {t("newSite")}
            </Button>
          </div>
          {catalog.data && sites.length === 0 && (
            <p className="text-muted">{t("sitesEmpty")}</p>
          )}
          {sites.length > 0 && (
            <List aria-label={t("sites")}>
              {sites.map((site) => (
                <SiteRow key={site.id} site={site} />
              ))}
            </List>
          )}
        </section>
        <section className="flex min-w-0 flex-col gap-3.5">
          <div className="flex items-center justify-between gap-4">
            <h2>{t("recent")}</h2>
            <Button asChild variant="link">
              <Link href="/account/notifications">{t("all")}</Link>
            </Button>
          </div>
          {activity.isError && (
            <Notice tone="danger">{t("unavailable.activity")}</Notice>
          )}
          {activity.data && recent.length === 0 && (
            <p className="text-muted">{t("activityEmpty")}</p>
          )}
          {recent.length > 0 && (
            <List aria-label={t("recent")}>
              {recent.map(({ id, action, occurredAt, siteId }) => (
                <ListRow
                  key={id}
                  className="flex-col items-start gap-0.5 desk:gap-0.5"
                >
                  <p>
                    {t(
                      `action.${isActivityAction(action) ? activityKeys[action] : "other"}`,
                      {
                        site: names.get(siteId) ?? t("unknownSite"),
                      },
                    )}
                  </p>
                  <p className="text-small text-muted">
                    <time dateTime={occurredAt}>{when(occurredAt)}</time>
                  </p>
                </ListRow>
              ))}
            </List>
          )}
        </section>
      </div>
      <section className="flex flex-col gap-3.5">
        <h2>{t("glance.title")}</h2>
        <List>
          <ListRow className="flex-wrap justify-between">
            <div className="min-w-0">
              <p className="font-semibold">{t("glance.jobs")}</p>
              {jobs.isError && (
                <p role="status" className="text-small text-muted">
                  {t("unavailable.jobs")}
                </p>
              )}
              {jobs.data && (
                <p className="text-small text-muted">
                  {t("glance.jobsValue", {
                    active: jobs.data.filter(
                      ({ status }) =>
                        status === "pending" || status === "running",
                    ).length,
                    failed: jobs.data.filter(
                      ({ status }) => status === "failed",
                    ).length,
                  })}
                </p>
              )}
            </div>
            <Button asChild variant="link">
              <Link href="/account/assistants">{t("glance.jobsLink")}</Link>
            </Button>
          </ListRow>
          <ListRow className="flex-wrap justify-between">
            <div className="min-w-0">
              <p className="font-semibold">{t("glance.usage")}</p>
              {usage.isError && (
                <p role="status" className="text-small text-muted">
                  {t("unavailable.usage")}
                </p>
              )}
              {usage.data && (
                <p className="text-small text-muted">
                  {t("glance.usageValue", {
                    bytes: formatBytes(
                      usage.data.totals.confirmedBytes,
                      language,
                    ),
                    notices: usage.data.trafficNotices.length,
                  })}
                </p>
              )}
            </div>
            <Button asChild variant="link">
              <Link href="/account/usage">{t("glance.usageLink")}</Link>
            </Button>
          </ListRow>
        </List>
      </section>
      <NewSiteDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(hostname) => setMessage(ts("create.created", { hostname }))}
      />
    </>
  );
}

function Hero({
  sites,
  onNewSite,
}: {
  sites: NonNullable<ReturnType<typeof useSiteCatalog>["data"]>;
  onNewSite: () => void;
}) {
  const t = useTranslations("overview");
  const ready = sites.find(
    ({ previewVersion, liveVersion }) =>
      previewVersion !== null && previewVersion !== liveVersion,
  );
  const empty = sites.find(
    ({ previewVersion, liveVersion }) =>
      previewVersion === null && liveVersion === null,
  );
  const content = ready
    ? {
        title: t("hero.readyTitle", {
          site: ready.name,
          version: ready.previewVersion ?? 0,
        }),
        text: t("hero.readyText"),
        action: t("hero.readyAction", { version: ready.previewVersion ?? 0 }),
        href: siteHref(ready.id),
      }
    : empty
      ? {
          title: t("hero.waitingTitle", { site: empty.name }),
          text: t("hero.waitingText"),
          action: t("hero.waitingAction"),
          href: siteHref(empty.id),
        }
      : sites.length === 0
        ? {
            title: t("hero.firstTitle"),
            text: t("hero.firstText"),
            action: t("newSite"),
          }
        : {
            title: t("hero.doneTitle"),
            text: t("hero.doneText"),
            action: t("hero.doneAction"),
            href: "/sites",
          };
  return (
    <section
      aria-labelledby="overview-next"
      className="flex flex-col gap-5 rounded-panel bg-soft p-[22px] desk:p-9"
    >
      <div className="flex flex-col gap-2">
        <p className="text-small font-semibold text-primary">{t("nextStep")}</p>
        <h2 id="overview-next" className="text-[23px] desk:text-[27px]">
          {content.title}
        </h2>
        <p>{content.text}</p>
      </div>
      <div>
        {content.href ? (
          <Button asChild variant="primary">
            <Link href={content.href}>{content.action}</Link>
          </Button>
        ) : (
          <Button variant="primary" onClick={onNewSite}>
            {content.action}
          </Button>
        )}
      </div>
    </section>
  );
}
