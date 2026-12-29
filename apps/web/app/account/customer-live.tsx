"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import {
  AnnouncementBanners,
  AnnouncementOverlays,
  useAnnouncements,
  type Announcements,
} from "./customer-announcements";
import {
  InboxToast,
  useInbox,
  type InboxModel,
} from "./customer-notifications";
import { isReadOnly, usePrivacyStatus } from "./settings/privacy-status";
import { useLiveRefresh } from "./use-live-refresh";

type Live = {
  /** Grows whenever the server reports a change. */
  refresh: number;
  readOnly: boolean;
  announcements: Announcements;
  inbox: InboxModel;
};
const LiveContext = createContext<Live | undefined>(undefined);

/** What the customer frame loaded once for every page (see CustomerLive). */
export function useCustomerLive(): Live {
  const live = useContext(LiveContext);
  if (!live) throw new Error("useCustomerLive needs a CustomerFrame above it.");
  return live;
}

/**
 * Loads announcements, the inbox and the privacy status once, and shows what
 * belongs on every page: banners above the content, the new-notification
 * message, toasts and the modal. Pages read the same data with
 * `useCustomerLive()`, so nothing is requested twice.
 */
export function CustomerLive({
  csrfToken,
  onUnread,
  children,
}: {
  csrfToken: string;
  /** Tells the shell the unread count; 0 when this customer leaves. */
  onUnread: (count: number) => void;
  children: ReactNode;
}) {
  const refresh = useLiveRefresh();
  const [status] = usePrivacyStatus();
  const readOnly = isReadOnly(status);
  const announcements = useAnnouncements({ csrfToken, refresh, readOnly });
  const inbox = useInbox({ csrfToken, refresh });
  const unread = inbox.inbox?.unread;
  useEffect(() => {
    if (unread !== undefined) onUnread(unread);
  }, [unread, onUnread]);
  useEffect(() => () => onUnread(0), [onUnread]);
  return (
    <LiveContext.Provider value={{ refresh, readOnly, announcements, inbox }}>
      <AnnouncementBanners model={announcements} />
      <InboxToast model={inbox} />
      {children}
      <AnnouncementOverlays model={announcements} />
    </LiveContext.Provider>
  );
}
