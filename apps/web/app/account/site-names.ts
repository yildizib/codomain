"use client";

import { useEffect, useState } from "react";
import { createPanelApi } from "../../src/api-client";

const api = createPanelApi();

/** Site names by id, so customers never read a site id. */
export function useSiteNames(enabled = true): ReadonlyMap<string, string> {
  const [names, setNames] = useState(new Map<string, string>());
  useEffect(() => {
    if (!enabled) return;
    const request = new AbortController();
    void api
      .GET("/api/v1/sites/lifecycle", { signal: request.signal })
      .then(({ data }) => {
        if (data && !request.signal.aborted)
          setNames(new Map(data.map(({ id, name }) => [id, name])));
      })
      .catch(() => undefined);
    return () => request.abort();
  }, [enabled]);
  return names;
}
