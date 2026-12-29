"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPanelApi } from "../api-client";
import { subscribeToPanelEvents } from "./panel-events";

const api = createPanelApi();

export type CustomerSessionState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "error" }
  | { status: "ready"; csrfToken: string };

export type CustomerSession = {
  state: CustomerSessionState;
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
  // Another tab may have signed out or signed in as someone else. Read the
  // session again without leaving the page; an outage keeps what is known.
  useEffect(() => {
    if (!ready) return;
    let request: AbortController | undefined;
    const unsubscribe = subscribeToPanelEvents(["refresh", "error"], () => {
      request?.abort();
      const { signal } = (request = new AbortController());
      api.GET("/api/v1/account/session", { signal }).then(
        ({ data, response }) => {
          if (signal.aborted || (!data && response.status !== 401)) return;
          setState((current) => {
            if (!data?.verified) return { status: "anonymous" };
            return current.status === "ready" &&
              current.csrfToken === data.csrfToken
              ? current
              : { status: "ready", csrfToken: data.csrfToken };
          });
        },
        () => {
          /* The next event tries again. */
        },
      );
    });
    return () => {
      unsubscribe();
      request?.abort();
    };
  }, [ready]);

  const csrfToken = state.status === "ready" ? state.csrfToken : undefined;
  const signOut = useCallback(async () => {
    if (!csrfToken) return;
    const { error } = await api.POST("/api/v1/account/logout", {
      params: { header: { "X-CSRF-Token": csrfToken } },
    });
    if (error) throw new Error(error.message);
    setState({ status: "anonymous" });
  }, [csrfToken]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return useMemo(() => ({ state, signOut, reload }), [state, signOut, reload]);
}
