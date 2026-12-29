"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { auditActionName } from "./audit-action";
import { adminAuditSchema } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { EmptyState } from "../../src/components/ui/empty-state";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";
import { PageHeader } from "../../src/components/ui/page-header";
import { StatusMark } from "../../src/components/ui/status-mark";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();
type Entries = ReturnType<typeof adminAuditSchema.parse>["entries"];

/** The administrator audit log with its codes translated. */
export function AuditLog() {
  const language = useLanguageValue();
  const text = useAdminText("audit");
  const [action, setAction] = useState("");
  const [entries, setEntries] = useState<Entries>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);

  const latest = useRef(0);

  // Only the newest request may change the list.
  const load = useCallback(
    async (next: string | undefined, replace: boolean) => {
      const turn = ++latest.current;
      setBusy(true);
      setFailed(false);
      if (replace) setCursor(null);
      try {
        const query: { limit: number; action?: string; cursor?: string } = {
          limit: 25,
          ...(action && { action }),
          ...(next && { cursor: next }),
        };
        const { data } = await api.GET("/api/v1/admin/audit", {
          params: { query },
        });
        if (turn !== latest.current) return;
        const parsed = adminAuditSchema.safeParse(data);
        if (!parsed.success) {
          setFailed(true);
          return;
        }
        setEntries((current) =>
          replace || !current
            ? parsed.data.entries
            : [...current, ...parsed.data.entries],
        );
        setCursor(parsed.data.nextCursor);
      } catch {
        if (turn === latest.current) setFailed(true);
      } finally {
        if (turn === latest.current) setBusy(false);
      }
    },
    [action],
  );
  useEffect(() => {
    void load(undefined, true);
  }, [load]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAction(
      String(new FormData(event.currentTarget).get("action") ?? "").trim(),
    );
  }
  const time = new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <>
      <PageHeader title={text.title} description={text.description} />
      <form
        className="grid gap-3 desk:grid-cols-[1fr_auto_auto] desk:items-end"
        onSubmit={filter}
      >
        <Field label={text.filter} hint={text.filterHint}>
          <Input
            name="action"
            autoComplete="off"
            pattern="[a-z0-9][a-z0-9._\-]*"
          />
        </Field>
        <Button type="submit" variant="primary">
          {text.apply}
        </Button>
        {action && (
          <Button
            type="button"
            variant="quiet"
            onClick={(event) => {
              event.currentTarget.form?.reset();
              setAction("");
            }}
          >
            {text.clear}
          </Button>
        )}
      </form>
      {failed && (
        <Notice
          tone="danger"
          action={
            <Button onClick={() => void load(undefined, true)}>
              {text.retry}
            </Button>
          }
        >
          {text.failed}
        </Notice>
      )}
      {entries && entries.length > 0 && (
        <List>
          {entries.map((entry) => (
            <ListRow key={entry.id} className="items-start">
              <div className="grid min-w-0 flex-1 gap-1">
                <p className="font-semibold">
                  {auditActionName(entry.action, text) ?? (
                    <code>{entry.action}</code>
                  )}
                </p>
                <p className="text-small text-muted">
                  <time dateTime={entry.occurredAt}>
                    {time.format(new Date(entry.occurredAt))}
                  </time>{" "}
                  · {entry.actor}
                  {entry.target && ` · ${text.scopes[entry.target.scope]}`}
                </p>
                {entry.reason && (
                  <p className="text-small">
                    {text.reason}: {entry.reason}
                  </p>
                )}
                {(entry.previous !== null || entry.next !== null) && (
                  <p className="text-small text-muted">
                    {text.previous}: {entry.previous ?? "—"} · {text.next}:{" "}
                    {entry.next ?? "—"}
                  </p>
                )}
              </div>
              <StatusMark
                kind={entry.outcome === "succeeded" ? "active" : "error"}
              >
                {text.outcomes[entry.outcome]}
              </StatusMark>
            </ListRow>
          ))}
        </List>
      )}
      {entries?.length === 0 && !busy && (
        <EmptyState title={action ? text.emptyFiltered : text.empty} />
      )}
      {busy && <p role="status">{text.loading}</p>}
      {cursor && !busy && (
        <Button onClick={() => void load(cursor, false)}>{text.more}</Button>
      )}
    </>
  );
}
