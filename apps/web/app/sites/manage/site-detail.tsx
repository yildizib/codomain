"use client";

import type {
  SiteCatalogEntry,
  SiteDraftLease,
  SiteVersionList,
} from "@codomain/contracts/sites";
import { Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "../../../src/components/ui/page-header";
import { StatusMark } from "../../../src/components/ui/status-mark";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../../src/components/ui/tabs";
import { useToast } from "../../../src/components/ui/toast";
import { LeaseBanner } from "./lease-banner";
import { PublishDialog, ResetDialog, UnpublishDialog } from "./publish-dialogs";
import { RedirectsTab } from "./redirects-tab";
import { SeoTab } from "./seo-tab";
import { SettingsTab } from "./settings-tab";
import { SiteTrack, type DraftState } from "./site-track";
import { TrashedSite } from "./trashed-site";
import { useDraftRouting } from "./use-draft-routing";
import { RetryContext, type Retries, useVersionApi } from "./use-site-api";
import { useSiteLifecycle } from "./use-site-lifecycle";
import { VersionsTab } from "./versions-tab";

type Dialogs =
  | { kind: "publish"; versionId: string }
  | { kind: "unpublish" }
  | { kind: "reset" };

/** One site: its draft, preview and live track, assistant prompts and tabs. */
export function SiteDetail({
  site,
  onChanged,
}: {
  site: SiteCatalogEntry;
  onChanged: () => void;
}) {
  const t = useTranslations("site-detail");
  const toast = useToast();
  const [retries] = useState<Retries>(() => new Map());
  const api = useVersionApi(site.id);
  const lifecycle = useSiteLifecycle(onChanged);
  const routing = useDraftRouting(site.id);
  const editable = site.state === "online" || site.state === "offline";
  const [versions, setVersions] = useState<SiteVersionList>();
  const [versionState, setVersionState] = useState<
    "loading" | "ready" | "failed"
  >("loading");
  const [draft, setDraft] = useState<DraftState>({ status: "loading" });
  const [lease, setLease] = useState<SiteDraftLease>(null);
  const [dialog, setDialog] = useState<Dialogs>();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!editable) return;
    let ignore = false;
    void (async () => {
      try {
        const list = await api.list();
        if (ignore) return;
        setVersions(list);
        setVersionState("ready");
      } catch {
        if (!ignore) setVersionState("failed");
      }
      try {
        const read = await api.draft();
        if (ignore) return;
        setDraft({ status: "ready", revision: read.revision });
        setLease(read.lease);
      } catch {
        if (!ignore) setDraft({ status: "failed" });
      }
    })();
    return () => {
      ignore = true;
    };
    // The api object is rebuilt on every render; the site and revision decide.
  }, [site.id, editable, revision]);

  const done = () => {
    setDialog(undefined);
    reload();
    onChanged();
  };
  const publishing =
    dialog?.kind === "publish"
      ? versions?.find(({ id }) => id === dialog.versionId)
      : undefined;

  const liveMark =
    site.state === "online" ? (
      <StatusMark kind={site.liveVersion ? "live" : "active"}>
        {site.liveVersion
          ? t("states.liveVersion", { number: site.liveVersion })
          : t("states.online")}
      </StatusMark>
    ) : (
      <StatusMark kind="off">{t(`states.${site.state}`)}</StatusMark>
    );

  async function copyPrompt(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.show(t("track.say.copied"));
    } catch {
      toast.show(text);
    }
  }
  const prompts = [
    t("track.say.logo"),
    t("track.say.preview"),
    site.previewVersion
      ? t("track.say.publish", { number: site.previewVersion })
      : t("track.say.nothing"),
  ];

  return (
    <RetryContext value={retries}>
      <div className="flex flex-col gap-2">
        <Link
          href="/sites"
          className="self-start font-semibold text-primary underline underline-offset-4"
        >
          {t("page.back")}
        </Link>
        <PageHeader title={site.name} action={liveMark} />
      </div>
      {!editable ? (
        <TrashedSite site={site} lifecycle={lifecycle} />
      ) : (
        <>
          {lease && (
            <LeaseBanner siteId={site.id} lease={lease} onChanged={reload} />
          )}
          <SiteTrack
            site={site}
            versions={versions}
            draft={draft}
            onPublish={(versionId) => setDialog({ kind: "publish", versionId })}
            onUnpublish={() => setDialog({ kind: "unpublish" })}
            onReset={() => setDialog({ kind: "reset" })}
          />
          <section className="flex flex-col gap-3.5">
            <h2>{t("track.say.title")}</h2>
            <ul className="grid grid-cols-1 items-stretch gap-3 desk:grid-cols-3">
              {prompts.map((prompt) => (
                <li key={prompt} className="flex">
                  <button
                    type="button"
                    onClick={() => void copyPrompt(prompt)}
                    className="flex min-h-16 w-full flex-1 cursor-pointer items-start justify-between gap-3 rounded-tile border border-line bg-surface px-4 py-3.5 text-left hover:border-line-strong"
                  >
                    <span>{prompt}</span>
                    <Copy
                      size={18}
                      aria-hidden="true"
                      className="mt-0.5 flex-none text-muted"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <Tabs defaultValue="versions">
            <TabsList label={t("tabs.label")}>
              <TabsTrigger value="versions">{t("tabs.versions")}</TabsTrigger>
              <TabsTrigger value="seo">{t("tabs.seo")}</TabsTrigger>
              <TabsTrigger value="redirects">{t("tabs.redirects")}</TabsTrigger>
              <TabsTrigger value="settings">{t("tabs.settings")}</TabsTrigger>
            </TabsList>
            <TabsContent value="versions">
              <VersionsTab
                siteId={site.id}
                versions={versions}
                state={versionState}
                liveNumber={site.liveVersion}
                previewNumber={site.previewVersion}
                canPublish={site.state !== "purging"}
                onPublish={(versionId) =>
                  setDialog({ kind: "publish", versionId })
                }
                onReload={() => {
                  reload();
                  onChanged();
                }}
                onRetry={reload}
              />
            </TabsContent>
            <TabsContent value="seo">
              {versions && <SeoTab siteId={site.id} versions={versions} />}
            </TabsContent>
            <TabsContent value="redirects">
              <RedirectsTab state={routing} />
            </TabsContent>
            <TabsContent value="settings">
              <SettingsTab
                site={site}
                lifecycle={lifecycle}
                routing={routing}
              />
            </TabsContent>
          </Tabs>
        </>
      )}
      {dialog?.kind === "publish" && publishing && (
        <PublishDialog
          siteId={site.id}
          version={publishing}
          liveNumber={site.liveVersion}
          onClose={() => setDialog(undefined)}
          onDone={done}
        />
      )}
      {dialog?.kind === "unpublish" && (
        <UnpublishDialog
          siteId={site.id}
          onClose={() => setDialog(undefined)}
          onDone={done}
        />
      )}
      {dialog?.kind === "reset" && (
        <ResetDialog
          siteId={site.id}
          versions={(versions ?? []).filter(
            ({ trashExpiresAt }) => !trashExpiresAt,
          )}
          onClose={() => setDialog(undefined)}
          onDone={done}
        />
      )}
    </RetryContext>
  );
}
