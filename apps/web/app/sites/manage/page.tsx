"use client";

import type { SiteCatalogEntry } from "@codomain/contracts/sites";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { createPanelApi } from "../../../src/api-client";
import { Button } from "../../../src/components/ui/button";
import { EmptyState } from "../../../src/components/ui/empty-state";
import { List, ListRow } from "../../../src/components/ui/list";
import { Notice } from "../../../src/components/ui/notice";
import { PageHeader } from "../../../src/components/ui/page-header";
import { SiteTile } from "../../../src/components/ui/site-tile";
import { StatusMark } from "../../../src/components/ui/status-mark";
import { SiteDetail } from "./site-detail";

const api = createPanelApi();

function useCatalog() {
  const [catalog, setCatalog] = useState<SiteCatalogEntry[]>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api
      .GET("/api/v1/sites/lifecycle", { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (!data) {
          setFailed(true);
          return;
        }
        setCatalog(data);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [revision]);
  return {
    catalog,
    failed,
    refresh: () => setRevision((value) => value + 1),
  };
}

function ManageSites() {
  const t = useTranslations("site-detail");
  const params = useSearchParams();
  const requested = params.get("site");
  const { catalog, failed, refresh } = useCatalog();

  if (failed)
    return (
      <>
        <PageHeader title={t("page.manageTitle")} />
        <Notice
          tone="danger"
          action={
            <Button variant="quiet" onClick={refresh}>
              {t("page.retry")}
            </Button>
          }
        >
          {t("page.failed")}
        </Notice>
      </>
    );
  if (!catalog)
    return (
      <>
        <PageHeader title={t("page.manageTitle")} />
        <p role="status">{t("page.loadingList")}</p>
      </>
    );

  const site =
    catalog.find(({ id }) => id === requested) ??
    (requested === null && catalog.length === 1 ? catalog[0] : undefined);
  if (site) return <SiteDetail site={site} onChanged={refresh} />;

  if (requested !== null)
    return (
      <>
        <PageHeader title={t("page.manageTitle")} />
        <EmptyState
          title={t("page.notFound")}
          action={
            <Button asChild>
              <Link href="/sites">{t("page.back")}</Link>
            </Button>
          }
        />
      </>
    );

  return (
    <>
      <PageHeader
        title={t("page.manageTitle")}
        description={t("page.manageDescription")}
        action={
          <Button asChild>
            <Link href="/sites">{t("page.create")}</Link>
          </Button>
        }
      />
      {catalog.length === 0 ? (
        <EmptyState title={t("page.empty")} />
      ) : (
        <List>
          {catalog.map((entry) => (
            <ListRow key={entry.id} asChild>
              <Link
                href={`/sites/manage?site=${entry.id}`}
                aria-label={t("page.open", { name: entry.name })}
              >
                <SiteTile name={entry.name} size="md" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{entry.name}</span>
                  <span className="text-small break-all text-muted">
                    {entry.hostname}
                  </span>
                </span>
                <StatusMark kind={entry.state === "online" ? "live" : "off"}>
                  {t(`states.${entry.state}`)}
                </StatusMark>
              </Link>
            </ListRow>
          ))}
        </List>
      )}
    </>
  );
}

export default function ManageSitesPage() {
  return (
    <Suspense fallback={null}>
      <ManageSites />
    </Suspense>
  );
}
