import type {
  DraftReset,
  Publication,
  VersionLifecycle,
  SiteVersionList,
} from "@codomain/contracts/sites";
import { useRef, useState } from "react";
import type { DraftRouting } from "@codomain/contracts/mcp-sites";
import { createPanelApi } from "../../../src/api-client";
import { VersionSeo } from "./version-seo";

const api = createPanelApi();
const copy = {
  en: {
    load: "Manage versions",
    loadIndexing: "Manage live indexing",
    loadRouting: "Manage draft routing",
    spa: "Enable SPA navigation fallback",
    redirectFrom: "From path",
    redirectTo: "To path",
    permanentRedirect: "Permanent redirect",
    preserveQuery: "Preserve query string",
    addRedirect: "Add redirect",
    removeRedirect: "Remove redirect",
    saveRouting: "Save draft routing",
    routingSaved: "Draft routing saved.",
    routingUnchanged: "Draft routing is unchanged.",
    invalidRedirects:
      "Use local paths and avoid duplicate redirects, chains or loops.",
    indexingOn: "Live indexing is allowed.",
    indexingOff: "Live indexing is disabled.",
    enableIndexing: "Allow live indexing",
    disableIndexing: "Disable live indexing",
    publish: "Publish version",
    preview: "Get preview link",
    unpublish: "Take site offline",
    confirmPublish: "Confirm publication and keep the draft",
    publishAndReplace: "Publish and replace the draft",
    confirmOffline: "Confirm taking the site offline",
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
      published: "Version published.",
      "preview-ready": "Preview link is ready.",
      unpublished: "Site is offline.",
      unavailable:
        "Verified files are unavailable. The live version was not changed.",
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
    loadIndexing: "Canlı dizine eklemeyi yönet",
    loadRouting: "Taslak yönlendirmelerini yönet",
    spa: "SPA gezinme geri dönüşünü etkinleştir",
    redirectFrom: "Kaynak yol",
    redirectTo: "Hedef yol",
    permanentRedirect: "Kalıcı yönlendirme",
    preserveQuery: "Sorgu dizesini koru",
    addRedirect: "Yönlendirme ekle",
    removeRedirect: "Yönlendirmeyi kaldır",
    saveRouting: "Taslak yönlendirmelerini kaydet",
    routingSaved: "Taslak yönlendirmeleri kaydedildi.",
    routingUnchanged: "Taslak yönlendirmeleri değişmedi.",
    invalidRedirects:
      "Yerel yollar kullanın; yinelenen, zincirlenen veya döngü oluşturan yönlendirmelerden kaçının.",
    indexingOn: "Canlı içeriğin dizine eklenmesine izin veriliyor.",
    indexingOff: "Canlı içeriğin dizine eklenmesi kapalı.",
    enableIndexing: "Dizine eklemeye izin ver",
    disableIndexing: "Dizine eklemeyi kapat",
    publish: "Sürümü yayınla",
    preview: "Önizleme bağlantısı al",
    unpublish: "Siteyi çevrimdışı al",
    confirmPublish: "Yayını onayla ve taslağı koru",
    publishAndReplace: "Yayınla ve taslağı değiştir",
    confirmOffline: "Siteyi çevrimdışı almayı onayla",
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
      published: "Sürüm yayınlandı.",
      "preview-ready": "Önizleme bağlantısı hazır.",
      unpublished: "Site çevrimdışı.",
      unavailable:
        "Doğrulanmış dosyalara erişilemiyor. Yayındaki sürüm değişmedi.",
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
  refreshSite,
}: {
  siteId: string;
  language: keyof typeof copy;
  refreshSite?: () => void;
}) {
  const text = copy[language];
  const path = { siteId };
  const [versions, setVersions] = useState<SiteVersionList>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const [preview, setPreview] = useState<string>();
  const [indexing, setIndexing] = useState<boolean>();
  const [routing, setRouting] = useState<DraftRouting>();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmation, setConfirmation] = useState<VersionLifecycle>();
  const [target, setTarget] = useState("latest");
  const [draft, setDraft] = useState<DraftGuard>();
  const [publication, setPublication] = useState<Publication>();
  const [replacementVersion, setReplacementVersion] = useState<string>();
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
  const indexingRoute = "/api/v1/sites/{siteId}/indexing";
  async function readIndexing() {
    const { data } = await api.GET(indexingRoute, { params: { path } });
    if (!data) throw new Error("Indexing settings unavailable.");
    setIndexing(data.enabled);
  }
  async function changeIndexing(enabled: boolean) {
    const body = { enabled };
    const { data, response } = await api.POST(indexingRoute, {
      ...(await credentials(indexingRoute, body)),
      body,
    });
    if (response.status < 500) retry.current = undefined;
    if (!data) throw new Error("Could not change indexing.");
    setIndexing(data.enabled);
  }
  const routingRoute = "/api/v1/sites/{siteId}/draft-routing";
  async function readRouting() {
    const { data } = await api.GET(routingRoute, { params: { path } });
    if (!data) throw new Error("Draft routing unavailable.");
    setRouting(data);
  }
  async function saveRouting(body: DraftRouting) {
    const { data, response } = await api.POST(routingRoute, {
      ...(await credentials(routingRoute, body)),
      body,
    });
    if (response.status < 500) retry.current = undefined;
    if (!data) throw new Error("Could not save routing.");
    switch (data.status) {
      case "saved":
      case "unchanged":
        setRouting({ ...body, draftId: data.draftId, revision: data.revision });
        setMessage(
          data.status === "saved" ? text.routingSaved : text.routingUnchanged,
        );
        break;
      case "invalid-redirects":
        setMessage(text.invalidRedirects);
        break;
      default:
        setMessage(text.statuses[data.status]);
    }
  }
  function updateRedirect(
    index: number,
    change?: Partial<DraftRouting["settings"]["redirects"][number]>,
  ) {
    setRouting(
      (current) =>
        current && {
          ...current,
          settings: {
            ...current.settings,
            redirects: current.settings.redirects.flatMap((rule, position) =>
              position !== index
                ? [rule]
                : change
                  ? [{ ...rule, ...change }]
                  : [],
            ),
          },
        },
    );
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
      setPreview(data.status === "preview-ready" ? data.previewUrl : undefined);
      setConfirmation(undefined);
      await load();
    });
  async function draftGuard() {
    const { data } = await api.GET("/api/v1/sites/{siteId}/draft-lease", {
      params: { path },
    });
    if (data?.status !== "read") throw new Error("Draft unavailable.");
    return { draftId: data.draftId, revision: data.revision };
  }
  function needsDecision(status: string) {
    return (
      status === "decision-required" ||
      status === "target-would-be-evicted" ||
      status === "missing-index" ||
      status === "invalid-sitemap" ||
      status === "version-limit"
    );
  }
  async function changePublication(body: Publication) {
    const route = "/api/v1/sites/{siteId}/publication";
    const replacement = body.kind === "publish" ? body.replacement : undefined;
    const payload =
      body.kind === "unpublish"
        ? body
        : {
            kind: body.kind,
            versionId: body.versionId,
            ...(replacement && {
              replacement: {
                draftId: replacement.draftId,
                revision: replacement.revision,
                ...(replacement.decision && { decision: replacement.decision }),
              },
            }),
          };
    const { data, response } = await api.POST(route, {
      ...(await credentials(route, body)),
      body: payload,
    });
    if (response.status < 500) retry.current = undefined;
    if (!data) throw new Error("Could not update publication.");
    setPreview(undefined);
    setMessage(text.statuses[data.status]);
    if (body.kind === "publish" && needsDecision(data.status)) {
      setReplacementVersion(body.versionId);
      setDraft(body.replacement);
    } else {
      setPublication(undefined);
      setReplacementVersion(undefined);
      setDraft(undefined);
    }
    if (data.status === "published" || data.status === "unpublished") {
      refreshSite?.();
      await load();
    }
  }
  const reset = (
    decision?: NonNullable<DraftReset["decision"]>,
    versionId: string | null | undefined = replacementVersion,
  ) =>
    run(async () => {
      const guard =
        (versionId === null && replacementVersion ? undefined : draft) ??
        (await draftGuard());
      if (versionId) {
        await changePublication({
          kind: "publish",
          versionId,
          replacement: {
            draftId: guard.draftId,
            revision: guard.revision,
            ...(decision && { decision }),
          },
        });
        return;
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
      setDraft(needsDecision(data.status) ? guard : undefined);
      if (data.status === "reset") await load();
    });
  return (
    <fieldset disabled={busy}>
      <button type="button" onClick={() => void run(load)}>
        {text.load}
      </button>
      <button type="button" onClick={() => void run(readIndexing)}>
        {text.loadIndexing}
      </button>
      {indexing !== undefined && (
        <>
          <p role="status">{indexing ? text.indexingOn : text.indexingOff}</p>
          <button
            type="button"
            onClick={() => void run(() => changeIndexing(!indexing))}
          >
            {indexing ? text.disableIndexing : text.enableIndexing}
          </button>
        </>
      )}
      <button type="button" onClick={() => void run(readRouting)}>
        {text.loadRouting}
      </button>
      {routing && (
        <fieldset>
          <legend>{text.loadRouting}</legend>
          <label>
            <input
              type="checkbox"
              checked={routing.settings.spa}
              onChange={(event) =>
                setRouting({
                  ...routing,
                  settings: {
                    ...routing.settings,
                    spa: event.currentTarget.checked,
                  },
                })
              }
            />
            {text.spa}
          </label>
          {routing.settings.redirects.map((rule, index) => (
            <div key={index}>
              <label>
                {text.redirectFrom}
                <input
                  value={rule.from}
                  onChange={(event) =>
                    updateRedirect(index, { from: event.currentTarget.value })
                  }
                />
              </label>
              <label>
                {text.redirectTo}
                <input
                  value={rule.to}
                  onChange={(event) =>
                    updateRedirect(index, { to: event.currentTarget.value })
                  }
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={rule.status === 301}
                  onChange={(event) =>
                    updateRedirect(index, {
                      status: event.currentTarget.checked ? 301 : 302,
                    })
                  }
                />
                {text.permanentRedirect}
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={rule.preserveQuery}
                  onChange={(event) =>
                    updateRedirect(index, {
                      preserveQuery: event.currentTarget.checked,
                    })
                  }
                />
                {text.preserveQuery}
              </label>
              <button type="button" onClick={() => updateRedirect(index)}>
                {text.removeRedirect}
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={routing.settings.redirects.length >= 100}
            onClick={() =>
              setRouting({
                ...routing,
                settings: {
                  ...routing.settings,
                  redirects: [
                    ...routing.settings.redirects,
                    { from: "", to: "", status: 302, preserveQuery: false },
                  ],
                },
              })
            }
          >
            {text.addRedirect}
          </button>
          <button
            type="button"
            onClick={() => void run(() => saveRouting(routing))}
          >
            {text.saveRouting}
          </button>
        </fieldset>
      )}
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
                {!version.trashExpiresAt && !version.live && (
                  <button
                    type="button"
                    onClick={() =>
                      void change({ action: "preview", versionId: version.id })
                    }
                  >
                    {text.preview}
                  </button>
                )}
                {!version.trashExpiresAt && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(undefined);
                      setReplacementVersion(undefined);
                      setPublication(
                        version.live
                          ? { kind: "unpublish" }
                          : { kind: "publish", versionId: version.id },
                      );
                    }}
                  >
                    {version.live ? text.unpublish : text.publish}
                  </button>
                )}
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
          {publication && (
            <>
              <button
                type="button"
                onClick={() => void run(() => changePublication(publication))}
              >
                {publication.kind === "publish"
                  ? text.confirmPublish
                  : text.confirmOffline}
              </button>
              {publication.kind === "publish" && !replacementVersion && (
                <button
                  type="button"
                  onClick={() => void reset(undefined, publication.versionId)}
                >
                  {text.publishAndReplace}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPublication(undefined);
                  setReplacementVersion(undefined);
                  setDraft(undefined);
                }}
              >
                {text.cancel}
              </button>
            </>
          )}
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
                setReplacementVersion(undefined);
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
          <button
            type="button"
            onClick={() => {
              setPublication(undefined);
              setReplacementVersion(undefined);
              void reset(undefined, null);
            }}
          >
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
      {preview && (
        <a href={preview} rel="noreferrer">
          {preview}
        </a>
      )}
    </fieldset>
  );
}
