"use client";

import { useState, type FormEvent } from "react";
import { adminLimitSchema, type AdminLimit } from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { Button } from "../../src/components/ui/button";
import { Checkbox } from "../../src/components/ui/checkbox";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Textarea } from "../../src/components/ui/textarea";
import { Select } from "../../src/components/ui/select";
import { AdminSection } from "./admin-section";
import { fill, useAdminText } from "./use-admin-text";

const api = createPanelApi();
type Resource = AdminLimit["resource"];

// The order of the design's table; every resource the API accepts is listed.
const order: Resource[] = [
  "site-slots",
  "versions-per-site",
  "account-storage-bytes",
  "monthly-site-traffic-bytes",
  "upload-file-bytes",
  "upload-batch-bytes",
  "upload-files-per-batch",
  "redirects-per-site",
  "panel-sessions",
  "mcp-tokens",
  "subdomain-changes",
  "export-cooldown-hours",
  "upload-processing-seconds",
  "draft-lease-seconds",
  "mcp-account-requests",
  "mcp-token-requests",
  "mcp-site-creations",
  "mcp-active-operations",
];
// Byte limits are entered in decimal units (1 MB = 1,000,000 bytes, as the
// product shows them) and sent as whole bytes.
const scale: Partial<Record<Resource, number>> = {
  "account-storage-bytes": 1e6,
  "upload-file-bytes": 1e6,
  "upload-batch-bytes": 1e6,
  "monthly-site-traffic-bytes": 1e9,
};

/** Entered text to the value the API stores; empty text is no number. */
export function limitValue(resource: Resource, entered: string): number | null {
  const trimmed = entered.trim();
  if (!trimmed) return null;
  return Math.round(Number(trimmed) * (scale[resource] ?? 1));
}

export function Limits({ accountId }: { accountId?: string }) {
  const text = useAdminText("limits");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Resource>(order[0] ?? "site-slots");
  const [message, setMessage] = useState<
    "saved" | "failed" | "nothing" | { invalid: string } | { stopped: string }
  >();
  const platform = accountId === undefined;
  const rows = platform ? order : [selected];

  async function post(body: unknown) {
    const input = adminLimitSchema.safeParse(body);
    if (!input.success) return "invalid" as const;
    try {
      const { data } = await api.POST("/api/v1/admin/limits", {
        body: input.data,
      });
      return data?.accepted ? ("saved" as const) : ("failed" as const);
    } catch {
      return "failed" as const;
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const reason = fields.get("reason");
    const target = platform
      ? null
      : String(fields.get("accountId") ?? "").trim() || null;
    // An account always sends its row, blank meaning reset. The platform table
    // sends only rows that were filled in or marked for reset.
    const changes = rows.flatMap((resource) => {
      const entered = String(fields.get(`value:${resource}`) ?? "");
      const reset = fields.has(`reset:${resource}`);
      if (platform && !entered.trim() && !reset) return [];
      return [
        { resource, value: reset ? null : limitValue(resource, entered) },
      ];
    });
    if (changes.length === 0) {
      setMessage("nothing");
      return;
    }
    for (const { resource, value } of changes) {
      const parsed = adminLimitSchema.safeParse({
        resource,
        accountId: target,
        value,
        reason,
      });
      if (!parsed.success) {
        setMessage(platform ? { invalid: text.resources[resource] } : "failed");
        return;
      }
    }
    setBusy(true);
    setMessage(undefined);
    try {
      for (const { resource, value } of changes) {
        const outcome = await post({
          resource,
          accountId: target,
          value,
          reason,
        });
        if (outcome !== "saved") {
          setMessage(
            changes.length > 1
              ? { stopped: text.resources[resource] }
              : "failed",
          );
          return;
        }
      }
      setMessage("saved");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminSection id="admin-limits" title={text.title}>
      <form className="grid gap-4" onSubmit={(event) => void save(event)}>
        {!platform && (
          <>
            <input type="hidden" name="accountId" value={accountId} />
            <Field label={text.resource}>
              <Select
                value={selected}
                onChange={(event) => {
                  const next = order.find(
                    (resource) => resource === event.target.value,
                  );
                  if (next) setSelected(next);
                }}
              >
                {order.map((resource) => (
                  <option key={resource} value={resource}>
                    {text.resources[resource]}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        {platform && (
          <div
            className="hidden gap-4 px-1 text-small text-muted sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)]"
            aria-hidden="true"
          >
            <span>{text.setting}</span>
            <span>{platform ? text.valueHead : text.value}</span>
            <span>{text.unit}</span>
          </div>
        )}
        <div className="divide-y divide-line">
          {rows.map((resource) => (
            <div
              key={resource}
              className="grid min-w-0 items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)]"
            >
              {platform ? (
                <span className="font-medium">{text.resources[resource]}</span>
              ) : null}
              {platform ? (
                <Input
                  name={`value:${resource}`}
                  type="number"
                  min={0}
                  step={scale[resource] ? "any" : 1}
                  inputMode="decimal"
                  aria-label={fill(text.valueOf, {
                    setting: text.resources[resource],
                  })}
                />
              ) : (
                <Field label={text.value}>
                  <Input
                    name={`value:${resource}`}
                    type="number"
                    min={0}
                    step={scale[resource] ? "any" : 1}
                    inputMode="decimal"
                  />
                </Field>
              )}
              <div className="grid gap-1">
                <span className={platform ? "" : "text-small text-muted"}>
                  {text.units[resource]}
                </span>
                {platform && (
                  <Checkbox
                    name={`reset:${resource}`}
                    aria-label={fill(text.resetOf, {
                      setting: text.resources[resource],
                    })}
                    label={text.resetShort}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
        {platform && (
          <p className="text-small text-muted">{text.currentUnknown}</p>
        )}
        <Field label={text.reason}>
          <Textarea name="reason" maxLength={500} required />
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" type="submit" disabled={busy}>
            {platform ? text.saveAll : text.button}
          </Button>
        </div>
      </form>
      {message && (
        <Notice>
          {typeof message === "string"
            ? text[message]
            : "invalid" in message
              ? fill(text.invalidRow, { setting: message.invalid })
              : fill(text.stopped, { setting: message.stopped })}
        </Notice>
      )}
    </AdminSection>
  );
}
