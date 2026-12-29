"use client";

import { AdminPage } from "../admin-page";
import { AuditLog } from "../audit-log";

export default function AdminAuditPage() {
  return (
    <AdminPage section="audit">
      <AuditLog />
    </AdminPage>
  );
}
