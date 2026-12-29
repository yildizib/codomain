"use client";

import { useState, type FormEvent } from "react";
import {
  adminTrafficTopUpMaxBytes,
  adminTrafficTopUpResultSchema,
  adminTrafficTopUpSchema,
} from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { formatBytes } from "../../src/format-bytes";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../src/components/ui/dialog";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Notice } from "../../src/components/ui/notice";
import { Textarea } from "../../src/components/ui/textarea";
import { fill, useAdminText } from "./use-admin-text";

const api = createPanelApi();
const gigabyte = 1e9;
/** Answers about the request itself, not about the session or the load. */
const refusals = [400, 404, 409, 422];

/** What was sent for one site, kept until the server has answered clearly. */
export type PendingTopUp = {
  requestId: string;
  bytes: number;
  reason: string;
  unclear: boolean;
  /** The server refused to repeat it, so repeating cannot settle it. */
  refused?: boolean;
};
export type PendingTopUps = Map<string, PendingTopUp>;

/**
 * Adds extra traffic to one site for the current month. One request id stands
 * for one intended top-up. After an unclear result the whole input is kept and
 * locked, and the button repeats exactly that request, which the server applies
 * only once. A clear refusal of a first attempt frees the form again; when a
 * repeat is refused, the administrator checks the audit log and then discards
 * the request on purpose.
 */
export function TopUpDialog({
  accountId,
  site,
  pending,
  onClose,
  onApplied,
}: {
  accountId: string;
  site: { id: string; name: string } | undefined;
  pending: PendingTopUps;
  onClose: () => void;
  onApplied: () => void;
}) {
  const language = useLanguageValue();
  const text = useAdminText("customer");
  const [busy, setBusy] = useState(false);
  /** Grows to start again with empty fields. */
  const [form, setForm] = useState(0);
  const [message, setMessage] = useState<
    | { kind: "invalid" | "failed" | "refused" | "stuck" }
    | { kind: "applied" | "replayed"; total: string; month: string }
  >();
  const held = site ? pending.get(site.id) : undefined;

  function finish() {
    setMessage(undefined);
    onClose();
  }

  function discard() {
    if (!site) return;
    pending.delete(site.id);
    setMessage(undefined);
    setForm((value) => value + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!site) return;
    let entry = held;
    if (!entry) {
      const fields = new FormData(event.currentTarget);
      entry = {
        requestId: crypto.randomUUID(),
        bytes: Math.round(Number(fields.get("gigabytes")) * gigabyte),
        reason: String(fields.get("reason") ?? ""),
        unclear: false,
      };
    }
    const input = adminTrafficTopUpSchema.safeParse({
      requestId: entry.requestId,
      target: { scope: "site", accountId, siteId: site.id },
      bytes: entry.bytes,
      reason: entry.reason,
    });
    if (!input.success) {
      setMessage({ kind: "invalid" });
      return;
    }
    pending.set(site.id, entry);
    setBusy(true);
    setMessage(undefined);
    try {
      const { data, response } = await api.POST(
        "/api/v1/admin/traffic-top-ups",
        { body: input.data },
      );
      const result = adminTrafficTopUpResultSchema.safeParse(data);
      if (result.success) {
        pending.delete(site.id);
        setMessage({
          kind: result.data.status,
          total: formatBytes(result.data.totalTopUpBytes, language),
          month: result.data.month,
        });
        onApplied();
      } else if (
        !entry.unclear &&
        response.status >= 400 &&
        response.status < 500
      ) {
        // A clear refusal of a first attempt changed nothing.
        pending.delete(site.id);
        setMessage({ kind: "refused" });
      } else if (entry.unclear && refusals.includes(response.status)) {
        pending.set(site.id, { ...entry, refused: true });
        setMessage({ kind: "stuck" });
      } else {
        // Anything else may have been applied: keep the exact input.
        pending.set(site.id, { ...entry, unclear: true });
        setMessage({ kind: "failed" });
      }
    } catch {
      pending.set(site.id, { ...entry, unclear: true });
      setMessage({ kind: "failed" });
    } finally {
      setBusy(false);
    }
  }

  const shown =
    message ??
    (held?.unclear
      ? { kind: held.refused ? ("stuck" as const) : ("failed" as const) }
      : undefined);
  const done = message?.kind === "applied" || message?.kind === "replayed";
  return (
    <Dialog
      open={site !== undefined}
      onOpenChange={(open) => !open && !busy && finish()}
    >
      {site && (
        <DialogContent
          title={fill(text.topUpTitle, { site: site.name })}
          description={text.topUpHelp}
          closeLabel={text.close}
        >
          <form
            key={form}
            className="grid gap-4"
            onSubmit={(event) => void submit(event)}
          >
            <Field label={text.topUpGb}>
              <Input
                name="gigabytes"
                type="number"
                min={0.001}
                max={adminTrafficTopUpMaxBytes / gigabyte}
                step="any"
                required
                disabled={done || held !== undefined}
                defaultValue={held ? held.bytes / gigabyte : undefined}
              />
            </Field>
            <Field label={text.topUpReason}>
              <Textarea
                name="reason"
                maxLength={500}
                required
                disabled={done || held !== undefined}
                defaultValue={held?.reason}
              />
            </Field>
            {shown && (
              <Notice
                tone={
                  shown.kind === "applied" || shown.kind === "replayed"
                    ? "info"
                    : "danger"
                }
              >
                {shown.kind === "applied"
                  ? fill(text.topUpApplied, { total: shown.total })
                  : shown.kind === "replayed"
                    ? fill(text.topUpReplayed, {
                        month: shown.month,
                        total: shown.total,
                      })
                    : shown.kind === "invalid"
                      ? text.topUpInvalid
                      : shown.kind === "refused"
                        ? text.topUpRefused
                        : shown.kind === "stuck"
                          ? text.topUpStuck
                          : text.topUpFailed}
              </Notice>
            )}
            <DialogFooter>
              {held?.refused && (
                <Button type="button" disabled={busy} onClick={discard}>
                  {text.topUpDiscard}
                </Button>
              )}
              {done ? (
                <Button type="button" variant="primary" onClick={finish}>
                  {text.close}
                </Button>
              ) : (
                <Button type="submit" variant="primary" disabled={busy}>
                  {text.topUpSubmit}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}
