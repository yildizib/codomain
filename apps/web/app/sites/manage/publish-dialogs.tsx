"use client";

import type { DraftReset } from "@codomain/contracts/sites";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "../../../src/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../../src/components/ui/dialog";
import { Field } from "../../../src/components/ui/field";
import { Input } from "../../../src/components/ui/input";
import { Select } from "../../../src/components/ui/select";
import { useToast } from "../../../src/components/ui/toast";
import { ChoiceList, type Choice } from "./choice-list";
import { needsDecision, type DraftGuard, useVersionApi } from "./use-site-api";

type Decision = NonNullable<DraftReset["decision"]>;
type VersionApi = ReturnType<typeof useVersionApi>;
type Option = { id: string; number: number };

function useStatusText() {
  const t = useTranslations("site-detail");
  const failed = t("page.failed");
  return {
    failed,
    status: (status: string) => t(`versions.statuses.${status as "published"}`),
  };
}

type PublishChoice = "keep" | "continue" | "save" | "discard";

/**
 * Publish a version, or go back to an earlier one. The draft is kept unless
 * the customer picks one of the replacing choices; when the server wants a
 * decision about unsaved changes it is asked for here, never guessed.
 */
export function PublishDialog({
  siteId,
  version,
  liveNumber,
  onClose,
  onDone,
}: {
  siteId: string;
  version: Option;
  liveNumber: number | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("site-detail");
  const toast = useToast();
  const text = useStatusText();
  const api: VersionApi = useVersionApi(siteId);
  const [choice, setChoice] = useState<PublishChoice>("keep");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  // The draft as the customer saw it. Every replacing choice sends exactly
  // this pair, so the server refuses it if an assistant wrote in the meantime.
  const [guard, setGuard] = useState<DraftGuard>();
  const [unreadable, setUnreadable] = useState(false);
  const [forced, setForced] = useState(false);
  const back = liveNumber !== null && version.number < liveNumber;
  const dirty = forced || (guard?.revision ?? 0) > 0;

  async function readDraft() {
    setGuard(undefined);
    setUnreadable(false);
    try {
      const current = await api.draft();
      setGuard({ draftId: current.draftId, revision: current.revision });
    } catch {
      setUnreadable(true);
    }
  }
  useEffect(() => {
    void readDraft();
    // Read once when the dialog opens.
  }, []);
  const number = version.number;
  const keepOnly: readonly Choice<PublishChoice>[] = [
    {
      value: "keep",
      title: t("publish.keep"),
      hint: t("publish.keepHint"),
    },
  ];
  const choices: readonly Choice<PublishChoice>[] = !guard
    ? keepOnly
    : dirty
      ? [
          ...(forced
            ? []
            : [
                {
                  value: "keep" as const,
                  title: t("publish.keep"),
                  hint: t("publish.keepHint"),
                },
              ]),
          {
            value: "save",
            title: t("publish.save", { number }),
            hint: t("publish.saveHint"),
          },
          {
            value: "discard",
            title: t("publish.discard", { number }),
            hint: t("publish.discardHint"),
          },
        ]
      : [
          {
            value: "keep",
            title: t("publish.keep"),
            hint: t("publish.keepHint"),
          },
          {
            value: "continue",
            title: t("publish.continue", { number }),
            hint: t("publish.continueHint", { number }),
          },
        ];
  const selected =
    forced && choice !== "save" && choice !== "discard" ? "save" : choice;
  const needsSummary = selected === "save";

  async function run() {
    setBusy(true);
    setMessage(undefined);
    try {
      let result;
      if (selected === "keep") {
        result = await api.publication({
          kind: "publish",
          versionId: version.id,
        });
      } else {
        if (!guard) return;
        const base = guard;
        const decision: Decision | undefined =
          selected === "save"
            ? { action: "save", description: summary }
            : selected === "discard"
              ? { action: "discard" }
              : undefined;
        result = await api.publication({
          kind: "publish",
          versionId: version.id,
          replacement: { ...base, ...(decision && { decision }) },
        });
        if (result.status === "stale") {
          setChoice("keep");
          setForced(false);
          setMessage(text.status("stale"));
          await readDraft();
          return;
        }
        if (needsDecision(result.status) && !decision) {
          setForced(true);
          setChoice("save");
          setMessage(text.status(result.status));
          return;
        }
      }
      if (result.status === "published") {
        toast.show(text.status("published"));
        onDone();
        return;
      }
      setMessage(text.status(result.status));
    } catch {
      setMessage(text.failed);
    } finally {
      setBusy(false);
    }
  }

  async function cancelDecision() {
    if (!forced || !guard) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      const result = await api.publication({
        kind: "publish",
        versionId: version.id,
        replacement: { ...guard, decision: { action: "cancel" } },
      });
      toast.show(text.status(result.status));
      onClose();
    } catch {
      setMessage(text.failed);
    } finally {
      setBusy(false);
    }
  }

  const title = back
    ? t("publish.titleBack", { number })
    : t("publish.titlePublish", { number });
  const body =
    liveNumber === null
      ? t("publish.bodyFirst", { number })
      : back
        ? t("publish.bodyBack", { number, live: liveNumber })
        : t("publish.bodyPublish");
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        title={title}
        description={body}
        closeLabel={t("versions.close")}
      >
        <ChoiceList
          label={title}
          choices={choices}
          value={selected}
          onChange={setChoice}
        />
        {needsSummary && (
          <Field label={t("publish.summary")}>
            <Input
              value={summary}
              maxLength={500}
              onChange={(event) => setSummary(event.currentTarget.value)}
            />
          </Field>
        )}
        {!guard && !unreadable && (
          <p role="status" className="text-small text-muted">
            {t("publish.reading")}
          </p>
        )}
        {unreadable && (
          <p role="alert" className="font-semibold text-danger">
            {t("track.draft.unknown")}
          </p>
        )}
        {message && (
          <p role="alert" className="font-semibold text-danger">
            {message}
          </p>
        )}
        <DialogFooter>
          <Button disabled={busy} onClick={() => void cancelDecision()}>
            {t("publish.cancel")}
          </Button>
          <Button
            variant="primary"
            disabled={busy || (needsSummary && !summary.trim())}
            onClick={() => void run()}
          >
            {back
              ? t("publish.confirmBack", { number })
              : t("publish.confirmPublish", { number })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Take the live site offline after a confirmation. */
export function UnpublishDialog({
  siteId,
  onClose,
  onDone,
}: {
  siteId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("site-detail");
  const toast = useToast();
  const text = useStatusText();
  const api = useVersionApi(siteId);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  async function run() {
    setBusy(true);
    setMessage(undefined);
    try {
      const result = await api.publication({ kind: "unpublish" });
      if (result.status === "unpublished") {
        toast.show(text.status("unpublished"));
        onDone();
      } else setMessage(text.status(result.status));
    } catch {
      setMessage(text.failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        title={t("track.live.unpublishTitle")}
        description={t("track.live.unpublishBody")}
        closeLabel={t("versions.close")}
      >
        {message && (
          <p role="alert" className="font-semibold text-danger">
            {message}
          </p>
        )}
        <DialogFooter>
          <Button variant="danger" disabled={busy} onClick={() => void run()}>
            {t("track.live.unpublishConfirm")}
          </Button>
          <Button disabled={busy} onClick={onClose}>
            {t("versions.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Start the draft again from a saved version, the live one or nothing. */
export function ResetDialog({
  siteId,
  versions,
  onClose,
  onDone,
}: {
  siteId: string;
  versions: readonly Option[];
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("site-detail");
  const toast = useToast();
  const text = useStatusText();
  const api = useVersionApi(siteId);
  const [target, setTarget] = useState("latest");
  const [choice, setChoice] = useState<"save" | "discard">("save");
  const [summary, setSummary] = useState("");
  const [guard, setGuard] = useState<DraftGuard>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  async function send(decision?: Decision) {
    setBusy(true);
    setMessage(undefined);
    try {
      const current = guard ?? (await api.draft());
      const base = { draftId: current.draftId, revision: current.revision };
      const destination =
        target === "empty" || target === "latest" || target === "live"
          ? ({ kind: target } as const)
          : ({ kind: "version", versionId: target } as const);
      const result = await api.reset({
        ...base,
        target: destination,
        ...(decision && { decision }),
      });
      if (result.status === "reset") {
        toast.show(text.status("reset"));
        onDone();
        return;
      }
      if (result.status === "cancelled") {
        toast.show(text.status("cancelled"));
        onClose();
        return;
      }
      setGuard(needsDecision(result.status) ? base : undefined);
      setMessage(text.status(result.status));
    } catch {
      setMessage(text.failed);
    } finally {
      setBusy(false);
    }
  }

  const decision = guard !== undefined;
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        title={
          decision ? t("track.draft.decisionTitle") : t("track.draft.title")
        }
        description={
          decision ? t("track.draft.decisionBody") : t("track.draft.body")
        }
        closeLabel={t("versions.close")}
      >
        {decision ? (
          <>
            <ChoiceList
              label={t("track.draft.decisionTitle")}
              value={choice}
              onChange={setChoice}
              choices={[
                {
                  value: "save",
                  title: t("track.draft.save"),
                  hint: t("track.draft.saveHint"),
                },
                {
                  value: "discard",
                  title: t("track.draft.discard"),
                  hint: t("track.draft.discardHint"),
                },
              ]}
            />
            {choice === "save" && (
              <Field label={t("track.draft.summary")}>
                <Input
                  value={summary}
                  maxLength={500}
                  onChange={(event) => setSummary(event.currentTarget.value)}
                />
              </Field>
            )}
          </>
        ) : (
          <Field label={t("track.draft.target")}>
            <Select
              value={target}
              onChange={(event) => setTarget(event.currentTarget.value)}
            >
              <option value="latest">{t("track.draft.latest")}</option>
              <option value="live">{t("track.draft.published")}</option>
              <option value="empty">{t("track.draft.blank")}</option>
              {versions.map(({ id, number }) => (
                <option key={id} value={id}>
                  {t("track.draft.version", { number })}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {message && (
          <p role="alert" className="font-semibold text-danger">
            {message}
          </p>
        )}
        <DialogFooter>
          {decision ? (
            <Button
              variant="primary"
              disabled={busy || (choice === "save" && !summary.trim())}
              onClick={() =>
                void send(
                  choice === "save"
                    ? { action: "save", description: summary }
                    : { action: "discard" },
                )
              }
            >
              {t("track.draft.confirm")}
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void send()}
            >
              {t("track.draft.confirm")}
            </Button>
          )}
          <Button
            disabled={busy}
            onClick={() =>
              decision ? void send({ action: "cancel" }) : onClose()
            }
          >
            {decision ? t("track.draft.cancelReset") : t("versions.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
