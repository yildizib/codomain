"use client";

import type { SiteCatalogEntry } from "@codomain/contracts/sites";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "../../../src/components/ui/button";
import { Card } from "../../../src/components/ui/card";
import { Field } from "../../../src/components/ui/field";
import { Input } from "../../../src/components/ui/input";
import { Notice } from "../../../src/components/ui/notice";
import type { SiteLifecycleState } from "./use-site-lifecycle";

/** A site in the trash (restore or delete for good) or being deleted. */
export function TrashedSite({
  site,
  lifecycle,
}: {
  site: SiteCatalogEntry;
  lifecycle: SiteLifecycleState;
}) {
  const t = useTranslations("site-detail");
  const format = useFormatter();
  const [confirmation, setConfirmation] = useState("");
  const { result } = lifecycle;

  if (site.state === "purging")
    return <Notice>{t("trashSite.purging")}</Notice>;
  return (
    <div className="flex flex-col gap-5">
      <Notice>
        <p className="font-semibold">{t("trashSite.title")}</p>
        {site.trashExpiresAt && (
          <p>
            {t("trashSite.deadline", {
              date: format.dateTime(new Date(site.trashExpiresAt), {
                year: "numeric",
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "UTC",
                timeZoneName: "short",
              }),
            })}
          </p>
        )}
      </Notice>
      {(lifecycle.failed || result) && (
        <p
          role={lifecycle.failed ? "alert" : "status"}
          className={lifecycle.failed ? "font-semibold text-danger" : ""}
        >
          {lifecycle.failed
            ? t("page.failed")
            : result &&
              (result.status === "capacity"
                ? t("settings.results.capacity", {
                    inUse: result.inUse,
                    limit: result.limit,
                  })
                : t(`settings.results.${result.status}`))}
        </p>
      )}
      <div>
        <Button
          variant="primary"
          disabled={lifecycle.busy}
          onClick={() =>
            void lifecycle.submit({ action: "restore", siteId: site.id })
          }
        >
          {t("trashSite.restore")}
        </Button>
      </div>
      <Card padded>
        <form
          className="flex max-w-[620px] flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void lifecycle.submit({
              action: "purge",
              siteId: site.id,
              confirmation,
            });
          }}
        >
          <h3>{t("trashSite.purgeTitle")}</h3>
          <p className="text-small text-muted">{t("trashSite.purgeHint")}</p>
          <Field label={t("trashSite.confirm")}>
            <Input
              name="confirmation"
              maxLength={32}
              required
              value={confirmation}
              onChange={(event) => setConfirmation(event.currentTarget.value)}
            />
          </Field>
          <div>
            <Button type="submit" variant="danger" disabled={lifecycle.busy}>
              {t("trashSite.purge")}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
