"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import type {
  OwnerActionChallenge,
  OwnerExport,
} from "@codomain/contracts/privacy";
import { createPanelApi } from "../../src/api-client";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";

const api = createPanelApi();

export function OwnerExports({
  csrfToken,
}: {
  language?: string;
  csrfToken: string;
}) {
  const t = useTranslations("settings.exports");
  const format = useFormatter();
  const when = (value: string) =>
    format.dateTime(new Date(value), {
      dateStyle: "medium",
      timeStyle: "short",
    });
  const [entries, setEntries] = useState<OwnerExport[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [challenge, setChallenge] = useState<OwnerActionChallenge>();
  const [notice, setNotice] = useState<
    "sent" | "expiredCode" | "unavailable" | "cooldown"
  >();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        const { data } = await api.GET("/api/v1/account/privacy/exports", {
          signal: request.signal,
        });
        if (request.signal.aborted) return;
        if (!data) {
          setNotice("unavailable");
          return;
        }
        setEntries(data);
        if (
          data.some(({ status }) => status === "queued" || status === "ready")
        )
          timer = window.setTimeout(() => void load(), 5_000);
      } catch {
        if (!request.signal.aborted) setNotice("unavailable");
      }
    }
    void load();
    return () => {
      request.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [refresh]);
  useEffect(() => {
    if (!challenge) return;
    const timer = window.setTimeout(
      () => {
        setChallenge(undefined);
        setNotice("expiredCode");
      },
      Math.max(0, Date.parse(challenge.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [challenge]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const params = { header: { "X-CSRF-Token": csrfToken } };
    setBusy(true);
    setNotice(undefined);
    try {
      if (challenge) {
        const code = String(new FormData(form).get("code") ?? "");
        const result = await api.POST(
          "/api/v1/account/privacy/exports/confirm",
          {
            params,
            body: { id: challenge.id, code },
          },
        );
        if (!result.data) {
          setNotice(
            result.response.status === 429 ? "cooldown" : "unavailable",
          );
          return;
        }
        form.reset();
        setChallenge(undefined);
        setRefresh((version) => version + 1);
      } else {
        const result = await api.POST("/api/v1/account/privacy/exports/begin", {
          params,
          body: {},
        });
        if (!result.data) {
          setNotice(
            result.response.status === 429 ? "cooldown" : "unavailable",
          );
          return;
        }
        setChallenge(result.data);
        setNotice("sent");
      }
    } catch {
      setNotice("unavailable");
    } finally {
      setBusy(false);
    }
  }

  const preparing = entries.some(({ status }) => status === "queued");
  return (
    <section aria-labelledby="owner-exports" className="flex flex-col gap-3">
      <h2 id="owner-exports" className="text-h3">
        {t("title")}
      </h2>
      <p className="text-small text-muted">{t("description")}</p>
      <form
        onSubmit={(event) => void submit(event)}
        className="flex flex-col items-start gap-3"
      >
        {challenge && (
          <Field label={t("code")}>
            <Input
              name="code"
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              required
            />
          </Field>
        )}
        <Button type="submit" variant="primary" disabled={busy}>
          {challenge ? t("confirm") : t("request")}
        </Button>
      </form>
      {notice && (
        <Notice tone={notice === "sent" ? "info" : "danger"}>
          {t(notice)}
        </Notice>
      )}
      {preparing && <Notice tone="info">{t("preparing")}</Notice>}
      {entries.length > 0 && (
        <List>
          {entries.map(({ id, requestedAt, status, expiresAt }) => (
            <ListRow key={id}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{t(`status.${status}`)}</p>
                <p className="text-small text-muted">
                  <time dateTime={requestedAt}>
                    {t("requested", { date: when(requestedAt) })}
                  </time>
                  {status === "ready" && expiresAt && (
                    <>
                      {" · "}
                      <time dateTime={expiresAt}>
                        {t("until", { date: when(expiresAt) })}
                      </time>
                    </>
                  )}
                </p>
              </div>
              {status === "ready" && expiresAt && (
                <Button asChild>
                  <a
                    href={`/api/v1/account/privacy/exports/${id}/download`}
                    download
                  >
                    {t("download")}
                  </a>
                </Button>
              )}
            </ListRow>
          ))}
        </List>
      )}
    </section>
  );
}
