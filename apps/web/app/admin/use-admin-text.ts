"use client";

import { useMessages } from "next-intl";
import type enAdmin from "../../../../locales/en/admin.json";

type AdminMessages = typeof enAdmin;

/**
 * The messages of one admin screen as a plain object, so a component can read
 * `text.save`. Strings with `{name}` markers are filled with `fill`.
 */
export function useAdminText<Name extends keyof AdminMessages>(
  name: Name,
): AdminMessages[Name] {
  const messages = useMessages() as unknown as { admin: AdminMessages };
  return messages.admin[name];
}

/** Replace `{name}` markers in a message. */
export function fill(
  message: string,
  values: Record<string, string | number>,
): string {
  return message.replace(/\{(\w+)\}/g, (marker, key: string) =>
    key in values ? String(values[key]) : marker,
  );
}
