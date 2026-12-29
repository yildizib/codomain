"use client";

import type {
  SiteCatalogEntry,
  SiteLifecycleRequest,
  SiteLifecycleResult,
} from "@codomain/contracts/sites";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPanelApi } from "../../../src/api-client";
import { useCustomerLanguage } from "../../../src/customer-language";
import { DraftLeaseActions } from "./draft-lease-actions";
import { VersionActions } from "./version-actions";

const api = createPanelApi();
const copy = {
  en: {
    title: "Manage sites",
    create: "Create a site",
    refresh: "Refresh site list",
    empty: "You have no sites.",
    loading: "Loading sites…",
    failed: "The request failed. Try again.",
    online: "Online",
    offline: "Offline",
    trash: "In trash",
    purging: "Deletion pending protection",
    address: "New subdomain",
    rename: "Change address",
    remove: "Move to trash",
    restore: "Restore offline",
    purge: "Delete permanently",
    confirm: "Type the canonical subdomain",
    deadline: "Restore before",
    changed: "Address changed.",
    unchanged: "The address is unchanged.",
    restored: "Site restored offline.",
    trashed: "Site moved to trash.",
    "address-unavailable":
      "That address is unavailable. Choose an alternative.",
    "change-limit": "The site reached its 24-hour address change limit.",
    capacity: "There is no available site slot.",
    "invalid-address": "Enter a valid subdomain.",
    "not-found": "This site is no longer available.",
    "not-restorable": "This site can no longer be restored.",
    "confirmation-mismatch": "The subdomain does not match.",
    "deletion-pending": "Permanent deletion requested. Protection is pending.",
  },
  tr: {
    title: "Siteleri yönet",
    create: "Site oluştur",
    refresh: "Site listesini yenile",
    empty: "Henüz siteniz yok.",
    loading: "Siteler yükleniyor…",
    failed: "İstek başarısız oldu. Tekrar deneyin.",
    online: "Çevrimiçi",
    offline: "Çevrimdışı",
    trash: "Çöp kutusunda",
    purging: "Silme kaydı korumaya alınmayı bekliyor",
    address: "Yeni alt alan adı",
    rename: "Adresi değiştir",
    remove: "Çöp kutusuna taşı",
    restore: "Çevrimdışı geri yükle",
    purge: "Kalıcı olarak sil",
    confirm: "Sitenin geçerli alt alan adını yazın",
    deadline: "Son geri yükleme tarihi",
    changed: "Adres değiştirildi.",
    unchanged: "Adres değişmedi.",
    restored: "Site çevrimdışı olarak geri yüklendi.",
    trashed: "Site çöp kutusuna taşındı.",
    "address-unavailable": "Bu adres kullanılamıyor. Bir alternatif seçin.",
    "change-limit": "Site 24 saatlik adres değişikliği sınırına ulaştı.",
    capacity: "Kullanılabilir site kotası yok.",
    "invalid-address": "Geçerli bir alt alan adı girin.",
    "not-found": "Bu site artık kullanılamıyor.",
    "not-restorable": "Bu site artık geri yüklenemez.",
    "confirmation-mismatch": "Alt alan adı eşleşmiyor.",
    "deletion-pending":
      "Kalıcı silme istendi. Silme kaydı korumaya alınmayı bekliyor.",
  },
} as const;

type Language = keyof typeof copy;

export default function ManageSitesPage() {
  const [language, setLanguage] = useCustomerLanguage();
  const [catalog, setCatalog] = useState<SiteCatalogEntry[]>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const text = copy[language];

  useEffect(() => {
    const controller = new AbortController();
    void api
      .GET("/api/v1/sites/lifecycle", { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (!data) {
          setFailed(true);
          return;
        }
        setCatalog(data);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [revision]);

  function refresh() {
    setRevision((current) => current + 1);
  }

  return (
    <div className="legacy" lang={language}>
      <Link href="/sites">{text.create}</Link>
      <h1>{text.title}</h1>
      <select
        aria-label="Language / Dil"
        value={language}
        onChange={(event) =>
          setLanguage(event.target.value === "tr" ? "tr" : "en")
        }
      >
        <option value="en">English</option>
        <option value="tr">Türkçe</option>
      </select>
      <button type="button" onClick={refresh}>
        {text.refresh}
      </button>
      {failed && <p role="alert">{text.failed}</p>}
      {!catalog && !failed && <p role="status">{text.loading}</p>}
      {catalog?.length === 0 && <p>{text.empty}</p>}
      {catalog?.map((site) => (
        <SiteActions
          key={site.id}
          site={site}
          language={language}
          refresh={refresh}
        />
      ))}
    </div>
  );
}

function SiteActions({
  site,
  language,
  refresh,
}: {
  site: SiteCatalogEntry;
  language: Language;
  refresh: () => void;
}) {
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SiteLifecycleResult>();
  const [failed, setFailed] = useState(false);
  const pending = useRef<{ input: string; key: string } | undefined>(undefined);
  const text = copy[language];

  async function submit(body: SiteLifecycleRequest) {
    setBusy(true);
    setResult(undefined);
    setFailed(false);
    try {
      const { data: session } = await api.GET("/api/v1/account/session");
      if (!session?.verified) {
        setFailed(true);
        return;
      }
      const input = JSON.stringify(body);
      if (pending.current?.input !== input)
        pending.current = { input, key: crypto.randomUUID() };
      const { data, response } = await api.POST("/api/v1/sites/lifecycle", {
        params: { header: { "Idempotency-Key": pending.current.key } },
        headers: { "X-CSRF-Token": session.csrfToken },
        body,
      });
      if (data || response.status < 500) pending.current = undefined;
      if (data) {
        setResult(data);
        refresh();
      } else {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>{site.name}</h2>
      <p>
        {site.hostname} · {text[site.state]}
      </p>
      {site.state === "trash" && site.trashExpiresAt && (
        <p>
          {text.deadline}:{" "}
          <time dateTime={site.trashExpiresAt}>
            {new Date(site.trashExpiresAt).toLocaleString(language, {
              timeZone: "UTC",
              timeZoneName: "short",
            })}
          </time>
        </p>
      )}
      {failed && <p role="alert">{text.failed}</p>}
      {result && (
        <p role="status">
          {text[result.status]}{" "}
          {result.status === "capacity" && `(${result.inUse}/${result.limit})`}
        </p>
      )}
      {(site.state === "online" || site.state === "offline") && (
        <>
          <DraftLeaseActions siteId={site.id} language={language} />
          <VersionActions
            siteId={site.id}
            language={language}
            refreshSite={refresh}
          />
        </>
      )}
      {site.state !== "purging" && (
        <fieldset disabled={busy}>
          {site.state === "trash" ? (
            <>
              <button
                type="button"
                onClick={() =>
                  void submit({ action: "restore", siteId: site.id })
                }
              >
                {text.restore}
              </button>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit({
                    action: "purge",
                    siteId: site.id,
                    confirmation: String(
                      new FormData(event.currentTarget).get("confirmation") ??
                        "",
                    ),
                  });
                }}
              >
                <label>
                  {text.confirm}
                  <input name="confirmation" maxLength={32} required />
                </label>
                <button>{text.purge}</button>
              </form>
            </>
          ) : (
            <>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit({
                    action: "rename",
                    siteId: site.id,
                    label: String(
                      new FormData(event.currentTarget).get("label") ?? "",
                    ),
                  });
                }}
              >
                <label>
                  {text.address}
                  <input
                    name="label"
                    value={label}
                    maxLength={32}
                    required
                    onChange={(event) => setLabel(event.target.value)}
                  />
                </label>
                <button>{text.rename}</button>
                {result?.status === "address-unavailable" && (
                  <ul>
                    {result.suggestions.map((candidate) => (
                      <li key={candidate}>
                        <button
                          type="button"
                          onClick={() => {
                            setLabel(candidate);
                            setResult(undefined);
                          }}
                        >
                          {candidate}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </form>
              <button
                type="button"
                onClick={() =>
                  void submit({ action: "trash", siteId: site.id })
                }
              >
                {text.remove}
              </button>
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}
