"use client";

import type { McpCredentialCommand } from "@codomain/contracts/mcp-credentials";
import { Copy, Download } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPanelApi } from "../../../src/api-client";
import { Button } from "../../../src/components/ui/button";
import { Card } from "../../../src/components/ui/card";
import { Field } from "../../../src/components/ui/field";
import { IconButton } from "../../../src/components/ui/icon-button";
import { Input } from "../../../src/components/ui/input";
import { List, ListRow } from "../../../src/components/ui/list";
import { Notice } from "../../../src/components/ui/notice";
import { PageHeader } from "../../../src/components/ui/page-header";
import { Select } from "../../../src/components/ui/select";
import { IssuedKey } from "./issued-key";
import { KeyList } from "./key-list";
import { McpOperationHistory } from "./operations";
import { renderSetupPrompt } from "./setup-prompt";

const api = createPanelApi();
type CredentialList = NonNullable<
  Awaited<ReturnType<typeof loadCredentials>>["data"]
>;

function loadCredentials(signal?: AbortSignal) {
  return api.GET("/api/v1/account/mcp-credentials", signal ? { signal } : {});
}

const lifetimes = ["7", "30", "90", "365", "never"] as const;
const dayCount = (duration: FormDataEntryValue | null) =>
  duration === "never"
    ? null
    : duration === "7"
      ? 7
      : duration === "30"
        ? 30
        : duration === "365"
          ? 365
          : 90;

export default function AssistantCredentialsPage() {
  const t = useTranslations("assistants");
  const language = useLocale() === "tr" ? "tr" : "en";
  const [rows, setRows] = useState<CredentialList>([]);
  const [loaded, setLoaded] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState<
    "secret" | "replay" | "changed" | "limit"
  >();
  const [secret, setSecret] = useState<string>();
  const [endpoint, setEndpoint] = useState<string>();
  const [limit, setLimit] = useState<number>();
  const [guideStatus, setGuideStatus] = useState<"copied" | "failed">();
  const pending = useRef<{ input: string; key: string } | undefined>(undefined);
  const focusConnect = () =>
    document.getElementById("connect-assistant")?.focus();

  useEffect(() => {
    const controller = new AbortController();
    void loadCredentials(controller.signal)
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setLoaded(true);
        setLoadFailed(!data);
        if (data) setRows(data);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setLoaded(true);
        setLoadFailed(true);
      });
    return () => controller.abort();
  }, [refresh]);

  const reload = () => setRefresh((value) => value + 1);

  async function submit(command: McpCredentialCommand) {
    setBusy(true);
    setFailed(false);
    setStatus(undefined);
    setSecret(undefined);
    setEndpoint(undefined);
    try {
      const { data: session } = await api.GET("/api/v1/account/session");
      if (!session?.verified) {
        setFailed(true);
        return;
      }
      const input = JSON.stringify(command);
      if (pending.current?.input !== input)
        pending.current = { input, key: crypto.randomUUID() };
      const { data, response } = await api.POST(
        "/api/v1/account/mcp-credentials",
        {
          params: { header: { "Idempotency-Key": pending.current.key } },
          headers: { "X-CSRF-Token": session.csrfToken },
          body: command,
        },
      );
      if (data || response.status < 500) pending.current = undefined;
      switch (data?.status) {
        case "issued":
          setSecret(data.secret);
          setEndpoint(data.endpoint);
          setStatus(data.secret ? "secret" : "replay");
          setCreating(false);
          reload();
          break;
        case "changed":
          setStatus("changed");
          reload();
          break;
        case "limit":
          setLimit(data.limit);
          setStatus("limit");
          break;
        default:
          setFailed(true);
          reload();
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const prompt =
    secret && endpoint
      ? renderSetupPrompt(language, endpoint, secret)
      : undefined;

  function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit({
      action: "issue",
      name: String(form.get("name") ?? ""),
      days: dayCount(form.get("duration")),
    });
  }

  async function guideText() {
    const response = await fetch("/mcp.md");
    if (!response.ok) throw new Error("guide");
    return response.text();
  }

  async function copyGuide() {
    try {
      await navigator.clipboard.writeText(await guideText());
      setGuideStatus("copied");
    } catch {
      setGuideStatus("failed");
    }
  }

  async function downloadGuide() {
    try {
      const url = URL.createObjectURL(
        new Blob([await guideText()], { type: "text/markdown" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "codomain-mcp.md";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setGuideStatus("failed");
    }
  }

  const active = rows.filter((row) => row.state === "active").length;

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title={t("title")}
        description={t("description")}
        action={
          <Button
            id="connect-assistant"
            variant="primary"
            onClick={() => setCreating(true)}
          >
            {t("connect")}
          </Button>
        }
      />
      {failed && <Notice tone="danger">{t("status.failed")}</Notice>}
      {status === "changed" && (
        <Notice tone="info">{t("status.changed")}</Notice>
      )}
      {status === "limit" && (
        <Notice tone="danger">
          {t("status.limit", { limit: limit ?? 0 })}
        </Notice>
      )}
      {status === "replay" && <Notice tone="info">{t("issued.replay")}</Notice>}
      {secret && endpoint && prompt && (
        <IssuedKey
          secret={secret}
          endpoint={endpoint}
          prompt={prompt}
          onDone={() => {
            setSecret(undefined);
            setEndpoint(undefined);
            setStatus(undefined);
            focusConnect();
          }}
        />
      )}
      {creating && (
        <Card padded>
          <form
            className="flex max-w-[520px] flex-col gap-4"
            onSubmit={issue}
            aria-labelledby="create-key-title"
          >
            <h2 id="create-key-title">{t("form.title")}</h2>
            <Field label={t("form.name")}>
              <Input name="name" required maxLength={100} autoFocus />
            </Field>
            <Field label={t("form.duration")}>
              <Select name="duration" defaultValue="90">
                {lifetimes.map((value) => (
                  <option key={value} value={value}>
                    {value === "never"
                      ? t("form.never")
                      : value === "365"
                        ? t("form.year")
                        : t("form.days", { days: value })}
                  </option>
                ))}
              </Select>
            </Field>
            <Notice tone="info">{t("form.access")}</Notice>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" variant="primary" disabled={busy}>
                {t("form.create")}
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setCreating(false);
                  focusConnect();
                }}
              >
                {t("form.cancel")}
              </Button>
            </div>
          </form>
        </Card>
      )}
      <section className="flex flex-col gap-3" aria-labelledby="keys-title">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="keys-title">{t("keys.title")}</h2>
          {loaded && (
            <p className="text-small text-muted">
              {t("keys.count", { count: active })}
            </p>
          )}
        </div>
        {!loaded && <p role="status">{t("keys.loading")}</p>}
        {loadFailed && (
          <Notice tone="danger">
            {t("keys.failed")}{" "}
            <Button
              variant="link"
              onClick={() => {
                setLoadFailed(false);
                reload();
              }}
            >
              {t("keys.refresh")}
            </Button>
          </Notice>
        )}
        {loaded && !loadFailed && rows.length === 0 && (
          <Card padded>
            <p className="font-semibold">{t("keys.empty")}</p>
            <p className="text-small text-muted">{t("keys.emptyHint")}</p>
          </Card>
        )}
        {rows.length > 0 && (
          <>
            <KeyList rows={rows} busy={busy} onCommand={submit} />
            <p className="text-small text-muted">{t("keys.hint")}</p>
          </>
        )}
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="guides-title">
        <h2 id="guides-title">{t("guides.title")}</h2>
        <List>
          <ListRow className="flex-wrap justify-between">
            <div className="min-w-[200px] flex-1">
              <h3 className="text-[15px]">{t("guides.assistantTitle")}</h3>
              <p className="text-small text-muted">
                {t("guides.assistantDescription")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button asChild>
                <a href="/mcp.md" target="_blank" rel="noreferrer">
                  {t("guides.open")}
                </a>
              </Button>
              <IconButton
                label={t("guides.copy")}
                onClick={() => void copyGuide()}
              >
                <Copy aria-hidden="true" />
              </IconButton>
              <IconButton
                label={t("guides.download")}
                onClick={() => void downloadGuide()}
              >
                <Download aria-hidden="true" />
              </IconButton>
            </div>
          </ListRow>
        </List>
        {guideStatus && (
          <p role="status" className="text-small text-muted">
            {guideStatus === "copied"
              ? t("guides.copied")
              : t("guides.copyFailed")}
          </p>
        )}
      </section>
      <McpOperationHistory />
    </div>
  );
}
