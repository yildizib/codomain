// @vitest-environment happy-dom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useAdminSession } from "./use-admin-session";
import { useCustomerSession } from "./use-customer-session";

type Reply = { status: number; data?: unknown } | Error;
const replies = vi.hoisted(() => new Map<string, Reply>());
vi.mock("../api-client", () => ({
  createPanelApi: () => ({
    GET: (path: string) => {
      const reply = replies.get(path);
      if (reply === undefined || reply instanceof Error)
        return Promise.reject(reply ?? new Error("offline"));
      return Promise.resolve({
        data: reply.status < 400 ? reply.data : undefined,
        response: { status: reply.status },
      });
    },
    POST: () => Promise.resolve({ data: { accepted: true } }),
  }),
}));

afterEach(() => {
  cleanup();
  replies.clear();
});

const cases = [
  ["a missing session", { status: 401 }, "anonymous"],
  ["an outage", { status: 503 }, "error"],
  ["a server error", { status: 500 }, "error"],
  ["rate limiting", { status: 429 }, "error"],
  ["a network failure", new Error("offline"), "error"],
] as const;

for (const [name, reply, status] of cases) {
  it(`customer session: ${name} is ${status}`, async () => {
    replies.set("/api/v1/account/session", reply);
    const { result } = renderHook(() => useCustomerSession());
    await waitFor(() => expect(result.current.state.status).toBe(status));
  });
  it(`admin session: ${name} is ${status}`, async () => {
    replies.set("/api/v1/admin/session", reply);
    const { result } = renderHook(() => useAdminSession());
    await waitFor(() => expect(result.current.state.status).toBe(status));
  });
}

it("treats an unverified customer session as anonymous", async () => {
  replies.set("/api/v1/account/session", {
    status: 200,
    data: { verified: false, csrfToken: "x" },
  });
  const { result } = renderHook(() => useCustomerSession());
  await waitFor(() => expect(result.current.state.status).toBe("anonymous"));
});
