"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPanelApi } from "../api-client";

const api = createPanelApi();

export type AdminSessionState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "error" }
  | { status: "ready" };

export type AdminSession = {
  state: AdminSessionState;
  signOut: () => Promise<void>;
  reload: () => void;
};

/** Whether an administrator is signed in, and how to sign out. */
export function useAdminSession(): AdminSession {
  const [state, setState] = useState<AdminSessionState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setState({ status: "loading" });
    api.GET("/api/v1/admin/session", { signal: request.signal }).then(
      ({ data, response }) => {
        if (request.signal.aborted) return;
        if (data?.accepted) setState({ status: "ready" });
        else
          // Only 401 means "no session"; any other failure is an outage.
          setState({
            status: response.status === 401 ? "anonymous" : "error",
          });
      },
      () => {
        if (!request.signal.aborted) setState({ status: "error" });
      },
    );
    return () => request.abort();
  }, [attempt]);

  const signOut = useCallback(async () => {
    const { data } = await api.POST("/api/v1/admin/logout");
    if (!data?.accepted) throw new Error("Sign out was not accepted");
    setState({ status: "anonymous" });
  }, []);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return useMemo(() => ({ state, signOut, reload }), [state, signOut, reload]);
}
