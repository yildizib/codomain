import { Window } from "happy-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import UsagePage from "./page";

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

it("loads an account report, applies owned-site and surface filters, and renders localized results", async () => {
  const browser = new Window({ url: "http://localhost/account/usage" });
  browser.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", browser);
  vi.stubGlobal("self", browser);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.querySelector("div")!);
  const siteId = crypto.randomUUID();
  const queries: URLSearchParams[] = [];
  const total = {
    requests: "2",
    pageViews: "1",
    confirmedBytes: "9007199254740993",
  };
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request.");
    const url = new URL(request.url);
    if (url.pathname.endsWith("/account/profile"))
      return Response.json({ email: "atlas@example.test", language: "en" });
    if (url.pathname.endsWith("/sites/lifecycle"))
      return Response.json([
        { id: siteId, name: "Atlas", state: "online" },
        { id: crypto.randomUUID(), name: "Trashed", state: "trash" },
      ]);
    queries.push(url.searchParams);
    if (queries.length === 3) return new Response(null, { status: 503 });
    return Response.json({
      refreshedAt: "2027-03-01T12:15:00.000Z",
      totals: total,
      trafficNotices: [
        {
          scope: "site",
          siteId,
          threshold: 90,
          month: "2027-03",
          usedBytes: "90",
          limitBytes: "100",
          occurredAt: "2027-03-01T12:15:00Z",
        },
      ],
      buckets: [
        { start: "2027-03-01T00:00:00.000Z", surface: "preview", ...total },
      ],
    });
  });
  try {
    await act(async () => root.render(<UsagePage />));
    expect(queries[0]?.has("siteId")).toBe(false);
    expect(queries[0]?.get("period")).toBe("day");
    expect(document.body.textContent).toContain("9,007,199,254,740,993");
    expect(document.body.textContent).not.toContain("Trashed");
    const [language, site, period, surface] = [
      ...document.querySelectorAll("select"),
    ];
    const change = (select: HTMLSelectElement | undefined, value: string) =>
      act(async () => {
        if (!select) throw new Error("Expected a filter control.");
        select.value = value;
        select.dispatchEvent(
          new browser.Event("change", { bubbles: true }) as unknown as Event,
        );
      });
    await change(language, "tr");
    await change(site, siteId);
    await change(period, "month");
    await change(surface, "preview");
    const submit = () =>
      act(async () => {
        document.querySelector("form")?.dispatchEvent(
          new browser.Event("submit", {
            bubbles: true,
            cancelable: true,
          }) as unknown as Event,
        );
      });
    await submit();
    expect(queries[1]?.get("siteId")).toBe(siteId);
    expect(queries[1]?.get("period")).toBe("month");
    expect(queries[1]?.get("surface")).toBe("preview");
    expect(queries[1]?.get("from")).toMatch(/T00:00:00Z$/);
    expect(document.body.textContent).toContain("Son yenileme (UTC)");
    expect(document.querySelector("tbody")?.textContent).toContain("Önizleme");
    expect(document.body.textContent).toContain("Atlas: %90 eşiğine ulaştı");
    await submit();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "Kullanım yüklenemedi",
    );
    expect(document.querySelector("tbody")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    await browser.close();
    vi.unstubAllGlobals();
  }
});
