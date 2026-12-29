"use client";

import { useTranslations } from "next-intl";
import { CustomerFrame } from "../../../src/components/shell/customer-frame";
import { PageHeader } from "../../../src/components/ui/page-header";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../../src/components/ui/tabs";
import { CustomerActivity } from "../customer-activity";
import { CustomerAnnouncements } from "../customer-announcements";
import { CustomerNotifications } from "../customer-notifications";
import { isReadOnly, usePrivacyStatus } from "../settings/privacy-status";
import { useLiveRefresh } from "./use-live-refresh";

function NotificationsScreen({ csrfToken }: { csrfToken: string }) {
  const t = useTranslations("notifications");
  const refresh = useLiveRefresh();
  const [status] = usePrivacyStatus();
  const readOnly = isReadOnly(status);
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title={t("title")} />
      <Tabs defaultValue="notifications">
        <TabsList label={t("sections")}>
          <TabsTrigger value="notifications">
            {t("tabs.notifications")}
          </TabsTrigger>
          <TabsTrigger value="activity">{t("tabs.activity")}</TabsTrigger>
        </TabsList>
        <TabsContent value="notifications" className="flex flex-col gap-6">
          <CustomerAnnouncements
            csrfToken={csrfToken}
            refresh={refresh}
            readOnly={readOnly}
          />
          <CustomerNotifications
            csrfToken={csrfToken}
            refresh={refresh}
            readOnly={readOnly}
          />
        </TabsContent>
        <TabsContent value="activity">
          <CustomerActivity refresh={refresh} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <CustomerFrame section="notifications">
      {({ csrfToken }) => <NotificationsScreen csrfToken={csrfToken} />}
    </CustomerFrame>
  );
}
