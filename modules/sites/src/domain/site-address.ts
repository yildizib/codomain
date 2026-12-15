const platformLabel = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function normalizePlatformLabel(value: string): string | undefined {
  if (value.length < 3 || value.length > 32 || !/^[A-Za-z0-9-]+$/.test(value))
    return undefined;
  const normalized = value.toLowerCase();
  return platformLabel.test(normalized) ? normalized : undefined;
}

export function siteName(value: string) {
  const display = value.trim().normalize("NFC");
  if (!display || [...display].length > 100 || /\p{Cc}/u.test(display))
    return undefined;
  return { display, ownerKey: display.toLowerCase().normalize("NFC") };
}

export function siteDescription(value: string): string | undefined {
  if ([...value].length <= 500) return value;
}
