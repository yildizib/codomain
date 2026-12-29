"use client";

import { Copy, Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Button } from "../../../src/components/ui/button";
import { Card } from "../../../src/components/ui/card";
import { Notice } from "../../../src/components/ui/notice";

/**
 * The one-time disclosure of a new key: the same connection details and
 * setup prompt for every assistant. The secret is only ever in memory.
 */
export function IssuedKey({
  secret,
  endpoint,
  prompt,
  onDone,
}: {
  secret: string;
  endpoint: string;
  prompt: string;
  onDone: () => void;
}) {
  const t = useTranslations("assistants.issued");
  const [copied, setCopied] = useState<boolean>();
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function downloadPrompt() {
    const url = URL.createObjectURL(new Blob([prompt], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "codomain-setup.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Card
      padded
      className="flex flex-col gap-5"
      role="region"
      aria-labelledby={titleId}
    >
      <h2 id={titleId} ref={heading} tabIndex={-1}>
        {t("title")}
      </h2>
      <p>{t("intro")}</p>
      <dl className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <dt className="text-small font-semibold">{t("address")}</dt>
          <dd>
            <code className="break-all">{endpoint}</code>
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-small font-semibold">{t("key")}</dt>
          <dd>
            <code className="break-all">{secret}</code>
          </dd>
        </div>
      </dl>
      <label className="flex flex-col gap-1.5 text-[14px] font-semibold">
        {t("promptLabel")}
        <textarea
          readOnly
          value={prompt}
          rows={10}
          className="rounded-tile border border-line bg-bg p-[18px] text-[14px] leading-[1.6] font-normal break-words"
        />
      </label>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="primary"
          className="max-desk:w-full"
          onClick={() => void copyPrompt()}
        >
          <Copy size={18} aria-hidden="true" />
          {t("copy")}
        </Button>
        <Button className="max-desk:w-full" onClick={downloadPrompt}>
          <Download size={18} aria-hidden="true" />
          {t("download")}
        </Button>
      </div>
      {copied !== undefined && (
        <p role="status" className="text-small">
          {copied ? t("copied") : t("copyFailed")}
        </p>
      )}
      <Notice>
        <p>{t("warning")}</p>
      </Notice>
      <div>
        <Button onClick={onDone}>{t("done")}</Button>
      </div>
    </Card>
  );
}
