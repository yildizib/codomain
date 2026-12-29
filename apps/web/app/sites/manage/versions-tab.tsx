"use client";

import type { SiteVersionList } from "@codomain/contracts/sites";
import { Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "../../../src/components/ui/button";
import { Checkbox } from "../../../src/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../../src/components/ui/dialog";
import { IconButton } from "../../../src/components/ui/icon-button";
import { List, ListRow } from "../../../src/components/ui/list";
import { Notice } from "../../../src/components/ui/notice";
import { StatusMark } from "../../../src/components/ui/status-mark";
import { useToast } from "../../../src/components/ui/toast";
import { useVersionApi } from "./use-site-api";

type Confirmation =
  | { action: "trash"; id: string; number: number }
  | { action: "purge"; ids: string[] };

/** Saved versions, the version trash, previews and the version actions. */
export function VersionsTab({
  siteId,
  versions,
  state,
  liveNumber,
  previewNumber,
  canPublish,
  onPublish,
  onReload,
  onRetry,
}: {
  siteId: string;
  versions: SiteVersionList | undefined;
  state: "loading" | "ready" | "failed";
  liveNumber: number | null;
  previewNumber: number | null;
  canPublish: boolean;
  onPublish: (id: string) => void;
  onReload: () => void;
  onRetry: () => void;
}) {
  const t = useTranslations("site-detail");
  const format = useFormatter();
  const toast = useToast();
  const api = useVersionApi(siteId);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [link, setLink] = useState<{ id: string; url: string }>();
  const [message, setMessage] = useState<string>();

  if (state === "loading") return <p role="status">{t("versions.loading")}</p>;
  if (state === "failed" || !versions)
    return (
      <Notice
        tone="danger"
        action={
          <Button variant="quiet" onClick={onRetry}>
            {t("page.retry")}
          </Button>
        }
      >
        {t("versions.failed")}
      </Notice>
    );

  const kept = versions.filter(({ trashExpiresAt }) => !trashExpiresAt);
  const trashed = versions.filter(({ trashExpiresAt }) => trashExpiresAt);
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium" });
  const status = (value: string) =>
    t(`versions.statuses.${value as "trashed"}`);

  async function change(
    body:
      | { action: "restore"; versionId: string }
      | { action: "preview"; versionId: string }
      | { action: "trash"; versionId: string; confirmed: true }
      | { action: "purge"; versionIds: string[]; confirmed: true },
  ) {
    setBusy(true);
    setMessage(undefined);
    try {
      const result = await api.lifecycle(body);
      if (result.status === "preview-ready") {
        setLink({
          id: body.action === "preview" ? body.versionId : "",
          url: result.previewUrl,
        });
        toast.show(status("preview-ready"));
        return;
      }
      toast.show(status(result.status));
      setConfirmation(undefined);
      setSelected([]);
      onReload();
    } catch {
      setMessage(t("page.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {message && (
        <p role="alert" className="font-semibold text-danger">
          {message}
        </p>
      )}
      {link && (
        <Notice>
          {t("track.preview.linkReady")}:{" "}
          <a href={link.url} rel="noreferrer" className="break-all underline">
            {link.url}
          </a>
        </Notice>
      )}
      {!kept.length ? (
        <p className="text-muted">{t("versions.empty")}</p>
      ) : (
        <List>
          {kept.map((version) => {
            const isLive = version.live || version.number === liveNumber;
            const goesBack = liveNumber !== null && version.number < liveNumber;
            return (
              <ListRow key={version.id} className="items-start">
                <span className="w-10 flex-none text-[19px] font-semibold desk:w-[52px]">
                  V{version.number}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-2 desk:flex-row desk:items-center desk:gap-4">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-medium break-words">
                      {version.description || t("versions.noDescription")}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-muted">
                      <time dateTime={version.createdAt}>
                        {day(version.createdAt)}
                      </time>
                      {version.number === previewNumber && !isLive && (
                        <StatusMark kind="preview" className="text-ink">
                          {t("versions.previewMark")}
                        </StatusMark>
                      )}
                      {isLive && (
                        <StatusMark kind="live" className="text-ink">
                          {t("versions.liveMark")}
                        </StatusMark>
                      )}
                    </span>
                  </div>
                  {!isLive && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        disabled={busy || !canPublish}
                        onClick={() => onPublish(version.id)}
                      >
                        {goesBack
                          ? t("versions.goBack")
                          : t("versions.publish")}
                      </Button>
                      <Button
                        variant="quiet"
                        disabled={busy}
                        onClick={() =>
                          void change({
                            action: "preview",
                            versionId: version.id,
                          })
                        }
                      >
                        {t("versions.previewLink")}
                      </Button>
                      <IconButton
                        label={t("versions.delete", { number: version.number })}
                        disabled={busy}
                        onClick={() =>
                          setConfirmation({
                            action: "trash",
                            id: version.id,
                            number: version.number,
                          })
                        }
                      >
                        <Trash2 size={18} aria-hidden="true" />
                      </IconButton>
                    </div>
                  )}
                </div>
              </ListRow>
            );
          })}
        </List>
      )}
      {!!trashed.length && (
        <section className="flex flex-col gap-3">
          <h3>{t("versions.trashed")}</h3>
          <p className="text-small text-muted">{t("versions.trashedHint")}</p>
          <List>
            {trashed.map((version) => (
              <ListRow key={version.id} className="flex-wrap">
                <Checkbox
                  aria-label={t("versions.select", { number: version.number })}
                  label={<span aria-hidden="true">V{version.number}</span>}
                  checked={selected.includes(version.id)}
                  onChange={(event) =>
                    setSelected(
                      event.currentTarget.checked
                        ? [...selected, version.id]
                        : selected.filter((id) => id !== version.id),
                    )
                  }
                />
                <span className="min-w-[10rem] flex-1 text-small text-muted">
                  {version.trashExpiresAt &&
                    t("versions.expires", {
                      date: day(version.trashExpiresAt),
                    })}
                </span>
                <Button
                  variant="quiet"
                  disabled={busy}
                  aria-label={t("versions.restore", { number: version.number })}
                  onClick={() =>
                    void change({ action: "restore", versionId: version.id })
                  }
                >
                  {t("versions.restore", { number: version.number })}
                </Button>
              </ListRow>
            ))}
          </List>
          {!!selected.length && (
            <div>
              <Button
                variant="danger"
                onClick={() =>
                  setConfirmation({ action: "purge", ids: selected })
                }
              >
                {t("versions.purge")}
              </Button>
            </div>
          )}
        </section>
      )}
      <Dialog
        open={!!confirmation}
        onOpenChange={(open) => !open && !busy && setConfirmation(undefined)}
      >
        {confirmation && (
          <DialogContent
            title={
              confirmation.action === "trash"
                ? t("versions.trashTitle", { number: confirmation.number })
                : t("versions.purgeTitle")
            }
            description={
              confirmation.action === "trash"
                ? t("versions.trashBody")
                : t("versions.purgeBody")
            }
            closeLabel={t("versions.close")}
          >
            <DialogFooter>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() =>
                  void change(
                    confirmation.action === "trash"
                      ? {
                          action: "trash",
                          versionId: confirmation.id,
                          confirmed: true,
                        }
                      : {
                          action: "purge",
                          versionIds: confirmation.ids,
                          confirmed: true,
                        },
                  )
                }
              >
                {confirmation.action === "trash"
                  ? t("versions.trashConfirm")
                  : t("versions.purgeConfirm")}
              </Button>
              <Button
                disabled={busy}
                onClick={() => setConfirmation(undefined)}
              >
                {t("versions.cancel")}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
