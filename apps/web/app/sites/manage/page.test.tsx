import { Window } from "happy-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import ManageSitesPage from "./page";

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

it("requires explicit alternative selection and canonical deletion confirmation after offline restoration", async () => {
  const browser = new Window({ url: "http://localhost/sites/manage" });
  browser.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", browser);
  vi.stubGlobal("self", browser);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("FormData", browser.FormData);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.querySelector("div")!);
  const id = crypto.randomUUID();
  let site = {
    id,
    state: "online",
    name: "Atlas",
    label: "atlas",
    hostname: "atlas.example.test",
    trashExpiresAt: null as string | null,
  };
  let catalogFailure = true;
  let verified = false;
  const attempts: {
    key: string | null;
    action: string;
    label?: string;
    confirmation?: string;
  }[] = [];
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected HTTP request");
    if (request.method === "GET") {
      if (request.url.endsWith("/account/session"))
        return Response.json({ verified, csrfToken: "proof" });
      if (catalogFailure) throw new Error("Connection lost");
      return Response.json([site]);
    }
    const body = (await request.json()) as {
      action: string;
      label?: string;
      confirmation?: string;
    };
    expect(request.headers.get("X-CSRF-Token")).toBe("proof");
    attempts.push({ key: request.headers.get("Idempotency-Key"), ...body });
    if (attempts.length === 1) throw new Error("Connection lost");
    if (body.action === "rename") {
      if (body.label === "panel")
        return Response.json({
          status: "address-unavailable",
          suggestions: ["panel-2", "panel-3", "panel-4", "panel-5", "panel-6"],
        });
      site = { ...site, label: "panel-2", hostname: "panel-2.example.test" };
      return Response.json({
        status: "changed",
        label: site.label,
        hostname: site.hostname,
      });
    }
    if (body.action === "trash") {
      const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
      site = { ...site, state: "trash", trashExpiresAt: expiresAt };
      return Response.json({ status: "trashed", expiresAt });
    }
    if (body.action === "restore") {
      if (attempts.length === 5)
        return Response.json({ status: "capacity", limit: 5, inUse: 5 });
      site = { ...site, state: "offline", trashExpiresAt: null };
      return Response.json({
        status: "restored",
        label: site.label,
        hostname: site.hostname,
      });
    }
    if (body.confirmation !== site.label)
      return Response.json({ status: "confirmation-mismatch" });
    site = { ...site, state: "purging" };
    return Response.json({ status: "deletion-pending" });
  });
  const button = (label: string) =>
    [...document.querySelectorAll("button")].find(
      (element) => element.textContent === label,
    );
  const click = (label: string) => act(async () => button(label)!.click());
  const submit = () =>
    act(async () => {
      const label =
        document.querySelector<HTMLInputElement>("input[name=label]");
      if (label?.value === "") label.value = "panel";
      document.querySelector("form")!.requestSubmit();
    });
  const fill = (name: string, value: string) =>
    act(async () => {
      const input = document.querySelector(`input[name=${name}]`);
      Object.getOwnPropertyDescriptor(
        browser.HTMLInputElement.prototype,
        "value",
      )?.set?.call(input, value);
      input!.dispatchEvent(
        new browser.Event("input", { bubbles: true }) as unknown as Event,
      );
    });
  try {
    await act(async () => root.render(<ManageSitesPage />));
    expect(document.querySelector("[role=alert]")?.textContent).toContain(
      "Try again",
    );
    catalogFailure = false;
    await click("Refresh site list");
    await fill("label", "panel");
    await submit();
    expect(attempts).toHaveLength(0);
    verified = true;
    await submit();
    expect(document.querySelector("[role=alert]")?.textContent).toContain(
      "Try again",
    );
    await submit();
    expect(attempts[1]).toEqual(attempts[0]);
    expect(document.querySelectorAll("li button")).toHaveLength(5);
    await click("panel-2");
    expect(attempts).toHaveLength(2);
    await submit();
    expect(document.body.textContent).toContain(
      "panel-2.example.test · Online",
    );
    await click("Move to trash");
    expect(document.querySelector("time")?.textContent).toContain("UTC");
    await click("Restore offline");
    expect(document.querySelector("[role=status]")?.textContent).toContain(
      "5/5",
    );
    await click("Restore offline");
    expect(document.body.textContent).toContain(
      "panel-2.example.test · Offline",
    );
    await click("Move to trash");
    await fill("confirmation", "wrong");
    await submit();
    expect(document.querySelector("[role=status]")?.textContent).toContain(
      "does not match",
    );
    await fill("confirmation", "panel-2");
    await submit();
    expect(document.body.textContent).toContain("Deletion pending protection");
    expect(button("Restore offline")).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    vi.unstubAllGlobals();
  }
});
