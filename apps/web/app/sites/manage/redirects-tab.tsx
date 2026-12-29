"use client";

import type { DraftRouting } from "@codomain/contracts/mcp-sites";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "../../../src/components/ui/button";
import { Checkbox } from "../../../src/components/ui/checkbox";
import { Field } from "../../../src/components/ui/field";
import { IconButton } from "../../../src/components/ui/icon-button";
import { Input } from "../../../src/components/ui/input";
import { List, ListRow } from "../../../src/components/ui/list";
import { Notice } from "../../../src/components/ui/notice";
import { useToast } from "../../../src/components/ui/toast";
import type { DraftRoutingState } from "./use-draft-routing";

type Rule = DraftRouting["settings"]["redirects"][number];

/** Redirects of the draft; they go live with the next published version. */
export function RedirectsTab({ state }: { state: DraftRoutingState }) {
  const t = useTranslations("site-detail");
  const toast = useToast();
  const { routing, load } = state;
  const redirects = routing?.settings.redirects;
  const [rules, setRules] = useState<Rule[]>();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [permanent, setPermanent] = useState(false);
  const [preserve, setPreserve] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    if (!routing) void load();
    // Load once when the tab opens.
  }, []);
  useEffect(() => {
    if (redirects) setRules(redirects);
  }, [redirects]);

  if (state.state === "failed")
    return (
      <Notice
        tone="danger"
        action={
          <Button variant="quiet" onClick={() => void load()}>
            {t("page.retry")}
          </Button>
        }
      >
        {t("redirects.failed")}
      </Notice>
    );
  if (!routing || !rules) return <p role="status">{t("redirects.loading")}</p>;

  const changed =
    JSON.stringify(rules) !== JSON.stringify(routing.settings.redirects);
  const addable =
    from.startsWith("/") && to.startsWith("/") && rules.length < 100;

  async function save() {
    if (!routing || !rules) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const status = await state.save({
        ...routing,
        settings: { ...routing.settings, redirects: rules },
      });
      if (status === "saved") toast.show(t("redirects.saved"));
      else if (status === "unchanged") toast.show(t("redirects.unchanged"));
      else if (status === "invalid-redirects")
        setMessage(t("redirects.invalid"));
      else setMessage(t(`versions.statuses.${status}`));
    } catch {
      setMessage(t("redirects.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted">{t("redirects.intro")}</p>
      {rules.length === 0 ? (
        <p>{t("redirects.empty")}</p>
      ) : (
        <List>
          {rules.map((rule, index) => (
            <ListRow key={`${rule.from}:${index}`} className="py-2.5 pr-3">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="font-semibold">{rule.from}</span>{" "}
                <span className="text-muted">{t("redirects.arrow")}</span>{" "}
                <span className="font-semibold">{rule.to}</span>{" "}
                <span className="text-small text-muted">
                  {rule.status === 301
                    ? t("redirects.permanent")
                    : t("redirects.temporary")}
                  {rule.preserveQuery && ` · ${t("redirects.preserveQuery")}`}
                </span>
              </span>
              <IconButton
                label={t("redirects.remove", { from: rule.from })}
                disabled={busy}
                onClick={() =>
                  setRules(rules.filter((_, position) => position !== index))
                }
              >
                <Trash2 size={18} aria-hidden="true" />
              </IconButton>
            </ListRow>
          ))}
        </List>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t("redirects.from")} className="min-w-[150px] flex-1">
          <Input
            value={from}
            placeholder={t("redirects.fromPlaceholder")}
            onChange={(event) => setFrom(event.currentTarget.value)}
          />
        </Field>
        <Field label={t("redirects.to")} className="min-w-[150px] flex-1">
          <Input
            value={to}
            placeholder={t("redirects.toPlaceholder")}
            onChange={(event) => setTo(event.currentTarget.value)}
          />
        </Field>
        <Button
          disabled={!addable || busy}
          onClick={() => {
            setRules([
              ...rules,
              {
                from,
                to,
                status: permanent ? 301 : 302,
                preserveQuery: preserve,
              },
            ]);
            setFrom("");
            setTo("");
          }}
        >
          {t("redirects.add")}
        </Button>
      </div>
      <div className="flex flex-wrap gap-x-6">
        <Checkbox
          label={t("redirects.addPermanent")}
          checked={permanent}
          onChange={(event) => setPermanent(event.currentTarget.checked)}
        />
        <Checkbox
          label={t("redirects.addPreserve")}
          checked={preserve}
          onChange={(event) => setPreserve(event.currentTarget.checked)}
        />
      </div>
      {rules.length >= 100 && (
        <p className="text-small text-muted">{t("redirects.limit")}</p>
      )}
      {message && (
        <p role="alert" className="font-semibold text-danger">
          {message}
        </p>
      )}
      <div>
        <Button
          variant="primary"
          disabled={!changed || busy}
          onClick={() => void save()}
        >
          {t("redirects.save")}
        </Button>
      </div>
    </div>
  );
}
