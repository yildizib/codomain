export function recentUsageWindow(now = new Date()) {
  const until = new Date(now);
  until.setUTCDate(until.getUTCDate() + 1);
  const from = new Date(until);
  from.setUTCDate(from.getUTCDate() - 7);
  return {
    from: from.toISOString().slice(0, 10),
    until: until.toISOString().slice(0, 10),
  };
}
