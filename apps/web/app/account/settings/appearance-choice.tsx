"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  readAppearance,
  saveAppearance,
  type Appearance,
} from "../../../src/appearance";
import { cn } from "../../../src/cn";

const choices = ["light", "dark", "system"] as const satisfies Appearance[];

/** Light, Dark or System as large buttons; it shares storage with the shell. */
export function AppearanceChoice() {
  const t = useTranslations("common.appearance");
  const profile = useTranslations("settings.profile");
  const [appearance, setAppearance] = useState<Appearance>("system");
  useEffect(() => setAppearance(readAppearance()), []);
  return (
    <div role="group" aria-label={t("label")} className="flex flex-wrap gap-2">
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          aria-pressed={appearance === choice}
          onClick={() => {
            saveAppearance(choice);
            setAppearance(choice);
          }}
          className={cn(
            "min-h-11 min-w-[110px] flex-1 cursor-pointer rounded-control border px-4 text-left font-semibold text-ink",
            appearance === choice
              ? "border-2 border-primary bg-soft"
              : "border-line bg-surface",
          )}
        >
          {profile(choice)}
        </button>
      ))}
    </div>
  );
}
