"use client";

import type {
  SiteCatalogEntry,
  SiteLifecycleResult,
} from "@codomain/contracts/sites";
import { useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "../../src/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../src/components/ui/dialog";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";
import { StatusMark } from "../../src/components/ui/status-mark";
import { siteCatalogKey, useSiteLifecycle } from "./site-data";

const failures = [
  "address-unavailable",
  "change-limit",
  "invalid-address",
  "not-found",
  "not-restorable",
  "confirmation-mismatch",
] as const;
type Failure = (typeof failures)[number];
const isFailure = (status: string): status is Failure =>
  failures.some((failure) => failure === status);

/** Sites in the trash (restore or delete for good) and sites being deleted. */
export function TrashList({
  sites,
  onMessage,
}: {
  sites: SiteCatalogEntry[];
  /** Tells the page that a restore or deletion request was accepted. */
  onMessage: (text: string) => void;
}) {
  const t = useTranslations("sites");
  const language = useLocale();
  const queryClient = useQueryClient();
  const send = useSiteLifecycle();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [purging, setPurging] = useState<SiteCatalogEntry>();
  const [confirmation, setConfirmation] = useState("");
  const opener = useRef<HTMLElement | null>(null);

  /** Runs one request; returns true when the server accepted it. */
  async function run(
    body: Parameters<typeof send>[0],
    accepted: SiteLifecycleResult["status"][],
  ) {
    setBusy(true);
    setProblem(undefined);
    const outcome = await send(body);
    setBusy(false);
    if (outcome.kind === "sign-in") {
      setProblem(t("result.signIn"));
      return false;
    }
    if (outcome.kind === "failed") {
      setProblem(t("result.failed"));
      return false;
    }
    await queryClient.invalidateQueries({ queryKey: siteCatalogKey });
    if (accepted.includes(outcome.result.status)) return true;
    const { result } = outcome;
    if (result.status === "capacity")
      setProblem(
        t("result.capacity", { inUse: result.inUse, limit: result.limit }),
      );
    else if (isFailure(result.status)) setProblem(t(`result.${result.status}`));
    return false;
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="sites-trash">
      <div className="flex flex-col gap-1">
        <h2 id="sites-trash">{t("trash.title")}</h2>
        <p className="text-muted">{t("trash.hint")}</p>
      </div>
      {problem && !purging && <Notice tone="danger">{problem}</Notice>}
      <List>
        {sites.map((site) => (
          <ListRow key={site.id} className="flex-wrap justify-between">
            <div className="min-w-0">
              <p className="truncate font-semibold">{site.name}</p>
              <p className="text-small text-muted">
                {site.hostname}
                {site.state === "trash" && site.trashExpiresAt && (
                  <>
                    {" · "}
                    {t("trash.restoreBefore", {
                      date: new Intl.DateTimeFormat(language, {
                        dateStyle: "medium",
                      }).format(new Date(site.trashExpiresAt)),
                    })}
                  </>
                )}
              </p>
            </div>
            {site.state === "purging" ? (
              <StatusMark kind="off">{t("status.deleting")}</StatusMark>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy}
                  onClick={() =>
                    void run({ action: "restore", siteId: site.id }, [
                      "restored",
                    ]).then((ok) => {
                      if (ok) onMessage(t("trash.restored"));
                    })
                  }
                >
                  {t("trash.restore")}
                </Button>
                <Button
                  variant="danger"
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    setProblem(undefined);
                    setConfirmation("");
                    setPurging(site);
                  }}
                >
                  {t("trash.purge")}
                </Button>
              </div>
            )}
          </ListRow>
        ))}
      </List>
      <Dialog
        open={purging !== undefined}
        onOpenChange={(open) => {
          if (!open) setPurging(undefined);
        }}
      >
        {purging && (
          <DialogContent
            title={t("trash.purgeTitle", { name: purging.name })}
            description={t("trash.purgeText")}
            closeLabel={t("close")}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              opener.current?.focus();
            }}
          >
            <form
              className="flex flex-col gap-5"
              onSubmit={(event) => {
                event.preventDefault();
                void run(
                  { action: "purge", siteId: purging.id, confirmation },
                  ["deletion-pending"],
                ).then((ok) => {
                  if (!ok) return;
                  setPurging(undefined);
                  onMessage(t("trash.purging"));
                });
              }}
            >
              {problem && <Notice tone="danger">{problem}</Notice>}
              <Field label={t("trash.purgeConfirm", { label: purging.label })}>
                <Input
                  value={confirmation}
                  autoComplete="off"
                  autoCapitalize="none"
                  required
                  onChange={(event) => setConfirmation(event.target.value)}
                />
              </Field>
              <DialogFooter>
                <Button
                  type="submit"
                  variant="danger"
                  disabled={busy || confirmation !== purging.label}
                >
                  {t("trash.purge")}
                </Button>
                <Button onClick={() => setPurging(undefined)}>
                  {t("cancel")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
