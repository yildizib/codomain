"use client";

import { useEffect, useState } from "react";

const preferenceKey = "codomain-appearance";
type Appearance = "system" | "light" | "dark";

function savedAppearance(): Appearance {
  const saved = window.localStorage.getItem(preferenceKey);
  return saved === "light" || saved === "dark" ? saved : "system";
}

function applyAppearance(appearance: Appearance) {
  if (appearance === "system")
    delete document.documentElement.dataset.appearance;
  else document.documentElement.dataset.appearance = appearance;
}

export function RestoreAppearance() {
  useEffect(() => applyAppearance(savedAppearance()), []);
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

export function AppearanceControl({
  language,
}: {
  language: keyof typeof label;
}) {
  const [appearance, setAppearance] = useState<Appearance>("system");
  const text = label[language];
  useEffect(() => setAppearance(savedAppearance()), []);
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
          applyAppearance(selected);
          window.localStorage.setItem(preferenceKey, selected);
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
