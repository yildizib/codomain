export type PanelEventName =
  "refresh" | "jobs.changed" | "notifications.changed" | "error";

const names: readonly PanelEventName[] = [
  "refresh",
  "jobs.changed",
  "notifications.changed",
  "error",
];
const closed = 2;

interface Listener {
  events: readonly PanelEventName[];
  notify: () => void;
}

const listeners = new Set<Listener>();
let source: EventSource | undefined;

/**
 * Listens to the server's events. Every part of a page shares one stream; it
 * closes when the last listener leaves.
 */
export function subscribeToPanelEvents(
  events: readonly PanelEventName[],
  notify: () => void,
): () => void {
  if (typeof EventSource !== "function") return () => undefined;
  const listener = { events, notify };
  listeners.add(listener);
  if (!source || source.readyState === closed) source = open();
  return () => {
    if (!listeners.delete(listener) || listeners.size > 0) return;
    source?.close();
    source = undefined;
  };
}

function open() {
  const stream = new EventSource("/api/v1/events");
  for (const name of names)
    stream.addEventListener(name, () => {
      for (const { events, notify } of [...listeners])
        if (events.includes(name)) notify();
    });
  return stream;
}
