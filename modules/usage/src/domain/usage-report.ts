export const usageRefreshIntervalMs = 15 * 60 * 1_000;
export const usagePeriods = ["hour", "day", "month"] as const;
export type UsagePeriod = (typeof usagePeriods)[number];
export const usageCounters = [
  "requests",
  "pageViews",
  "confirmedBytes",
] as const;
export type UsageTotals = Record<(typeof usageCounters)[number], string>;

export function usagePeriodStart(at: Date, period: UsagePeriod): Date {
  const start = new Date(at);
  start.setUTCMinutes(0, 0, 0);
  if (period !== "hour") start.setUTCHours(0);
  if (period === "month") start.setUTCDate(1);
  return start;
}

export function usageRetentionStarts(now: Date): Record<UsagePeriod, Date> {
  const hour = usagePeriodStart(now, "hour");
  hour.setUTCDate(hour.getUTCDate() - 30);
  const month = usagePeriodStart(now, "month");
  month.setUTCMonth(month.getUTCMonth() - 11);
  const day = usagePeriodStart(now, "day");
  const dayOfMonth = day.getUTCDate();
  day.setUTCFullYear(day.getUTCFullYear() - 1, day.getUTCMonth(), 1);
  const daysInMonth = new Date(
    Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0),
  ).getUTCDate();
  day.setUTCDate(Math.min(dayOfMonth, daysInMonth));
  return { hour, day, month };
}
