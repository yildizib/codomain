"use client";

import { useEffect, useState } from "react";
import {
  applyAppearance,
  readAppearance,
  saveAppearance,
  type Appearance,
} from "../src/appearance";

export function RestoreAppearance() {
  useEffect(() => applyAppearance(readAppearance()), []);
  return null;
}

const label = {
  en: {
    appearance: "Appearance",
    system: "System",
    light: "Light",
    dark: "Dark",
  },
  tr: { appearance: "Görünüm", system: "Sistem", light: "Açık", dark: "Koyu" },
} as const;

/** The legacy account page control; new screens use the shells. */
export function AppearanceControl({
  language,
}: {
  language: keyof typeof label;
}) {
  const [appearance, setAppearance] = useState<Appearance>("system");
  const text = label[language];
  useEffect(() => setAppearance(readAppearance()), []);
  return (
    <label>
      {text.appearance}{" "}
      <select
        aria-label={text.appearance}
        value={appearance}
        onChange={(event) => {
          const value = event.currentTarget.value;
          const selected =
            value === "light" || value === "dark" ? value : "system";
          saveAppearance(selected);
          setAppearance(selected);
        }}
      >
        <option value="system">{text.system}</option>
        <option value="light">{text.light}</option>
        <option value="dark">{text.dark}</option>
      </select>
    </label>
  );
}
