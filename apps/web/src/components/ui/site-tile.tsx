"use client";

import { useLanguageValue } from "../../customer-language";
import { cn } from "../../cn";

/** Dark enough for white text (contrast 7:1 or more) in light and dark themes. */
const tones = [
  "#0f5138",
  "#1f4e79",
  "#6b3a8f",
  "#8a3b12",
  "#7a2e4d",
  "#2f5d62",
  "#4b4a9c",
  "#6a4a1a",
] as const;

/** A stable index from the name, so a site keeps its colour. */
export function toneIndex(name: string): number {
  let hash = 0;
  for (const character of name.trim().toLowerCase())
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  return hash % tones.length;
}

const sizes = {
  sm: "size-10 text-[17px]",
  md: "size-14 text-[22px]",
  lg: "size-[72px] text-[28px]",
} as const;

/** A coloured box with the site's initial. Decorative: the name is next to it. */
export function SiteTile({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: keyof typeof sizes;
  className?: string;
}) {
  const language = useLanguageValue();
  const index = toneIndex(name);
  const initial =
    Array.from(name.trim())[0]?.toLocaleUpperCase(language) ?? "?";
  return (
    <span
      aria-hidden="true"
      data-tone={index}
      style={{ backgroundColor: tones[index] }}
      className={cn(
        "inline-grid flex-none place-items-center rounded-tile font-semibold text-white select-none",
        sizes[size],
        className,
      )}
    >
      {initial}
    </span>
  );
}
