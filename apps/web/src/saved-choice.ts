/**
 * Small per-browser choices (language, appearance). A browser may block
 * `localStorage` or refuse to write to it; then the choice lasts for the page.
 */
const unsaved = new Map<string, string>();

export function readChoice(key: string): string | null {
  const kept = unsaved.get(key);
  if (kept !== undefined) return kept;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function saveChoice(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value);
  }
}
