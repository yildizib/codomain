"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "../../src/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../src/components/ui/dialog";

const sections = {
  terms: ["service", "account", "content", "limits", "suspension"],
  privacy: ["collect", "visitors", "keep", "rights"],
} as const;

/** The draft text of one policy, read before accepting it. */
export function PolicyDialog({
  policy,
  version,
  onAccept,
}: {
  policy: "terms" | "privacy";
  version?: string | undefined;
  onAccept: () => void;
}) {
  const t = useTranslations("auth");
  const common = useTranslations("common");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="link"
        className="text-small"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {t("register.read")}
        <span className="sr-only"> {t(`${policy}.title`)}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title={t(`${policy}.title`)}
          description={
            version ? `${t("terms.draft")} (${version})` : t("terms.draft")
          }
          closeLabel={common("actions.close")}
          className="desk:max-w-[720px]"
        >
          <div className="flex flex-col gap-4">
            {sections[policy].map((key) => (
              <section key={key} className="flex flex-col gap-1">
                <h3 className="text-[15px] font-semibold">
                  {t(`${policy}.${key}.title` as never)}
                </h3>
                <p>{t(`${policy}.${key}.body` as never)}</p>
              </section>
            ))}
          </div>
          <DialogFooter className="max-desk:sticky max-desk:bottom-0 max-desk:-mx-5 max-desk:-mb-7 max-desk:bg-surface max-desk:px-5 max-desk:pt-3 max-desk:pb-7">
            <Button
              variant="primary"
              onClick={() => {
                onAccept();
                setOpen(false);
              }}
            >
              {t("terms.accept")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
