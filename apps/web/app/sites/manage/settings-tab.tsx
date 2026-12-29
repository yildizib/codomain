"use client";

import type { SiteCatalogEntry } from "@codomain/contracts/sites";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "../../../src/components/ui/button";
import { Checkbox } from "../../../src/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../../src/components/ui/dialog";
import { Field } from "../../../src/components/ui/field";
import { Input } from "../../../src/components/ui/input";
import { Notice } from "../../../src/components/ui/notice";
import { useToast } from "../../../src/components/ui/toast";
import type { DraftRoutingState } from "./use-draft-routing";
import { api, useCredentials } from "./use-site-api";
import type { SiteLifecycleState } from "./use-site-lifecycle";

const indexingRoute = "/api/v1/sites/{siteId}/indexing";

/** Address, live indexing, single-page fallback and moving the site to trash. */
export function SettingsTab({
  site,
  lifecycle,
  routing,
}: {
  site: SiteCatalogEntry;
  lifecycle: SiteLifecycleState;
  routing: DraftRoutingState;
}) {
  const t = useTranslations("site-detail");
  const toast = useToast();
  const { credentials, settle } = useCredentials(site.id);
  const domain = site.hostname.slice(site.label.length + 1);
  const [label, setLabel] = useState(site.label);
  const [indexing, setIndexing] = useState<boolean>();
  const [indexingFailed, setIndexingFailed] = useState(false);
  const [spa, setSpa] = useState<boolean>();
  const [spaMessage, setSpaMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { routing: draft, load } = routing;

  const draftSpa = draft?.settings.spa;
  useEffect(() => {
    let ignore = false;
    void (async () => {
      try {
        const { data } = await api.GET(indexingRoute, {
          params: { path: { siteId: site.id } },
        });
        if (!data) throw new Error("Indexing settings unavailable.");
        if (!ignore) setIndexing(data.enabled);
      } catch {
        if (!ignore) setIndexingFailed(true);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [site.id]);
  useEffect(() => {
    if (!draft) void load();
    // Load once when the tab opens.
  }, []);
  useEffect(() => {
    if (draftSpa !== undefined) setSpa(draftSpa);
  }, [draftSpa]);
  useEffect(() => setLabel(site.label), [site.label]);

  async function changeIndexing(enabled: boolean) {
    setBusy(true);
    setIndexingFailed(false);
    try {
      const body = { enabled };
      const { data, response } = await api.POST(indexingRoute, {
        ...(await credentials(indexingRoute, body)),
        body,
      });
      settle(indexingRoute, response);
      if (!data) throw new Error("Could not change indexing.");
      setIndexing(data.enabled);
    } catch {
      setIndexingFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function saveSpa() {
    if (!draft || spa === undefined) return;
    setBusy(true);
    setSpaMessage(undefined);
    try {
      const status = await routing.save({
        ...draft,
        settings: { ...draft.settings, spa },
      });
      if (status === "saved" || status === "unchanged")
        toast.show(t("settings.spaSaved"));
      else if (status === "invalid-redirects")
        setSpaMessage(t("redirects.invalid"));
      else setSpaMessage(t(`versions.statuses.${status}`));
    } catch {
      setSpaMessage(t("redirects.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  const { result } = lifecycle;
  const resultText =
    result &&
    (result.status === "capacity"
      ? t("settings.results.capacity", {
          inUse: result.inUse,
          limit: result.limit,
        })
      : t(`settings.results.${result.status}`));
  return (
    <div className="flex max-w-[620px] flex-col gap-8">
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void lifecycle.submit({
            action: "rename",
            siteId: site.id,
            label,
          });
        }}
      >
        <h3>{t("settings.addressTitle")}</h3>
        <p className="text-small text-muted">{t("settings.addressHint")}</p>
        <div className="flex flex-wrap items-end gap-3">
          <Field
            label={t("settings.addressLabel")}
            className="min-w-[230px] flex-1"
          >
            <div className="flex items-center rounded-control border border-line-strong bg-surface pl-3.5 focus-within:outline-2 focus-within:outline-primary">
              <Input
                name="label"
                value={label}
                maxLength={32}
                required
                className="min-h-[44px] border-0 px-0 outline-none"
                onChange={(event) => setLabel(event.currentTarget.value)}
              />
              <span className="flex-none pr-3 text-muted">.{domain}</span>
            </div>
          </Field>
          <Button
            type="submit"
            disabled={lifecycle.busy || label === site.label || !label}
          >
            {t("settings.change")}
          </Button>
        </div>
        {(lifecycle.failed || result) && (
          <p
            role={lifecycle.failed ? "alert" : "status"}
            className={lifecycle.failed ? "font-semibold text-danger" : ""}
          >
            {lifecycle.failed ? t("page.failed") : resultText}
          </p>
        )}
        {result?.status === "address-unavailable" && (
          <div className="flex flex-col gap-2">
            <p className="text-small font-semibold">
              {t("settings.suggestions")}
            </p>
            <ul className="flex flex-wrap gap-2">
              {result.suggestions.map((candidate) => (
                <li key={candidate}>
                  <Button
                    onClick={() => {
                      setLabel(candidate);
                      lifecycle.clearResult();
                    }}
                  >
                    {candidate}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>
      <div className="flex flex-col">
        {indexingFailed && (
          <Notice tone="danger">{t("settings.failed")}</Notice>
        )}
        <Checkbox
          label={
            <span className="font-semibold">{t("settings.indexing")}</span>
          }
          hint={t("settings.indexingHint")}
          checked={indexing ?? false}
          disabled={indexing === undefined || busy}
          onChange={(event) => void changeIndexing(event.currentTarget.checked)}
        />
        <Checkbox
          label={<span className="font-semibold">{t("settings.spa")}</span>}
          hint={t("settings.spaHint")}
          checked={spa ?? false}
          disabled={spa === undefined || busy}
          onChange={(event) => setSpa(event.currentTarget.checked)}
        />
        <div className="pt-2">
          <Button
            disabled={
              !draft || spa === undefined || spa === draft.settings.spa || busy
            }
            onClick={() => void saveSpa()}
          >
            {t("settings.saveSpa")}
          </Button>
        </div>
        {spaMessage && (
          <p role="alert" className="pt-2 font-semibold text-danger">
            {spaMessage}
          </p>
        )}
        {routing.state === "failed" && (
          <p role="alert" className="pt-2 font-semibold text-danger">
            {t("settings.failed")}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <h3>{t("settings.dangerTitle")}</h3>
        <p className="text-small text-muted">{t("settings.dangerHint")}</p>
        <div>
          <Button
            variant="danger"
            onClick={() => {
              lifecycle.clearResult();
              setConfirming(true);
            }}
          >
            {t("settings.trash")}
          </Button>
        </div>
      </div>
      <Dialog
        open={confirming}
        onOpenChange={(open) => !lifecycle.busy && setConfirming(open)}
      >
        <DialogContent
          title={t("settings.trashTitle", { name: site.name })}
          description={t("settings.trashBody")}
          closeLabel={t("versions.close")}
        >
          {(lifecycle.failed || (result && result.status !== "trashed")) && (
            <p role="alert" className="font-semibold text-danger">
              {lifecycle.failed ? t("page.failed") : resultText}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="danger"
              disabled={lifecycle.busy}
              onClick={() =>
                void lifecycle.submit({ action: "trash", siteId: site.id })
              }
            >
              {t("settings.trashConfirm")}
            </Button>
            <Button
              disabled={lifecycle.busy}
              onClick={() => setConfirming(false)}
            >
              {t("settings.cancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
