"use client";

import type {
  SiteLifecycleRequest,
  SiteLifecycleResult,
} from "@codomain/contracts/sites";
import { useRef, useState } from "react";
import { api } from "./use-site-api";

/**
 * Rename, trash, restore and purge. The idempotency key is kept while the same
 * request is repeated after an uncertain result, and dropped once answered.
 */
export function useSiteLifecycle(onChanged: () => void) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SiteLifecycleResult>();
  const [failed, setFailed] = useState(false);
  const pending = useRef<{ input: string; key: string } | undefined>(undefined);

  async function submit(body: SiteLifecycleRequest) {
    setBusy(true);
    setResult(undefined);
    setFailed(false);
    try {
      const { data: session } = await api.GET("/api/v1/account/session");
      if (!session?.verified) {
        setFailed(true);
        return;
      }
      const input = JSON.stringify(body);
      if (pending.current?.input !== input)
        pending.current = { input, key: crypto.randomUUID() };
      const { data, response } = await api.POST("/api/v1/sites/lifecycle", {
        params: { header: { "Idempotency-Key": pending.current.key } },
        headers: { "X-CSRF-Token": session.csrfToken },
        body,
      });
      if (data || response.status < 500) pending.current = undefined;
      if (data) {
        setResult(data);
        onChanged();
      } else {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return {
    busy,
    result,
    failed,
    submit,
    clearResult: () => {
      setResult(undefined);
      setFailed(false);
    },
  };
}

export type SiteLifecycleState = ReturnType<typeof useSiteLifecycle>;
