import type {
  DraftReset,
  VersionLifecycle,
  SiteVersionList,
} from "@codomain/contracts/sites";
import { useRef, useState } from "react";
import { createPanelApi } from "../../../src/api-client";
import { VersionSeo } from "./version-seo";

const api = createPanelApi();
const copy = {
  en: {
    load: "Manage versions",
    empty: "There are no saved versions.",
    live: "Live",
    trash: "Move to version trash",
    restore: "Restore version",
    purge: "Permanently delete selected versions",
    confirmTrash: "Confirm move to version trash",
    confirmPurge: "Confirm permanent version deletion",
    cancel: "Cancel",
    reset: "Reset draft",
    latest: "Latest saved version",
    published: "Live version",
    blank: "Empty draft",
    target: "Draft reset target",
    summary: "Change summary",
    save: "Save a version and continue",
    discard: "Discard edits and continue",
    failed: "The request failed. Try again.",
    statuses: {
      trashed: "Version moved to trash.",
      restored: "Version restored.",
      purged: "Selected versions permanently deleted.",
      reset: "Draft reset.",
      cancelled: "Draft reset cancelled.",
      stale: "The draft changed. Check it again.",
      busy: "Release the active draft editing lease before resetting.",
      "not-found": "The site or version was not found.",
      "not-in-trash": "This version cannot be restored or deleted from trash.",
      "live-version": "The live version is protected.",
      "version-limit": "The site has reached its version limit.",
      "target-not-found": "The reset target is unavailable.",
      "decision-required":
        "Choose whether to save or discard the draft changes.",
      "missing-index":
        "Save requires a root index.html. Add it, discard the edits explicitly, or cancel.",
      "invalid-sitemap":
        "Correct the sitemap before saving, discard the edits explicitly, or cancel.",
      "target-would-be-evicted":
        "Saving would remove this target. Free a version slot, discard explicitly, or cancel.",
    },
  },
  tr: {
    load: "Sürümleri yönet",
    empty: "Kayıtlı sürüm yok.",
    live: "Yayında",
    trash: "Sürümü çöp kutusuna taşı",
    restore: "Sürümü geri yükle",
    purge: "Seçilen sürümleri kalıcı olarak sil",
    confirmTrash: "Sürümü çöp kutusuna taşımayı onayla",
    confirmPurge: "Sürümleri kalıcı olarak silmeyi onayla",
    cancel: "Vazgeç",
    reset: "Taslağı sıfırla",
    latest: "Son kayıtlı sürüm",
    published: "Yayındaki sürüm",
    blank: "Boş taslak",
    target: "Taslak sıfırlama hedefi",
    summary: "Değişiklik özeti",
    save: "Sürüm kaydet ve devam et",
    discard: "Düzenlemeleri at ve devam et",
    failed: "İşlem başarısız oldu. Tekrar deneyin.",
    statuses: {
      trashed: "Sürüm çöp kutusuna taşındı.",
      restored: "Sürüm geri yüklendi.",
      purged: "Seçilen sürümler kalıcı olarak silindi.",
      reset: "Taslak sıfırlandı.",
      cancelled: "Taslak sıfırlama iptal edildi.",
      stale: "Taslak değişti. Yeniden kontrol edin.",
      busy: "Sıfırlamadan önce etkin taslak düzenleme kilidini bırakın.",
      "not-found": "Site veya sürüm bulunamadı.",
      "not-in-trash":
        "Bu sürüm çöp kutusundan geri yüklenemiyor veya silinemiyor.",
      "live-version": "Yayındaki sürüm korunuyor.",
      "version-limit": "Site sürüm sınırına ulaştı.",
      "target-not-found": "Sıfırlama hedefi kullanılamıyor.",
      "decision-required":
        "Taslak değişikliklerini kaydetmeyi veya atmayı seçin.",
      "missing-index":
        "Kaydetmek için kökte index.html gerekli. Dosyayı ekleyin, düzenlemeleri açıkça atın veya vazgeçin.",
      "invalid-sitemap":
        "Kaydetmeden önce site haritasını düzeltin, düzenlemeleri açıkça atın veya vazgeçin.",
      "target-would-be-evicted":
        "Kaydetmek bu hedefi kaldırır. Sürüm alanı açın, düzenlemeleri açıkça atın veya vazgeçin.",
    },
  },
} as const;

type DraftGuard = Pick<DraftReset, "draftId" | "revision">;

export function VersionActions({
  siteId,
  language,
}: {
  siteId: string;
  language: keyof typeof copy;
}) {
  const text = copy[language];
  const path = { siteId };
  const [versions, setVersions] = useState<SiteVersionList>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmation, setConfirmation] = useState<VersionLifecycle>();
  const [target, setTarget] = useState("latest");
  const [draft, setDraft] = useState<DraftGuard>();
  const [summary, setSummary] = useState("");
  const retry = useRef<{ body: string; key: string } | undefined>(undefined);

  async function load() {
    const { data } = await api.GET("/api/v1/sites/{siteId}/versions", {
      params: { path },
    });
    if (!data) throw new Error("Could not list versions.");
    setVersions(data);
    setSelected([]);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
    } catch {
      setMessage(text.failed);
    } finally {
      setBusy(false);
    }
  }
  async function credentials(route: string, body: object) {
    const { data: session } = await api.GET("/api/v1/account/session");
    if (!session?.verified) throw new Error("Session unavailable.");
    const serialized = JSON.stringify([route, body]);
    if (retry.current?.body !== serialized)
      retry.current = { body: serialized, key: crypto.randomUUID() };
    return {
      params: { path, header: { "Idempotency-Key": retry.current.key } },
      headers: { "X-CSRF-Token": session.csrfToken },
    };
  }
  const change = (body: VersionLifecycle) =>
    run(async () => {
      const route = "/api/v1/sites/{siteId}/versions";
      const { data, response } = await api.POST(route, {
        ...(await credentials(route, body)),
        body,
      });
      if (response.status < 500) retry.current = undefined;
      if (!data) throw new Error("Could not update version.");
      setMessage(text.statuses[data.status]);
      setConfirmation(undefined);
      await load();
    });
  const reset = (decision?: NonNullable<DraftReset["decision"]>) =>
    run(async () => {
      let guard = draft;
      if (!guard) {
        const { data } = await api.GET("/api/v1/sites/{siteId}/draft-lease", {
          params: { path },
        });
        if (!data) throw new Error("Draft unavailable.");
        guard = { draftId: data.draftId, revision: data.revision };
      }
      const destination =
        target === "empty" || target === "latest" || target === "live"
          ? ({ kind: target } as const)
          : ({ kind: "version", versionId: target } as const);
      const body = {
        ...guard,
        target: destination,
        ...(decision && { decision }),
      };
      const route = "/api/v1/sites/{siteId}/draft-reset";
      const { data, response } = await api.POST(route, {
        ...(await credentials(route, body)),
        body,
      });
      if (response.status < 500) retry.current = undefined;
      if (!data) throw new Error("Could not reset draft.");
      setMessage(text.statuses[data.status]);
      setDraft(
        data.status === "decision-required" ||
          data.status === "target-would-be-evicted" ||
          data.status === "missing-index" ||
          data.status === "version-limit"
          ? guard
          : undefined,
      );
      if (data.status === "reset") await load();
    });
  return (
    <fieldset disabled={busy}>
      <button type="button" onClick={() => void run(load)}>
        {text.load}
      </button>
      {versions && (
        <>
          {!versions.length && <p>{text.empty}</p>}
          <ul>
            {versions.map((version) => (
              <li key={version.id}>
                V{version.number} · {version.description} ·{" "}
                <time dateTime={version.createdAt}>
                  {new Date(version.createdAt).toLocaleDateString(language)}
                </time>
                {version.live && ` · ${text.live}`}
                {version.trashExpiresAt ? (
                  <>
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.includes(version.id)}
                        onChange={(event) =>
                          setSelected(
                            event.currentTarget.checked
                              ? [...selected, version.id]
                              : selected.filter((id) => id !== version.id),
                          )
                        }
                      />{" "}
                      V{version.number}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        void change({
                          action: "restore",
                          versionId: version.id,
                        })
                      }
                    >
                      {text.restore}
                    </button>
                  </>
                ) : (
                  !version.live && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmation({
                          action: "trash",
                          versionId: version.id,
                          confirmed: true,
                        })
                      }
                    >
                      {text.trash}
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
          <VersionSeo siteId={siteId} versions={versions} language={language} />
          {!!selected.length && (
            <button
              type="button"
              onClick={() =>
                setConfirmation({
                  action: "purge",
                  versionIds: selected,
                  confirmed: true,
                })
              }
            >
              {text.purge}
            </button>
          )}
          {confirmation && (
            <>
              <button type="button" onClick={() => void change(confirmation)}>
                {confirmation.action === "trash"
                  ? text.confirmTrash
                  : text.confirmPurge}
              </button>
              <button type="button" onClick={() => setConfirmation(undefined)}>
                {text.cancel}
              </button>
            </>
          )}
          <label>
            {text.target}
            <select
              value={target}
              onChange={(event) => {
                setTarget(event.currentTarget.value);
                setDraft(undefined);
              }}
            >
              <option value="latest">{text.latest}</option>
              <option value="live">{text.published}</option>
              <option value="empty">{text.blank}</option>
              {versions
                .filter(({ trashExpiresAt }) => !trashExpiresAt)
                .map(({ id, number }) => (
                  <option key={id} value={id}>
                    V{number}
                  </option>
                ))}
            </select>
          </label>
          <button type="button" onClick={() => void reset()}>
            {text.reset}
          </button>
          {draft && (
            <>
              <label>
                {text.summary}
                <input
                  value={summary}
                  maxLength={500}
                  onChange={(event) => setSummary(event.currentTarget.value)}
                />
              </label>
              <button
                type="button"
                disabled={!summary.trim()}
                onClick={() =>
                  void reset({ action: "save", description: summary })
                }
              >
                {text.save}
              </button>
              <button
                type="button"
                onClick={() => void reset({ action: "discard" })}
              >
                {text.discard}
              </button>
              <button
                type="button"
                onClick={() => void reset({ action: "cancel" })}
              >
                {text.cancel}
              </button>
            </>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </fieldset>
  );
}
