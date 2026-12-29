"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";

/** What a guarded page shows instead of its content. */
export function FrameState({
  kind,
  signInHref,
  onRetry,
}: {
  kind: "loading" | "anonymous" | "error";
  signInHref: string;
  onRetry: () => void;
}) {
  const t = useTranslations("common");
  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-4 p-6">
      {kind === "loading" && <p role="status">{t("status.loading")}</p>}
      {kind === "anonymous" && (
        <Notice
          action={
            <Link href={signInHref} className="font-semibold">
              {t("actions.signIn")}
            </Link>
          }
        >
          {t("status.signedOut")}
        </Notice>
      )}
      {kind === "error" && (
        <Notice
          tone="danger"
          action={
            <Button variant="quiet" onClick={onRetry}>
              {t("actions.retry")}
            </Button>
          }
        >
          {t("status.unavailable")}
        </Notice>
      )}
    </main>
  );
}
