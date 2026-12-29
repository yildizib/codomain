"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPanelApi } from "../api-client";

const api = createPanelApi();

export type CustomerSessionState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "error" }
  | { status: "ready"; csrfToken: string };

export type CustomerSession = {
  state: CustomerSessionState;
  /** Unread notifications; 0 until known. */
  unread: number;
  /** Ends the session on the server, then the state becomes anonymous. */
  signOut: () => Promise<void>;
  /** Reads the session again, for example after "Try again". */
  reload: () => void;
};

/** The one place that knows whether a verified customer is signed in. */
export function useCustomerSession(): CustomerSession {
  const [state, setState] = useState<CustomerSessionState>({
    status: "loading",
  });
  const [unread, setUnread] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setState({ status: "loading" });
    api.GET("/api/v1/account/session", { signal: request.signal }).then(
      ({ data, response }) => {
        if (request.signal.aborted) return;
        if (data) {
          setState(
            data.verified
              ? { status: "ready", csrfToken: data.csrfToken }
              : { status: "anonymous" },
          );
        } else {
          // Only 401 means "no session"; any other failure is an outage.
          setState({
            status: response.status === 401 ? "anonymous" : "error",
          });
        }
      },
      () => {
        if (!request.signal.aborted) setState({ status: "error" });
      },
    );
    return () => request.abort();
  }, [attempt]);

  const ready = state.status === "ready";
  useEffect(() => {
    if (!ready) return;
    const request = new AbortController();
    api.GET("/api/v1/account/notifications", { signal: request.signal }).then(
      ({ data }) => {
        if (!request.signal.aborted && typeof data?.unread === "number")
          setUnread(data.unread);
      },
      () => {
        /* The count is a hint; the shell works without it. */
      },
    );
    return () => request.abort();
  }, [ready, attempt]);

  const csrfToken = state.status === "ready" ? state.csrfToken : undefined;
  const signOut = useCallback(async () => {
    if (!csrfToken) return;
    const { error } = await api.POST("/api/v1/account/logout", {
      params: { header: { "X-CSRF-Token": csrfToken } },
    });
    if (error) throw new Error(error.message);
    setUnread(0);
    setState({ status: "anonymous" });
  }, [csrfToken]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return useMemo(
    () => ({ state, unread, signOut, reload }),
    [state, unread, signOut, reload],
  );
}
