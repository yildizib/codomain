"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  AnnouncementPlacement,
  CustomerAnnouncement,
  CustomerAnnouncementCommand,
} from "@codomain/contracts/announcements";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();
const endpoint = "/api/v1/account/announcements";
const copy = {
  en: {
    heading: "Announcements",
    banner: "Announcement banner",
    toast: "New announcement",
    read: "Mark as read",
    dismiss: "Dismiss",
    close: "Close",
    loadFailed: "Announcements could not be loaded.",
    actionFailed: "The announcement could not be updated.",
    severity: {
      informational: "Information",
      maintenance: "Maintenance",
      warning: "Warning",
      critical: "Critical",
    },
  },
  tr: {
    heading: "Duyurular",
    banner: "Duyuru bandı",
    toast: "Yeni duyuru",
    read: "Okundu olarak işaretle",
    dismiss: "Kapat",
    close: "Pencereyi kapat",
    loadFailed: "Duyurular yüklenemedi.",
    actionFailed: "Duyuru güncellenemedi.",
    severity: {
      informational: "Bilgi",
      maintenance: "Bakım",
      warning: "Uyarı",
      critical: "Kritik",
    },
  },
};

function VisibleAnnouncement({
  children,
  onView,
}: {
  children: ReactNode;
  onView: () => void;
}) {
  const element = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!element.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        onView();
        observer.disconnect();
      }
    });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [onView]);
  return <article ref={element}>{children}</article>;
}

function ModalAnnouncement({
  children,
  close,
  label,
}: {
  children: ReactNode;
  close: () => void;
  label: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => {
      if (element?.open) element.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>
  );
}

export function CustomerAnnouncements({
  language,
  csrfToken,
  refresh,
  readOnly,
}: {
  language: "en" | "tr";
  csrfToken: string;
  refresh: number;
  readOnly: boolean;
}) {
  const text = copy[language];
  const [rows, setRows] = useState<CustomerAnnouncement[]>([]);
  const [closed, setClosed] = useState<string[]>([]);
  const [status, setStatus] = useState<"loadFailed" | "actionFailed">();
  const [busy, setBusy] = useState(false);
  const seen = useRef(new Set<string>());
  const request = useCallback(async (signal?: AbortSignal) => {
    try {
      const { data } = await api.GET(endpoint, signal ? { signal } : {});
      if (signal?.aborted) return;
      if (data) {
        setRows(data);
        setStatus(undefined);
      } else {
        setRows([]);
        setStatus("loadFailed");
      }
    } catch {
      if (!signal?.aborted) setStatus("loadFailed");
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void request(controller.signal);
    return () => controller.abort();
  }, [request, refresh, language]);
  useEffect(() => {
    const times = rows.map(({ endsAt }) => Date.parse(endsAt));
    if (!times.length) return;
    const timeout = setTimeout(
      () => {
        setRows((current) =>
          current.filter(({ endsAt }) => Date.parse(endsAt) > Date.now()),
        );
      },
      Math.min(2_147_483_647, Math.max(0, Math.min(...times) - Date.now())),
    );
    return () => clearTimeout(timeout);
  }, [rows]);

  const post = useCallback(
    async (body: CustomerAnnouncementCommand) =>
      (
        await api.POST(endpoint, {
          body,
          headers: { "X-CSRF-Token": csrfToken },
        })
      ).data,
    [csrfToken],
  );

  const view = useCallback(
    ({ id, version }: CustomerAnnouncement) => {
      const key = `${id}:${version}`;
      if (readOnly || seen.current.has(key)) return;
      seen.current.add(key);
      void post({ id, version, action: "view" })
        .then((data) => {
          if (!data) seen.current.delete(key);
        })
        .catch(() => seen.current.delete(key));
    },
    [post, readOnly],
  );

  async function update(command: CustomerAnnouncementCommand) {
    setBusy(true);
    try {
      if (await post(command)) await request();
      else setStatus("actionFailed");
    } catch {
      setStatus("actionFailed");
    } finally {
      setBusy(false);
    }
  }

  const visibleAt = (placement: AnnouncementPlacement) =>
    rows.filter(
      (row) =>
        row.placements.includes(placement) &&
        !row.dismissedPlacements.includes(placement),
    );
  const presentationKey = (row: CustomerAnnouncement) =>
    `${row.id}:${row.resurfaced}`;
  const modal = visibleAt("modal").find(
    (row) =>
      (!row.readAt || row.resurfaced > 0) &&
      !closed.includes(presentationKey(row)),
  );
  const banners = visibleAt("banner");
  const notices = visibleAt("notification");
  const toasts = visibleAt("toast").filter(
    (row) =>
      (!row.readAt || row.resurfaced > 0) &&
      !closed.includes(presentationKey(row)),
  );

  function content(
    row: CustomerAnnouncement,
    placement: AnnouncementPlacement,
    dismissible = true,
  ) {
    const { id, version } = row;
    return (
      <VisibleAnnouncement onView={() => view(row)}>
        <p>{text.severity[row.severity]}</p>
        <h3>{row.title}</h3>
        <p style={{ whiteSpace: "pre-wrap" }}>{row.body}</p>
        {!row.readAt && !readOnly && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (placement === "modal" || placement === "toast")
                setClosed((ids) => [...ids, presentationKey(row)]);
              void update({ id, version, action: "read" });
            }}
          >
            {text.read}
          </button>
        )}
        {dismissible && !readOnly && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void update({ id, version, action: "dismiss", placement })
            }
          >
            {text.dismiss}
          </button>
        )}
      </VisibleAnnouncement>
    );
  }

  return (
    <>
      {status && <p role="status">{text[status]}</p>}
      {banners.map((row) => (
        <aside key={row.id} aria-label={text.banner}>
          {content(row, "banner", row.dismissible.banner)}
        </aside>
      ))}
      {notices.length > 0 && (
        <section aria-labelledby="customer-announcements">
          <h2 id="customer-announcements">{text.heading}</h2>
          {notices.map((row) => (
            <div key={row.id}>{content(row, "notification")}</div>
          ))}
        </section>
      )}
      {toasts.map((row) => (
        <aside key={row.id} role="status" aria-label={text.toast}>
          {content(row, "toast")}
        </aside>
      ))}
      {modal && (
        <ModalAnnouncement
          key={presentationKey(modal)}
          label={modal.title}
          close={() => setClosed((ids) => [...ids, presentationKey(modal)])}
        >
          {content(modal, "modal", modal.dismissible.modal)}
          <button
            type="button"
            onClick={() => setClosed((ids) => [...ids, presentationKey(modal)])}
          >
            {text.close}
          </button>
        </ModalAnnouncement>
      )}
    </>
  );
}
