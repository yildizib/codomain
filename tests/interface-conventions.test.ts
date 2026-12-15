import { concat, of, Subject, throwError } from "rxjs";
import { expect, it, vi } from "vitest";
import { createApiApplication } from "../apps/api/src/api.module";
import type {
  PanelEventsDependencies,
  PanelEventsSession,
} from "../apps/api/src/panel-events";
import { panelSessionCookie, restErrorSchema } from "../contracts/src/rest";

const panelOrigin = "https://panel.example";

async function serve(events?: PanelEventsDependencies) {
  const app = await createApiApplication(events);
  try {
    await app.listen(0, "127.0.0.1");
    return { app, origin: await app.getUrl() };
  } catch (error) {
    await app.close();
    throw error;
  }
}

function headers(token: string, origin = panelOrigin) {
  return { Origin: origin, Cookie: `${panelSessionCookie}=${token}` };
}

async function firstEvent(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  if (!response.body) throw new Error("Expected a stream");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let frame = "";
  while (!frame.includes("\n\n")) {
    const chunk = await reader.read();
    if (chunk.done) throw new Error("Stream closed before the first event");
    frame += decoder.decode(chunk.value, { stream: true });
  }
  return { frame, reader };
}

it("correlates HTTP responses with a server ID and localizes safe errors", async () => {
  const { app, origin } = await serve();
  try {
    const missing = await fetch(
      `${origin}/api/v1/not-a-resource?key=private-value`,
      {
        headers: {
          "Accept-Language": "en;q=0.3,tr-TR;q=0.9",
          "X-Request-Id": "untrusted-header-value",
        },
      },
    );
    const missingBody = restErrorSchema.parse(await missing.json());
    expect(missing.status).toBe(404);
    expect(missing.headers.get("content-language")).toBe("tr");
    expect(missingBody).toEqual({
      code: "NOT_FOUND",
      message: "İstenen kaynak bulunamadı.",
      requestId: missing.headers.get("x-request-id"),
    });
    expect(JSON.stringify(missingBody)).not.toMatch(
      /private-value|untrusted-header-value/,
    );

    const fallback = await fetch(`${origin}/api/v1/missing`, {
      headers: { "Accept-Language": "fr, tr;q=0" },
    });
    expect(fallback.headers.get("content-language")).toBe("en");
    expect(restErrorSchema.parse(await fallback.json()).message).toBe(
      "The requested resource was not found.",
    );

    const status = await fetch(`${origin}/api/v1/status`);
    expect(await status.json()).toEqual({ status: "ok" });
    expect(status.headers.get("x-request-id")).not.toBe(missingBody.requestId);
  } finally {
    await app.close();
  }
});

it("reconnects a session-scoped SSE stream and closes active streams on revocation", async () => {
  const revocation = new AbortController();
  const other = new AbortController();
  const sessions = new Map<string, PanelEventsSession>([
    ["first-session", { recipient: "first", revoked: revocation.signal }],
    ["second-session", { recipient: "second", revoked: other.signal }],
  ]);
  const firstAccountEvents = new Subject<unknown>();
  const secondAccountEvents = new Subject<unknown>();
  const eventsFor = vi.fn((recipient: string, after: string | undefined) => {
    const event =
      recipient === "first"
        ? after === "first-1"
          ? { id: "first-2", kind: "jobs.changed" }
          : { id: "first-1", kind: "notifications.changed" }
        : { id: "second-1", kind: "refresh" };
    return concat(
      of(event),
      recipient === "first" ? firstAccountEvents : secondAccountEvents,
    );
  });
  const { app, origin } = await serve({
    panelOrigin,
    authenticate: (token) => Promise.resolve(sessions.get(token)),
    eventsFor,
  });
  const stop = new AbortController();
  try {
    const url = `${origin}/api/v1/events?account=second`;
    const first = await firstEvent(
      await fetch(url, {
        headers: headers("first-session"),
        signal: stop.signal,
      }),
    );
    expect(first.frame).toContain("id: first-1");
    expect(first.frame).not.toMatch(/second-1|first-session/);
    await first.reader.cancel();

    const peer = await firstEvent(
      await fetch(url, {
        headers: { ...headers("second-session"), "Last-Event-ID": "first-1" },
        signal: stop.signal,
      }),
    );
    expect(peer.frame).toContain("id: second-1");
    expect(peer.frame).not.toContain("first-1");
    expect(eventsFor).toHaveBeenCalledWith("second", "first-1");
    await peer.reader.cancel();

    const reconnected = await firstEvent(
      await fetch(url, {
        headers: {
          Cookie: `${panelSessionCookie}=first-session`,
          "Sec-Fetch-Site": "same-origin",
          "Last-Event-ID": "first-1",
        },
        signal: stop.signal,
      }),
    );
    expect(reconnected.frame).toContain("id: first-2");
    expect(eventsFor).toHaveBeenLastCalledWith("first", "first-1");
    secondAccountEvents.next({ id: "second-2", kind: "jobs.changed" });
    firstAccountEvents.next({ id: "first-3", kind: "jobs.changed" });
    const next = await reconnected.reader.read();
    expect(new TextDecoder().decode(next.value)).toContain("id: first-3");
    revocation.abort();
    expect((await reconnected.reader.read()).done).toBe(true);

    const revoked = await fetch(url, { headers: headers("first-session") });
    expect(revoked.status).toBe(401);
    expect(restErrorSchema.parse(await revoked.json()).code).toBe(
      "AUTH_REQUIRED",
    );
  } finally {
    stop.abort();
    await app.close();
  }
});

it("denies untrusted origins and inputs without reflecting session secrets", async () => {
  const source = vi.fn(() =>
    throwError(() => new Error("stream-source-secret")),
  );
  const authenticate = vi.fn((token: string) => {
    if (token === "failing-session") {
      return Promise.reject(new Error("account-store-secret"));
    }
    return Promise.resolve({
      recipient: "account",
      revoked: new AbortController().signal,
    });
  });
  const { app, origin } = await serve({
    panelOrigin,
    authenticate,
    eventsFor: source,
  });
  const url = `${origin}/api/v1/events`;
  const errorLog = vi
    .spyOn(console, "error")
    .mockImplementation(() => undefined);
  try {
    const wrongOrigin = await fetch(url, {
      headers: headers("secret-session", "https://customer.example"),
    });
    expect(wrongOrigin.status).toBe(403);
    expect(restErrorSchema.parse(await wrongOrigin.json()).code).toBe(
      "FORBIDDEN",
    );

    const duplicate = await fetch(url, {
      headers: {
        Origin: panelOrigin,
        Cookie: `${panelSessionCookie}=first; ${panelSessionCookie}=second`,
      },
    });
    expect(duplicate.status).toBe(401);
    expect(restErrorSchema.parse(await duplicate.json()).code).toBe(
      "AUTH_REQUIRED",
    );
    expect(authenticate).not.toHaveBeenCalled();

    const invalidCursor = await fetch(url, {
      headers: {
        ...headers("secret-session"),
        "Last-Event-ID": "private:cursor",
      },
    });
    expect(invalidCursor.status).toBe(400);
    expect(restErrorSchema.parse(await invalidCursor.json()).code).toBe(
      "INVALID_INPUT",
    );
    expect(source).not.toHaveBeenCalled();

    const failedAuth = await fetch(url, {
      headers: headers("failing-session"),
    });
    expect(failedAuth.status).toBe(500);
    const body = await failedAuth.text();
    expect(restErrorSchema.parse(JSON.parse(body)).code).toBe("INTERNAL_ERROR");
    expect(body).not.toMatch(/account-store-secret|failing-session/);

    const failedStream = await fetch(url, {
      headers: headers("secret-session"),
    });
    expect(await failedStream.text()).not.toMatch(
      /stream-source-secret|secret-session/,
    );
    expect(errorLog).toHaveBeenCalledWith("HTTP request failed.", {
      requestId: failedAuth.headers.get("x-request-id"),
    });
    expect(errorLog).toHaveBeenCalledWith("Panel event stream failed.", {
      requestId: failedStream.headers.get("x-request-id"),
    });
    expect(JSON.stringify(errorLog.mock.calls)).not.toMatch(
      /account-store-secret|stream-source-secret|secret-session|failing-session/,
    );
  } finally {
    errorLog.mockRestore();
    await app.close();
  }
});

it("keeps SSE closed when the panel session adapter is not configured", async () => {
  const { app, origin } = await serve();
  try {
    const response = await fetch(`${origin}/api/v1/events`, {
      headers: headers("invented-session"),
    });
    expect(response.status).toBe(401);
    expect(restErrorSchema.parse(await response.json()).code).toBe(
      "AUTH_REQUIRED",
    );
  } finally {
    await app.close();
  }
});
