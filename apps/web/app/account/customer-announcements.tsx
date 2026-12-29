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
import { useLocale, useTranslations } from "next-intl";
import { createPanelApi } from "../../src/api-client";
import { Button } from "../../src/components/ui/button";
import { Card } from "../../src/components/ui/card";

const api = createPanelApi();
const endpoint = "/api/v1/account/announcements";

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
      className="m-auto w-[min(520px,calc(100vw-32px))] rounded-card border border-line bg-surface p-6 text-ink shadow-overlay backdrop:bg-ink/40"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>
  );
}

export function useAnnouncements({
  csrfToken,
  refresh,
  readOnly,
}: {
  csrfToken: string;
  refresh: number;
  readOnly: boolean;
}) {
  const language = useLocale();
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

  const close = (row: CustomerAnnouncement) =>
    setClosed((ids) => [...ids, presentationKey(row)]);
  return {
    status,
    busy,
    readOnly,
    banners,
    notices,
    toasts,
    modal,
    update,
    view,
    close,
    presentationKey,
  };
}

export type Announcements = ReturnType<typeof useAnnouncements>;

function Body({
  model,
  row,
  placement,
  dismissible = true,
}: {
  model: Announcements;
  row: CustomerAnnouncement;
  placement: AnnouncementPlacement;
  dismissible?: boolean;
}) {
  const t = useTranslations("notifications.announcements");
  const { id, version } = row;
  const { busy, readOnly, update, view, close } = model;
  return (
    <VisibleAnnouncement onView={() => view(row)}>
      <p className="text-small font-semibold text-muted">
        {t.has(`severity.${row.severity}`)
          ? t(`severity.${row.severity}`)
          : t("severity.informational")}
      </p>
      <h3>{row.title}</h3>
      <p className="whitespace-pre-wrap">{row.body}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!row.readAt && !readOnly && (
          <Button
            disabled={busy}
            onClick={() => {
              if (placement === "modal" || placement === "toast") close(row);
              void update({ id, version, action: "read" });
            }}
          >
            {t("read")}
          </Button>
        )}
        {dismissible && !readOnly && (
          <Button
            variant="quiet"
            disabled={busy}
            onClick={() =>
              void update({ id, version, action: "dismiss", placement })
            }
          >
            {t("dismiss")}
          </Button>
        )}
      </div>
    </VisibleAnnouncement>
  );
}

/** Banners (above the page), toasts and the modal: shown on every page. */
export function AnnouncementBanners({ model }: { model: Announcements }) {
  const t = useTranslations("notifications.announcements");
  return (
    <>
      {model.status && <p role="status">{t(model.status)}</p>}
      {model.banners.map((row) => (
        <aside
          key={row.id}
          aria-label={t("banner")}
          className="rounded-card border border-line bg-soft p-4"
        >
          <Body
            model={model}
            row={row}
            placement="banner"
            dismissible={row.dismissible.banner}
          />
        </aside>
      ))}
    </>
  );
}

export function AnnouncementOverlays({ model }: { model: Announcements }) {
  const t = useTranslations("notifications.announcements");
  const { modal } = model;
  return (
    <>
      {model.toasts.map((row) => (
        <aside
          key={row.id}
          role="status"
          aria-label={t("toast")}
          className="rounded-card border border-line bg-soft p-4"
        >
          <Body model={model} row={row} placement="toast" />
        </aside>
      ))}
      {modal && (
        <ModalAnnouncement
          key={model.presentationKey(modal)}
          label={modal.title}
          close={() => model.close(modal)}
        >
          <Body
            model={model}
            row={modal}
            placement="modal"
            dismissible={modal.dismissible.modal}
          />
          <Button className="mt-2" onClick={() => model.close(modal)}>
            {t("close")}
          </Button>
        </ModalAnnouncement>
      )}
    </>
  );
}

/** The notification placement: the list on the notifications page. */
export function AnnouncementNotices({ model }: { model: Announcements }) {
  const t = useTranslations("notifications.announcements");
  if (model.notices.length === 0) return null;
  return (
    <section
      className="flex flex-col gap-3"
      aria-labelledby="customer-announcements"
    >
      <h2 id="customer-announcements" className="text-h3">
        {t("heading")}
      </h2>
      {model.notices.map((row) => (
        <Card padded key={row.id}>
          <Body model={model} row={row} placement="notification" />
        </Card>
      ))}
    </section>
  );
}

/**
 * All placements in one place, with its own request. Kept for the old account
 * page; the customer frame uses the pieces above instead.
 */
export function CustomerAnnouncements(props: {
  language?: "en" | "tr";
  csrfToken: string;
  refresh: number;
  readOnly: boolean;
}) {
  const model = useAnnouncements(props);
  return (
    <>
      <AnnouncementBanners model={model} />
      <AnnouncementNotices model={model} />
      <AnnouncementOverlays model={model} />
    </>
  );
}
