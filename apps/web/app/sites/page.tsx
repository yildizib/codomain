"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "../../src/components/ui/button";
import { EmptyState } from "../../src/components/ui/empty-state";
import { List } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";
import { PageHeader } from "../../src/components/ui/page-header";
import { PageQueryProvider } from "../query-provider";
import { NewSiteDialog } from "./new-site-dialog";
import { SiteRow } from "./site-row";
import { useSiteCatalog } from "./site-data";
import { TrashList } from "./trash-list";

export default function SitesPage() {
  return (
    <PageQueryProvider>
      <Sites />
    </PageQueryProvider>
  );
}

function Sites() {
  const t = useTranslations("sites");
  const catalog = useSiteCatalog();
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string>();
  const sites = (catalog.data ?? []).filter(
    ({ state }) => state === "online" || state === "offline",
  );
  const removed = (catalog.data ?? []).filter(
    ({ state }) => state === "trash" || state === "purging",
  );

  return (
    <>
      <PageHeader
        title={t("title")}
        {...(catalog.data
          ? { description: t("count", { count: sites.length }) }
          : {})}
        action={
          <Button variant="primary" onClick={() => setCreating(true)}>
            {t("newSite")}
          </Button>
        }
      />
      {message && <Notice>{message}</Notice>}
      {catalog.isPending && <p role="status">{t("loading")}</p>}
      {catalog.isError && (
        <Notice
          tone="danger"
          action={
            <Button onClick={() => void catalog.refetch()}>{t("retry")}</Button>
          }
        >
          {t("loadError")}
        </Notice>
      )}
      {catalog.data && sites.length === 0 && (
        <EmptyState
          title={t("emptyTitle")}
          action={
            <Button variant="primary" onClick={() => setCreating(true)}>
              {t("newSite")}
            </Button>
          }
        >
          {t("emptyText")}
        </EmptyState>
      )}
      {sites.length > 0 && (
        <List aria-label={t("listLabel")}>
          {sites.map((site) => (
            <SiteRow key={site.id} site={site} showTraffic />
          ))}
        </List>
      )}
      {removed.length > 0 && (
        <TrashList sites={removed} onMessage={setMessage} />
      )}
      <NewSiteDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(hostname) => setMessage(t("create.created", { hostname }))}
      />
    </>
  );
}
