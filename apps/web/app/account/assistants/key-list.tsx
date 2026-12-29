"use client";

import type { McpCredentialCommand } from "@codomain/contracts/mcp-credentials";
import { useFormatter, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "../../../src/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../../src/components/ui/dialog";
import { Field } from "../../../src/components/ui/field";
import { Input } from "../../../src/components/ui/input";
import { List, ListRow } from "../../../src/components/ui/list";
import { StatusMark } from "../../../src/components/ui/status-mark";

export type KeyRow = {
  id: string;
  name: string;
  state: "active" | "inactive" | "expired" | "revoked";
  expiresAt: string | null;
  protectionPending: boolean;
};

type Dialogs = { kind: "rename" | "remove"; row: KeyRow } | undefined;

/** The keys as divided rows. Every change goes through `onCommand`. */
export function KeyList({
  rows,
  busy,
  onCommand,
}: {
  rows: readonly KeyRow[];
  busy: boolean;
  onCommand: (command: McpCredentialCommand) => Promise<void>;
}) {
  const t = useTranslations("assistants");
  const format = useFormatter();
  const [dialog, setDialog] = useState<Dialogs>();

  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.kind !== "rename") return;
    const name = String(new FormData(event.currentTarget).get("name") ?? "");
    setDialog(undefined);
    void onCommand({ action: "rename", id: dialog.row.id, name });
  }

  return (
    <>
      <List>
        {rows.map((row) => (
          <ListRow key={row.id} className="flex-wrap justify-between">
            <div className="min-w-[200px] flex-1">
              <h3 className="text-[15px]">{row.name}</h3>
              <p className="text-small text-muted">
                {row.expiresAt ? (
                  <time dateTime={row.expiresAt}>
                    {t("keys.expires", {
                      date: format.dateTime(new Date(row.expiresAt), {
                        dateStyle: "medium",
                        timeZone: "UTC",
                      }),
                    })}
                  </time>
                ) : (
                  t("keys.noExpiry")
                )}
              </p>
              {row.protectionPending && (
                <p className="text-small text-muted">
                  {t("keys.protectionPending")}
                </p>
              )}
            </div>
            <div
              className="flex flex-wrap items-center gap-x-1 gap-y-0 max-desk:-ml-3 max-desk:w-full desk:gap-2"
              role="group"
              aria-label={t("keys.actionsFor", { name: row.name })}
            >
              <StatusMark
                kind={row.state === "active" ? "active" : "inactive"}
                className="min-w-[74px] max-desk:ml-3 max-desk:mr-2 max-desk:min-w-0"
              >
                {t(`keys.state.${row.state}`)}
              </StatusMark>
              {(row.state === "active" || row.state === "inactive") && (
                <>
                  <Button
                    variant="quiet"
                    disabled={busy}
                    onClick={() =>
                      void onCommand({
                        action:
                          row.state === "active" ? "deactivate" : "reactivate",
                        id: row.id,
                      })
                    }
                  >
                    {row.state === "active"
                      ? t("keys.suspend")
                      : t("keys.resume")}
                  </Button>
                  <Button
                    variant="quiet"
                    disabled={busy}
                    onClick={() => setDialog({ kind: "rename", row })}
                  >
                    {t("keys.rename")}
                  </Button>
                </>
              )}
              {row.state !== "revoked" && (
                <Button
                  variant="quiet"
                  className="text-danger"
                  disabled={busy}
                  onClick={() => setDialog({ kind: "remove", row })}
                >
                  {t("keys.remove")}
                </Button>
              )}
            </div>
          </ListRow>
        ))}
      </List>
      <Dialog
        open={dialog?.kind === "rename"}
        onOpenChange={(open) => !open && setDialog(undefined)}
      >
        <DialogContent
          title={t("rename.title")}
          description={t("rename.description")}
          closeLabel={t("form.cancel")}
        >
          <form className="flex flex-col gap-5" onSubmit={rename}>
            <Field label={t("form.name")}>
              <Input
                name="name"
                required
                maxLength={100}
                defaultValue={dialog?.row.name ?? ""}
              />
            </Field>
            <DialogFooter>
              <DialogClose asChild>
                <Button>{t("form.cancel")}</Button>
              </DialogClose>
              <Button type="submit" variant="primary">
                {t("rename.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={dialog?.kind === "remove"}
        onOpenChange={(open) => !open && setDialog(undefined)}
      >
        <DialogContent
          title={t("remove.title")}
          description={t("remove.description")}
          closeLabel={t("form.cancel")}
        >
          <DialogFooter>
            <DialogClose asChild>
              <Button>{t("form.cancel")}</Button>
            </DialogClose>
            <Button
              variant="danger"
              onClick={() => {
                if (dialog?.kind !== "remove") return;
                const { id } = dialog.row;
                setDialog(undefined);
                void onCommand({ action: "revoke", id });
              }}
            >
              {t("remove.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
