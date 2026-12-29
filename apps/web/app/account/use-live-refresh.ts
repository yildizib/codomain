"use client";

import { useEffect, useState } from "react";

/** A counter that grows whenever the server says something changed. */
export function useLiveRefresh(
  events = ["refresh", "jobs.changed", "notifications.changed"],
) {
  const [count, setCount] = useState(0);
  const key = events.join(",");
  useEffect(() => {
    if (typeof window.EventSource !== "function") return;
    const source = new window.EventSource("/api/v1/events");
    const bump = () => setCount((value) => value + 1);
    for (const name of key.split(",")) source.addEventListener(name, bump);
    return () => source.close();
  }, [key]);
  return count;
}
