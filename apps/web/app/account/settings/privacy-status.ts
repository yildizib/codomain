"use client";

import { useEffect, useState } from "react";
import type { OwnerPrivacyStatus } from "@codomain/contracts/privacy";
import { createPanelApi } from "../../../src/api-client";

const api = createPanelApi();

/** Read-only while deletion is pending, the account is suspended or unknown. */
export const isReadOnly = (status: OwnerPrivacyStatus | undefined) =>
  !status || Boolean(status.deletionDueAt) || Boolean(status.suspended);

/** The account's privacy status; `undefined` until it has loaded. */
export function usePrivacyStatus() {
  const [status, setStatus] = useState<OwnerPrivacyStatus>();
  useEffect(() => {
    const request = new AbortController();
    void api
      .GET("/api/v1/account/privacy", { signal: request.signal })
      .then(({ data }) => {
        if (data && !request.signal.aborted) setStatus(data);
      })
      .catch(() => undefined);
    return () => request.abort();
  }, []);
  return [status, setStatus] as const;
}
