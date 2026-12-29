// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../../src/i18n/provider";
import AssistantCredentialsPage from "./page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/account/assistants",
}));
const respond = vi.fn<typeof fetch>();
vi.mock("../../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../../src/api-client")>();
  return {
    createPanelApi: () => {
      const api = original.createPanelApi("http://localhost");
      api.use({ onRequest: ({ request }) => respond(request) });
      return api;
    },
  };
});

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps the issuance retry key, renders a secret only when disclosed, and manages credential state", async () => {
  const eventStream = new EventTarget();
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener = eventStream.addEventListener.bind(eventStream);
      close = vi.fn();
    },
  );
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(window.navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  const id = crypto.randomUUID();
  let row = {
    id,
    name: "work",
    state: "active",
    createdAt: new Date().toISOString(),
    expiresAt: new Date().toISOString(),
    protectionPending: false,
  };
  let listed = false;
  let verified = false;
  let completed = false;
  const requests: (string | null)[] = [];
  const secret = `cdm_${"a".repeat(43)}`;
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request))
      throw new Error("Expected an HTTP request");
    if (request.url.endsWith("/account/mcp-operations"))
      return Response.json(
        completed
          ? [
              {
                operationId: id,
                tool: "site_create",
                status: "completed",
                progress: 100,
                updatedAt: new Date().toISOString(),
              },
            ]
          : [],
      );
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified, csrfToken: "proof" });
    if (request.method === "GET") return Response.json(listed ? [row] : []);
    expect(request.headers.get("X-CSRF-Token")).toBe("proof");
    requests.push(request.headers.get("Idempotency-Key"));
    const input = (await request.json()) as { action: string; name?: string };
    if (input.action === "issue") {
      switch (requests.length) {
        case 1:
          throw new Error("Lost response");
        case 2:
          return Response.json({ status: "issued", credential: row });
        case 3:
          listed = true;
          return Response.json({
            status: "issued",
            credential: row,
            secret,
            endpoint: "https://panel.example.test/mcp",
          });
        default:
          return Response.json({ status: "limit", limit: 5 });
      }
    }
    row = {
      ...row,
      name: input.name ?? row.name,
      state:
        input.action === "deactivate"
          ? "inactive"
          : input.action === "revoke"
            ? "revoked"
            : "active",
    };
    return Response.json({ status: "changed", credential: row });
  });
  render(
    <PanelIntlProvider>
      <AssistantCredentialsPage />
    </PanelIntlProvider>,
  );
  const click = (name: string) =>
    act(async () => {
      fireEvent.click(screen.getByRole("button", { name }));
    });
  const create = async (name: string) => {
    if (!screen.queryByRole("form")) await click("Connect assistant");
    const form = screen.getByRole("form");
    fireEvent.change(within(form).getByLabelText("Key name"), {
      target: { value: name },
    });
    await act(async () => {
      fireEvent.submit(form);
    });
  };

  expect(screen.queryByRole("progressbar")).toBeNull();
  completed = true;
  await act(async () => eventStream.dispatchEvent(new Event("jobs.changed")));
  await waitFor(() =>
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "100",
    ),
  );
  await create("work");
  expect(requests).toHaveLength(0);
  verified = true;
  await create("work");
  expect(screen.getByRole("alert")).toBeTruthy();
  await create("work");
  expect(requests[1]).toBe(requests[0]);
  expect(document.querySelector("code")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("already created");
  await create("work");
  expect(document.querySelector("code")?.textContent).toBe(
    "https://panel.example.test/mcp",
  );
  expect(document.querySelectorAll("code")[1]?.textContent).toBe(secret);
  const prompt = screen.getByLabelText<HTMLTextAreaElement>("Setup prompt");
  expect(prompt.value).toContain("https://panel.example.test/mcp");
  expect(prompt.value).toContain(secret);
  expect(prompt.value).toContain("Authorization: Bearer " + secret);
  expect(document.body.textContent).not.toContain("Assistant client");
  expect(document.querySelector("select[name=client]")).toBeNull();
  await click("Copy text");
  expect(writeText).toHaveBeenCalledWith(prompt.value);
  expect(document.body.textContent).toContain("Setup prompt copied.");
  writeText.mockRejectedValueOnce(new Error("Clipboard unavailable"));
  await click("Copy text");
  expect(document.body.textContent).toContain(
    "Copy the prompt from the text field.",
  );
  await click("Done");
  expect(document.querySelector("code")).toBeNull();
  await create("extra");
  expect(document.body.textContent).toContain("(5)");
  expect(document.querySelector("code")).toBeNull();
  expect(screen.queryByLabelText("Setup prompt")).toBeNull();
  expect(document.querySelectorAll("form select")).toHaveLength(1);

  await click("Rename");
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Key name"), {
    target: { value: "Renamed" },
  });
  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: "Save name" }));
  });
  await screen.findByRole("heading", { name: "Renamed" });
  await click("Suspend");
  await click("Resume");
  await click("Remove");
  const confirm = await screen.findByRole("dialog");
  expect(requests).toHaveLength(7);
  await act(async () => {
    fireEvent.click(
      within(confirm).getByRole("button", { name: "Remove key" }),
    );
  });
  await waitFor(() => expect(screen.getByText("Removed")).toBeTruthy());
  expect(requests).toHaveLength(8);
  expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
});

it("keeps every one-time key on the page until Done", async () => {
  const row = (name: string) => ({
    id: crypto.randomUUID(),
    name,
    state: "active",
    createdAt: new Date().toISOString(),
    expiresAt: null,
    protectionPending: false,
  });
  const older = row("older");
  const secrets = ["a", "b"].map((letter) => `cdm_${letter.repeat(43)}`);
  let issued = 0;
  respond.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.url.endsWith("/account/mcp-operations"))
      return Response.json([]);
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified: true, csrfToken: "proof" });
    if (request.method === "GET") return Response.json([older]);
    const command = (await request.json()) as { action: string };
    if (command.action !== "issue")
      return Response.json({
        status: "changed",
        credential: { ...older, state: "inactive" },
      });
    const secret = secrets[issued++];
    if (!secret) return Response.json({ status: "limit", limit: 2 });
    return Response.json({
      status: "issued",
      credential: row("new"),
      secret,
      endpoint: "https://panel.example.test/mcp",
    });
  });
  render(
    <PanelIntlProvider>
      <AssistantCredentialsPage />
    </PanelIntlProvider>,
  );
  await screen.findByRole("heading", { name: "older" });
  const create = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Connect assistant" }));
    const form = screen.getByRole("form");
    fireEvent.change(within(form).getByLabelText("Key name"), {
      target: { value: "new" },
    });
    await act(async () => {
      fireEvent.submit(form);
    });
  };
  await create();
  expect(screen.getByText(secrets[0]!)).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Suspend" }));
  });
  expect(document.body.textContent).toContain("Key updated.");
  expect(screen.getByText(secrets[0]!)).toBeTruthy();
  await create();
  expect(screen.getByText(secrets[0]!)).toBeTruthy();
  expect(screen.getByText(secrets[1]!)).toBeTruthy();
  await create();
  expect(document.body.textContent).toContain("(2)");
  expect(screen.getByText(secrets[1]!)).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]!);
  expect(screen.queryByText(secrets[1]!)).toBeNull();
  expect(screen.getByText(secrets[0]!)).toBeTruthy();
});
