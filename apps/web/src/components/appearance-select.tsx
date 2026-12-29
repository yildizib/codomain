"use client";

import { useEffect, useState } from "react";
import { readAppearance, saveAppearance, type Appearance } from "../appearance";
import { Select } from "./ui/select";

/** System / Light / Dark. The texts come from the caller (translated). */
export function AppearanceSelect({
  label,
  options,
  className,
}: {
  label: string;
  options: Record<Appearance, string>;
  className?: string;
}) {
  const [appearance, setAppearance] = useState<Appearance>("system");
  useEffect(() => setAppearance(readAppearance()), []);
  return (
    <Select
      aria-label={label}
      value={appearance}
      {...(className ? { className } : {})}
      onChange={(event) => {
        const value = event.currentTarget.value;
        const selected =
          value === "light" || value === "dark" ? value : "system";
        saveAppearance(selected);
        setAppearance(selected);
      }}
    >
      <option value="system">{options.system}</option>
      <option value="light">{options.light}</option>
      <option value="dark">{options.dark}</option>
    </Select>
  );
}
