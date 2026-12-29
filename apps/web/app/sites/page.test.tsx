import { Window } from "happy-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import CreateSitePage from "./page";

const response = vi.fn<typeof fetch>();
vi.mock("../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/api-client")>();
  return {
    createPanelApi: () => {
      const api = original.createPanelApi("http://localhost");
      api.use({ onRequest: ({ request }) => response(request) });
      return api;
    },
  };
});

it("keeps the retry key after a lost response and requires explicit selection and submission of an alternative", async () => {
  const browser = new Window({ url: "http://localhost/sites" });
  browser.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", browser);
  vi.stubGlobal("self", browser);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("FormData", browser.FormData);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.querySelector("div")!);
  const attempts: { key: string | null; label: string }[] = [];
  let verified = false;
  response.mockImplementation(async (request) => {
    if (!(request instanceof Request))
      throw new Error("Expected HTTP request.");
    if (request.method === "GET")
      return Response.json({ verified, csrfToken: "proof" });
    const body = (await request.json()) as { label: string };
    attempts.push({
      key: request.headers.get("Idempotency-Key"),
      label: body.label,
    });
    expect(request.headers.get("X-CSRF-Token")).toBe("proof");
    if (attempts.length === 1) throw new Error("Connection lost");
    if (attempts.length === 2)
      return Response.json({
        status: "address-unavailable",
        suggestions: ["atlas-2", "atlas-3", "atlas-4", "atlas-5", "atlas-6"],
      });
    if (attempts.length === 3)
      return Response.json({
        status: "created",
        hostname: "atlas-2.example.test",
      });
    return Response.json({ status: "capacity", inUse: 5, limit: 5 });
  });
  async function submit() {
    await act(async () => {
      const label =
        document.querySelector<HTMLInputElement>("input[name=label]")!;
      if (label.value === "") label.value = "atlas";
      document.querySelector<HTMLFormElement>("form")!.requestSubmit();
    });
  }
  try {
    await act(async () => root.render(<CreateSitePage />));
    document.querySelector<HTMLInputElement>("input[name=name]")!.value =
      "Atlas";
    const label =
      document.querySelector<HTMLInputElement>("input[name=label]")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        browser.HTMLInputElement.prototype,
        "value",
      )?.set?.call(label, "atlas");
      label.dispatchEvent(
        new browser.Event("input", { bubbles: true }) as unknown as Event,
      );
    });
    await submit();
    expect(document.querySelector(".legacy [role=alert]")?.textContent).toMatch(
      /Sign in/,
    );
    verified = true;
    await submit();
    expect(document.querySelector(".legacy [role=alert]")?.textContent).toMatch(
      /Try again/,
    );
    await submit();
    expect(attempts[1]).toEqual(attempts[0]);
    expect(attempts[0]?.key).toMatch(/^[a-f0-9-]{36}$/);
    const alternative = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "atlas-2",
    );
    expect(alternative).toBeDefined();
    await act(async () => alternative!.click());
    expect(attempts).toHaveLength(2);
    await submit();
    expect(attempts[2]?.label).toBe("atlas-2");
    expect(attempts[2]?.key).not.toBe(attempts[1]?.key);
    expect(document.querySelector("[role=status]")?.textContent).toContain(
      "atlas-2.example.test",
    );
    await submit();
    expect(
      document.querySelector(".legacy [role=alert]")?.textContent,
    ).toContain("(5/5)");
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    vi.unstubAllGlobals();
  }
});
