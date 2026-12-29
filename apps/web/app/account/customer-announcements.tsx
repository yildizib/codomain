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

export function CustomerAnnouncements({
  csrfToken,
  refresh,
  readOnly,
}: {
  language?: "en" | "tr";
  csrfToken: string;
  refresh: number;
  readOnly: boolean;
}) {
  const t = useTranslations("notifications.announcements");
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

  function content(
    row: CustomerAnnouncement,
    placement: AnnouncementPlacement,
    dismissible = true,
  ) {
    const { id, version } = row;
    return (
      <VisibleAnnouncement onView={() => view(row)}>
        <p className="text-small font-semibold text-muted">
          {t(`severity.${row.severity}`)}
        </p>
        <h3>{row.title}</h3>
        <p className="whitespace-pre-wrap">{row.body}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {!row.readAt && !readOnly && (
            <Button
              disabled={busy}
              onClick={() => {
                if (placement === "modal" || placement === "toast")
                  setClosed((ids) => [...ids, presentationKey(row)]);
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

  return (
    <>
      {status && <p role="status">{t(status)}</p>}
      {banners.map((row) => (
        <aside
          key={row.id}
          aria-label={t("banner")}
          className="rounded-card border border-line bg-soft p-4"
        >
          {content(row, "banner", row.dismissible.banner)}
        </aside>
      ))}
      {notices.length > 0 && (
        <section
          className="flex flex-col gap-3"
          aria-labelledby="customer-announcements"
        >
          <h2 id="customer-announcements">{t("heading")}</h2>
          {notices.map((row) => (
            <Card padded key={row.id}>
              {content(row, "notification")}
            </Card>
          ))}
        </section>
      )}
      {toasts.map((row) => (
        <aside
          key={row.id}
          role="status"
          aria-label={t("toast")}
          className="rounded-card border border-line bg-soft p-4"
        >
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
          <Button
            className="mt-2"
            onClick={() => setClosed((ids) => [...ids, presentationKey(modal)])}
          >
            {t("close")}
          </Button>
        </ModalAnnouncement>
      )}
    </>
  );
}
