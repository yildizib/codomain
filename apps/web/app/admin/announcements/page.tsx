"use client";

import { AdminPage } from "../admin-page";
import { AnnouncementDrafts } from "../announcement-drafts";

export default function AdminAnnouncementsPage() {
  return (
    <AdminPage section="announcements">
      <AnnouncementDrafts />
    </AdminPage>
  );
}
