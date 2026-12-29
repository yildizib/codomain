export interface AuditNames {
  actions: Record<string, string>;
  families: Record<string, string>;
}

/**
 * Names an audit action code. An exact code wins; codes with a variable tail
 * (for example `maintenance.<surface>` or `traffic.top-up.<owner>:<month>`)
 * fall back to their family prefix so identifiers never reach the screen.
 */
export function auditActionName(
  code: string,
  { actions, families }: AuditNames,
): string | undefined {
  const exact = actions[code];
  if (exact !== undefined) return exact;
  const family = Object.keys(families)
    .filter((prefix) => code.startsWith(`${prefix}.`))
    .sort((a, b) => b.length - a.length)[0];
  return family === undefined ? undefined : families[family];
}
