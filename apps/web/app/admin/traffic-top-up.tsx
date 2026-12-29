"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  adminTrafficTopUpResultSchema,
  adminTrafficTopUpSchema,
} from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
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
const gigabyte = 1024 ** 3;

/**
 * Adds extra traffic to one site for the current month. One request id stands
 * for one intended top-up: pressing the button again after an unclear result
 * repeats the same request, which the server applies only once.
 */
export function TopUpDialog({
  accountId,
  site,
  onClose,
  onApplied,
}: {
  accountId: string;
  site: { id: string; name: string } | undefined;
  onClose: () => void;
  onApplied: () => void;
}) {
  const language = useLanguageValue();
  const text = useAdminText("customer");
  const requestId = useRef<string>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<
    | { kind: "invalid" | "failed" | "refused" }
    | { kind: "applied" | "replayed"; total: string }
  >();

  function finish() {
    requestId.current = undefined;
    setMessage(undefined);
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!site) return;
    const fields = new FormData(event.currentTarget);
    const bytes = Math.round(Number(fields.get("gigabytes")) * gigabyte);
    requestId.current ??= crypto.randomUUID();
    const input = adminTrafficTopUpSchema.safeParse({
      requestId: requestId.current,
      target: { scope: "site", accountId, siteId: site.id },
      bytes,
      reason: fields.get("reason"),
    });
    if (!input.success) {
      setMessage({ kind: "invalid" });
      return;
    }
    setBusy(true);
    setMessage(undefined);
    try {
      const { data, response } = await api.POST(
        "/api/v1/admin/traffic-top-ups",
        { body: input.data },
      );
      const result = adminTrafficTopUpResultSchema.safeParse(data);
      if (result.success) {
        const total = Number(result.data.totalTopUpBytes) / gigabyte;
        requestId.current = undefined;
        setMessage({
          kind: result.data.status,
          total: fill(text.gb, {
            value: new Intl.NumberFormat(language, {
              maximumFractionDigits: 1,
            }).format(total),
          }),
        });
        onApplied();
      } else {
        // A definite refusal never changed anything; anything else may have.
        if (response.status >= 400 && response.status < 500) {
          requestId.current = undefined;
          setMessage({ kind: "refused" });
        } else setMessage({ kind: "failed" });
      }
    } catch {
      setMessage({ kind: "failed" });
    } finally {
      setBusy(false);
    }
  }

  const done = message?.kind === "applied" || message?.kind === "replayed";
  return (
    <Dialog
      open={site !== undefined}
      onOpenChange={(open) => !open && finish()}
    >
      {site && (
        <DialogContent
          title={fill(text.topUpTitle, { site: site.name })}
          description={text.topUpHelp}
          closeLabel={text.close}
        >
          <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
            <Field label={text.topUpGb}>
              <Input
                name="gigabytes"
                type="number"
                min={0.001}
                max={1024}
                step="any"
                required
                disabled={done}
              />
            </Field>
            <Field label={text.topUpReason}>
              <Textarea
                name="reason"
                maxLength={500}
                required
                disabled={done}
              />
            </Field>
            {message && (
              <Notice
                tone={
                  message.kind === "applied" || message.kind === "replayed"
                    ? "info"
                    : "danger"
                }
              >
                {message.kind === "applied"
                  ? fill(text.topUpApplied, { total: message.total })
                  : message.kind === "replayed"
                    ? fill(text.topUpReplayed, { total: message.total })
                    : message.kind === "invalid"
                      ? text.topUpInvalid
                      : message.kind === "refused"
                        ? text.topUpRefused
                        : text.topUpFailed}
              </Notice>
            )}
            <DialogFooter>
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
