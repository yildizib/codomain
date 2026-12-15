import type {
  DraftLeaseRelease,
  SiteDraftLease,
} from "@codomain/contracts/sites";
import { useRef, useState } from "react";
import { createPanelApi } from "../../../src/api-client";

const api = createPanelApi();
const copy = {
  en: {
    check: "Check draft editing lease",
    idle: "There is no active draft editing lease.",
    held: "An assistant holds the editing lease.",
    confirm: "Force release the editing lease?",
    cancel: "Keep lease",
    release: "Confirm force release",
    stopWork: "Force release and cancel processing",
    finish: "Force release and let current processing finish",
    failed: "Could not update the editing lease. Try again.",
    stale: "The editing lease changed. Check it again.",
    released: "The editing lease was released.",
    finishing: "Only the current operation may finish.",
  },
  tr: {
    check: "Taslak düzenleme kilidini kontrol et",
    idle: "Etkin taslak düzenleme kilidi yok.",
    held: "Düzenleme kilidi bir asistanda.",
    confirm: "Düzenleme kilidi zorla kaldırılsın mı?",
    cancel: "Kilidi koru",
    release: "Kilidin zorla kaldırılmasını onayla",
    stopWork: "Kilidi zorla kaldır ve işlemi iptal et",
    finish: "Kilidi zorla kaldır ve mevcut işlem tamamlansın",
    failed: "Düzenleme kilidi güncellenemedi. Tekrar deneyin.",
    stale: "Düzenleme kilidi değişti. Tekrar kontrol edin.",
    released: "Düzenleme kilidi kaldırıldı.",
    finishing: "Yalnızca mevcut işlem tamamlanabilir.",
  },
} as const;

export function DraftLeaseActions({
  siteId,
  language,
}: {
  siteId: string;
  language: keyof typeof copy;
}) {
  const [lease, setLease] = useState<SiteDraftLease>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    "released" | "finishing" | "stale" | "failed"
  >();
  const retry = useRef<{ body: string; key: string } | undefined>(undefined);
  const text = copy[language];
  const params = { path: { siteId } };

  async function check() {
    setBusy(true);
    setResult(undefined);
    setConfirming(false);
    try {
      const { data } = await api.GET("/api/v1/sites/{siteId}/draft-lease", {
        params,
      });
      if (!data) {
        setLease(undefined);
        setResult("failed");
        return;
      }
      setLease(data.lease);
    } catch {
      setLease(undefined);
      setResult("failed");
    } finally {
      setBusy(false);
    }
  }

  async function release(processing: DraftLeaseRelease["processing"]) {
    if (!lease) return;
    setBusy(true);
    setResult(undefined);
    try {
      const { data: session } = await api.GET("/api/v1/account/session");
      if (!session?.verified) {
        setResult("failed");
        return;
      }
      const body = { leaseId: lease.id, processing };
      const serialized = JSON.stringify(body);
      if (retry.current?.body !== serialized) {
        retry.current = { body: serialized, key: crypto.randomUUID() };
      }
      const { data, response } = await api.POST(
        "/api/v1/sites/{siteId}/draft-lease",
        {
          params: {
            ...params,
            header: { "Idempotency-Key": retry.current.key },
          },
          headers: { "X-CSRF-Token": session.csrfToken },
          body,
        },
      );
      if (data || response.status < 500) retry.current = undefined;
      if (!data) {
        setResult("failed");
        return;
      }
      setConfirming(false);
      setLease(data.status === "released" ? null : undefined);
      setResult(data.status);
    } catch {
      setResult("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset disabled={busy}>
      <button type="button" onClick={() => void check()}>
        {text.check}
      </button>
      {lease === null && <p role="status">{text.idle}</p>}
      {lease && (
        <p role="status">{lease.released ? text.finishing : text.held}</p>
      )}
      {lease && !confirming && (
        <button type="button" onClick={() => setConfirming(true)}>
          {text.confirm}
        </button>
      )}
      {lease && confirming && (
        <div>
          <button type="button" onClick={() => setConfirming(false)}>
            {text.cancel}
          </button>
          <button type="button" onClick={() => void release("cancel")}>
            {lease.processingUntil ? text.stopWork : text.release}
          </button>
          {lease.processingUntil && !lease.released && (
            <button type="button" onClick={() => void release("finish")}>
              {text.finish}
            </button>
          )}
        </div>
      )}
      {result && (
        <p role={result === "failed" ? "alert" : "status"}>{text[result]}</p>
      )}
    </fieldset>
  );
}
