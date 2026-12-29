import { Window } from "happy-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import AssistantCredentialsPage from "./page";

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

it("keeps the issuance retry key, renders a secret only when disclosed, and manages credential state", async () => {
  const browser = new Window({ url: "http://localhost/account/assistants" });
  browser.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", browser);
  vi.stubGlobal("self", browser);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("FormData", browser.FormData);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const confirm = vi.fn().mockReturnValue(true);
  Object.defineProperty(browser, "confirm", { value: confirm });
  const root = createRoot(document.querySelector("div")!);
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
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
  const requests: (string | null)[] = [];
  let completed = false;
  const eventStream = new EventTarget();
  const close = vi.fn();
  Object.defineProperty(browser, "EventSource", {
    value: class {
      addEventListener = eventStream.addEventListener.bind(eventStream);
      close = close;
    },
  });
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
  const findButton = (name: string) =>
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent === name,
    );
  const click = (name: string) => act(async () => findButton(name)!.click());
  const submit = (selector: string, name: string) =>
    act(async () => {
      const form = document.querySelector<HTMLFormElement>(selector)!;
      form.querySelector<HTMLInputElement>("input[name=name]")!.value = name;
      form.requestSubmit();
    });
  try {
    await act(async () => root.render(<AssistantCredentialsPage />));
    expect(document.querySelector("progress")).toBeNull();
    completed = true;
    await act(async () => eventStream.dispatchEvent(new Event("jobs.changed")));
    expect(document.querySelector("progress")?.getAttribute("value")).toBe(
      "100",
    );
    await submit(".legacy > form", "work");
    expect(requests).toHaveLength(0);
    verified = true;
    await submit(".legacy > form", "work");
    expect(document.querySelector("[role=alert]")).not.toBeNull();
    await submit(".legacy > form", "work");
    expect(requests[1]).toBe(requests[0]);
    expect(document.querySelector("code")).toBeNull();
    expect(document.querySelector("[role=status]")?.textContent).toContain(
      "already created",
    );
    await submit(".legacy > form", "work");
    expect(document.querySelector("code")?.textContent).toBe(secret);
    expect(document.querySelector("textarea")?.value).toContain(
      "https://panel.example.test/mcp",
    );
    expect(document.querySelector("textarea")?.value).toContain(secret);
    expect(document.querySelector("textarea")?.value).toContain(
      "Authorization: Bearer " + secret,
    );
    expect(document.body.textContent).not.toContain("Assistant client");
    expect(document.querySelector("select[name=client]")).toBeNull();
    expect(document.querySelectorAll("form select")).toHaveLength(1);
    await click("Copy setup prompt");
    expect(writeText).toHaveBeenCalledWith(
      document.querySelector("textarea")?.value,
    );
    expect(document.body.textContent).toContain("Setup prompt copied.");
    writeText.mockRejectedValueOnce(new Error("Clipboard unavailable"));
    await click("Copy setup prompt");
    expect(document.body.textContent).toContain(
      "Copy the prompt from the text field.",
    );
    await submit(".legacy > form", "extra");
    expect(document.querySelector("[role=status]")?.textContent).toContain(
      "(5)",
    );
    expect(document.querySelector("code")).toBeNull();
    expect(document.querySelector("textarea")).toBeNull();
    await submit("section form", "Renamed");
    expect(document.querySelector("h2")?.textContent).toBe("Renamed");
    await click("Deactivate");
    await click("Reactivate");
    await click("Revoke");
    expect(confirm).toHaveBeenCalledOnce();
    expect(document.querySelector("section p")?.textContent).toContain(
      "Revoked",
    );
    expect(findButton("Reactivate")).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    vi.unstubAllGlobals();
  }
});
