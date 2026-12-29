"use client";

import { useEffect, useState } from "react";
import { subscribeToPanelEvents } from "../../src/session/panel-events";

/** A counter that grows whenever the server says something changed. */
export function useLiveRefresh() {
  const [count, setCount] = useState(0);
  useEffect(
    () =>
      subscribeToPanelEvents(
        ["refresh", "jobs.changed", "notifications.changed"],
        () => setCount((value) => value + 1),
      ),
    [],
  );
  return count;
}
