"use client";

import type {
  DraftLeaseRelease,
  SiteDraftLease,
} from "@codomain/contracts/sites";
import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "../../../src/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../../src/components/ui/dialog";
import { Notice } from "../../../src/components/ui/notice";
import { useToast } from "../../../src/components/ui/toast";
import { api, useCredentials } from "./use-site-api";

/**
 * Shown while an assistant holds the draft's editing lease. Stopping it is a
 * confirmed, idempotent action; the last clean draft is always kept.
 */
export function LeaseBanner({
  siteId,
  lease,
  onChanged,
}: {
  siteId: string;
  lease: NonNullable<SiteDraftLease>;
  onChanged: () => void;
}) {
  const t = useTranslations("site-detail");
  const toast = useToast();
  const { credentials, settle } = useCredentials(siteId);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function release(processing: DraftLeaseRelease["processing"]) {
    setBusy(true);
    setFailed(false);
    try {
      const route = "/api/v1/sites/{siteId}/draft-lease";
      const body = { leaseId: lease.id, processing };
      const { data, response } = await api.POST(route, {
        ...(await credentials(route, body)),
        body,
      });
      settle(response);
      if (!data) {
        setFailed(true);
        return;
      }
      toast.show(
        data.status === "released"
          ? t("lease.released")
          : data.status === "finishing"
            ? t("lease.finishingDone")
            : t("lease.stale"),
      );
      setOpen(false);
      onChanged();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Notice
        action={
          <Button variant="link" onClick={() => setOpen(true)}>
            {t("lease.stop")}
          </Button>
        }
      >
        <p className="flex items-start gap-2">
          <Pencil size={18} aria-hidden="true" className="mt-0.5 flex-none" />
          <span>
            <strong>
              {lease.released ? t("lease.finishing") : t("lease.held")}
            </strong>{" "}
            {t("lease.heldHint")}
          </span>
        </p>
      </Notice>
      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent
          title={t("lease.confirmTitle")}
          description={t("lease.confirmBody")}
          closeLabel={t("versions.close")}
        >
          {failed && (
            <p role="alert" className="font-semibold text-danger">
              {t("lease.failed")}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void release("cancel")}
            >
              {lease.processingUntil ? t("lease.stopCancel") : t("lease.stop")}
            </Button>
            {lease.processingUntil && !lease.released && (
              <Button disabled={busy} onClick={() => void release("finish")}>
                {t("lease.stopFinish")}
              </Button>
            )}
            <Button disabled={busy} onClick={() => setOpen(false)}>
              {t("lease.keep")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
