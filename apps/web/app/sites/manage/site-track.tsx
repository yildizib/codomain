"use client";

import type {
  SiteCatalogEntry,
  SiteVersionList,
} from "@codomain/contracts/sites";
import { Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { Button } from "../../../src/components/ui/button";
import { Card } from "../../../src/components/ui/card";
import { SiteTile } from "../../../src/components/ui/site-tile";
import { StatusMark } from "../../../src/components/ui/status-mark";
import { useToast } from "../../../src/components/ui/toast";
import { useVersionApi } from "./use-site-api";

export type DraftState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; revision: number };

/** A labelled stand-in for the page picture: the site's tile and a caption. */
function Placeholder({ name, caption }: { name: string; caption: string }) {
  return (
    <div className="grid aspect-[16/10] w-full place-items-center rounded-tile border border-line bg-soft">
      <div className="flex flex-col items-center gap-2">
        <SiteTile name={name} size="md" />
        <span className="text-small font-semibold">{caption}</span>
      </div>
    </div>
  );
}

function Column({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3.5 p-[18px] desk:p-6">
      <div className="flex items-center justify-between gap-3">{mark}</div>
      {children}
    </section>
  );
}

/** The draft, preview and live track of one site. */
export function SiteTrack({
  site,
  versions,
  draft,
  onPublish,
  onUnpublish,
  onReset,
}: {
  site: SiteCatalogEntry;
  versions: SiteVersionList | undefined;
  draft: DraftState;
  onPublish: (id: string) => void;
  onUnpublish: () => void;
  onReset: () => void;
}) {
  const t = useTranslations("site-detail");
  const toast = useToast();
  const api = useVersionApi(site.id);
  const [link, setLink] = useState<string>();
  const [failed, setFailed] = useState(false);
  const previewVersion = versions?.find(
    ({ number, trashExpiresAt }) =>
      number === site.previewVersion && !trashExpiresAt,
  );
  const live = site.liveVersion;
  const hasLive = site.state === "online" && live !== null;

  async function copyLink() {
    if (!previewVersion) return;
    setFailed(false);
    try {
      const result = await api.lifecycle({
        action: "preview",
        versionId: previewVersion.id,
      });
      if (result.status !== "preview-ready") {
        setFailed(true);
        return;
      }
      setLink(result.previewUrl);
      try {
        await navigator.clipboard.writeText(result.previewUrl);
        toast.show(t("track.preview.copied"));
      } catch {
        // The link stays visible below, so it can be copied by hand.
      }
    } catch {
      setFailed(true);
    }
  }

  return (
    <Card className="grid grid-cols-1 divide-y divide-line desk:grid-cols-3 desk:divide-x desk:divide-y-0">
      <Column mark={<StatusMark kind="draft">{t("states.draft")}</StatusMark>}>
        <Placeholder name={site.name} caption={t("states.draft")} />
        <p className="text-small">
          {draft.status === "failed"
            ? t("track.draft.unknown")
            : draft.status === "ready" && draft.revision > 0
              ? t("track.draft.dirty")
              : draft.status === "ready"
                ? t("track.draft.clean")
                : "\u00a0"}
        </p>
        <div className="mt-auto flex flex-col gap-1.5">
          <Button fullWidth onClick={onReset}>
            {t("track.draft.reset")}
          </Button>
        </div>
      </Column>
      <Column
        mark={<StatusMark kind="preview">{t("states.preview")}</StatusMark>}
      >
        {site.previewVersion === null ? (
          <>
            <div className="grid aspect-[16/10] w-full place-items-center rounded-tile border-[1.5px] border-dashed border-line-strong p-4 text-center text-small text-muted">
              {t("track.preview.none")}
            </div>
            <p className="text-small">&nbsp;</p>
          </>
        ) : (
          <>
            <Placeholder name={site.name} caption={`V${site.previewVersion}`} />
            <p className="text-small">
              {t("track.preview.fixed", { number: site.previewVersion })}
            </p>
            <div className="mt-auto flex flex-col gap-1.5">
              <Button
                variant="primary"
                fullWidth
                disabled={!previewVersion}
                onClick={() => previewVersion && onPublish(previewVersion.id)}
              >
                {t("track.preview.publish", { number: site.previewVersion })}
              </Button>
              <Button
                variant="quiet"
                fullWidth
                disabled={!previewVersion}
                onClick={() => void copyLink()}
              >
                <Copy size={18} aria-hidden="true" />
                {t("track.preview.copy")}
              </Button>
              {link && (
                <a
                  href={link}
                  rel="noreferrer"
                  className="text-small break-all underline"
                >
                  {link}
                </a>
              )}
              {failed && (
                <p
                  role="alert"
                  className="text-small font-semibold text-danger"
                >
                  {t("page.failed")}
                </p>
              )}
            </div>
          </>
        )}
      </Column>
      <Column
        mark={
          <StatusMark kind={hasLive ? "live" : "off"}>
            {t("states.live")}
          </StatusMark>
        }
      >
        {hasLive ? (
          <>
            <Placeholder name={site.name} caption={`V${live}`} />
            <p className="text-small break-all">{site.hostname}</p>
            <div className="mt-auto flex flex-col gap-1.5">
              <Button fullWidth asChild>
                <a
                  href={`https://${site.hostname}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("track.live.open")}
                </a>
              </Button>
              <Button variant="quiet" fullWidth onClick={onUnpublish}>
                {t("track.live.unpublish")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="grid aspect-[16/10] w-full place-items-center rounded-tile border-[1.5px] border-dashed border-line-strong p-4 text-center text-small text-muted">
              {t("track.live.none")}
            </div>
            <p className="text-small break-all">{site.hostname}</p>
          </>
        )}
      </Column>
    </Card>
  );
}
