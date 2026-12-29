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
import { AnnouncementNotices } from "../customer-announcements";
import { useCustomerLive } from "../customer-live";
import { InboxList } from "../customer-notifications";

function NotificationsScreen() {
  const t = useTranslations("notifications");
  const { refresh, readOnly, announcements, inbox } = useCustomerLive();
  return (
    <>
      <PageHeader title={t("title")} />
      <Tabs defaultValue="notifications">
        <TabsList label={t("sections")}>
          <TabsTrigger value="notifications">
            {t("tabs.notifications")}
          </TabsTrigger>
          <TabsTrigger value="activity">{t("tabs.activity")}</TabsTrigger>
        </TabsList>
        <TabsContent value="notifications" className="flex flex-col gap-6">
          <AnnouncementNotices model={announcements} />
          <InboxList model={inbox} readOnly={readOnly} />
        </TabsContent>
        <TabsContent value="activity">
          <CustomerActivity refresh={refresh} />
        </TabsContent>
      </Tabs>
    </>
  );
}

export default function NotificationsPage() {
  return (
    <CustomerFrame section="notifications">
      {() => <NotificationsScreen />}
    </CustomerFrame>
  );
}
