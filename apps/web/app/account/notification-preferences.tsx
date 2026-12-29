"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { NotificationPreferenceChange } from "@codomain/contracts/notifications";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../src/components/ui/table";

const api = createPanelApi();
const endpoint = "/api/v1/account/notification-preferences";
const loadPreferences = (signal: AbortSignal) => api.GET(endpoint, { signal });
type Preferences = NonNullable<
  Awaited<ReturnType<typeof loadPreferences>>["data"]
>;
type PreferenceType = Preferences[number]["type"];

export function NotificationPreferences({
  csrfToken,
}: {
  language?: string;
  csrfToken: string;
}) {
  const t = useTranslations("settings.preferences");
  const [preferences, setPreferences] = useState<Preferences | null>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    const receive = (value: Preferences | null) => {
      if (!request.signal.aborted) setPreferences(value);
    };
    void loadPreferences(request.signal).then(
      ({ data }) => receive(data ?? null),
      () => receive(null),
    );
    return () => request.abort();
  }, []);

  async function save(change: NotificationPreferenceChange) {
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await api.POST(endpoint, {
        body: change,
        headers: { "X-CSRF-Token": csrfToken },
      });
      if (data) setPreferences(data);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const types = preferences
    ? [...new Set(preferences.map((entry) => entry.type))]
    : [];
  const find = (type: PreferenceType, channel: "email" | "dashboard") =>
    preferences?.find(
      (entry) => entry.type === type && entry.channel === channel,
    );

  return (
    <section
      aria-labelledby="notification-preferences"
      className="flex flex-col gap-3"
    >
      <h2 id="notification-preferences" className="text-h3">
        {t("title")}
      </h2>
      <p className="text-small text-muted">{t("hint")}</p>
      {preferences === undefined && <p role="status">{t("loading")}</p>}
      {preferences === null && <Notice tone="danger">{t("failed")}</Notice>}
      {failed && <Notice tone="danger">{t("saveFailed")}</Notice>}
      {preferences && (
        <Table className="min-w-0">
          <TableHeader>
            <TableRow>
              <TableHead>{t("topic")}</TableHead>
              <TableHead>{t("email")}</TableHead>
              <TableHead>{t("dashboard")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {types.map((type) => (
              <TableRow key={type}>
                <TableCell>{t(`type.${type}`)}</TableCell>
                {(["email", "dashboard"] as const).map((channel) => {
                  const entry = find(type, channel);
                  if (!entry) {
                    return (
                      <TableCell key={channel}>
                        <span aria-label={t("none")}>–</span>
                      </TableCell>
                    );
                  }
                  const label = t("cell", {
                    topic: t(`type.${type}`),
                    channel: t(channel),
                  });
                  return (
                    <TableCell key={channel}>
                      <label className="flex min-h-11 items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-5 accent-primary"
                          aria-label={
                            entry.required
                              ? `${label} (${t("required")})`
                              : label
                          }
                          checked={entry.enabled}
                          disabled={busy || entry.required}
                          onChange={(event) =>
                            void save({
                              type,
                              channel,
                              enabled: event.currentTarget.checked,
                            })
                          }
                        />
                        {entry.required && (
                          <span className="text-small text-muted">
                            {t("required")}
                          </span>
                        )}
                      </label>
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
