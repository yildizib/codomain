const units = ["B", "KB", "MB", "GB", "TB", "PB"] as const;

/** A byte count (a decimal string) in decimal units, like the limits of the plans, in the given language. */
export function formatBytes(value: string, locale: string): string {
  let size = Number(value);
  let unit = 0;
  while (size >= 1000 && unit < units.length - 1) {
    size /= 1000;
    unit += 1;
  }
  const number = new Intl.NumberFormat(locale, {
    maximumFractionDigits: size >= 100 || unit === 0 ? 0 : 1,
  }).format(size);
  return `${number} ${units[unit]}`;
}
