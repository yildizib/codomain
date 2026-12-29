"use client";

import { PageHeader } from "../../../src/components/ui/page-header";
import { AdminPage } from "../admin-page";
import { Limits } from "../limits";
import { NotificationRetention } from "../notification-retention";
import { useAdminText } from "../use-admin-text";

export default function AdminLimitsPage() {
  const text = useAdminText("limits");
  return (
    <AdminPage section="limits">
      <PageHeader title={text.pageTitle} description={text.description} />
      <Limits />
      <NotificationRetention />
    </AdminPage>
  );
}
