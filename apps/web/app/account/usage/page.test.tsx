// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { rememberCustomerLanguage } from "../../../src/customer-language";
import { PanelIntlProvider } from "../../../src/i18n/provider";
import UsagePage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/account/usage" }));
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
afterEach(cleanup);

const siteId = crypto.randomUUID();
const total = {
  requests: "2",
  pageViews: "1",
  confirmedBytes: "9007199254740993",
};

function serve(queries: URLSearchParams[], failThird = false) {
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request.");
    const url = new URL(request.url);
    if (url.pathname.endsWith("/sites/lifecycle"))
      return Response.json([
        {
          id: siteId,
          name: "Atlas",
          state: "online",
          traffic: { month: "2027-03", usedBytes: "90", limitBytes: "100" },
        },
        { id: crypto.randomUUID(), name: "Trashed", state: "trash" },
      ]);
    if (url.pathname.endsWith("/account/storage"))
      return Response.json({
        usedBytes: "312000000",
        availableBytes: "688000000",
        totalBytes: "1000000000",
      });
    queries.push(url.searchParams);
    if (failThird && queries.length === 3)
      return new Response(null, { status: 503 });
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
        { start: "2027-03-02T00:00:00.000Z", surface: "live", ...total },
      ],
    });
  });
}

const mount = () =>
  render(
    <PanelIntlProvider>
      <UsagePage />
    </PanelIntlProvider>,
  );

it("shows traffic, storage and visits with text alternatives", async () => {
  const queries: URLSearchParams[] = [];
  serve(queries);
  mount();
  expect(screen.getByRole("heading", { level: 1, name: "Usage" })).toBeTruthy();
  await screen.findByText("312 MB");
  expect(screen.getByText("/ 1 GB")).toBeTruthy();
  expect(screen.getByText(/Each site has 100 B a month/)).toBeTruthy();
  expect(screen.getByRole("progressbar", { name: "Storage" })).toBeTruthy();
  expect(screen.getByText("90 B / 100 B")).toBeTruthy();
  // With a shared pool other sites can close too, so "only" would be wrong.
  expect(screen.getByText(/this site closes until/).textContent).not.toContain(
    "only",
  );
  expect(await screen.findByText(/Last update 12:15 PM \(UTC\)/)).toBeTruthy();
  expect(screen.queryByText("Trashed")).toBeNull();
  await screen.findByText("Peak day: 1 view");
  expect(queries[0]?.has("siteId")).toBe(false);
  expect(queries[0]?.get("period")).toBe("day");
  expect(document.body.textContent).toContain("9,007,199,254,740,993");
  expect(screen.getByRole("img").getAttribute("aria-label")).toContain(
    "Mar 1, 2027",
  );
  expect(screen.getByRole("table", { name: "Visit details" })).toBeTruthy();
});

it("applies filters as they change, localizes results and reports failures", async () => {
  const queries: URLSearchParams[] = [];
  serve(queries, true);
  mount();
  await screen.findByText("Peak day: 1 view");
  await act(async () => rememberCustomerLanguage("tr"));
  const choose = (label: string, value: string) =>
    act(async () => {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    });
  await choose("Site", siteId);
  await waitFor(() => expect(queries[1]?.get("siteId")).toBe(siteId));
  expect(document.body.textContent).toContain("Atlas: %90 eşiğine ulaştı");
  expect(document.body.textContent).toContain("Son güncelleme");
  expect(
    screen.getByRole("table", { name: "Ziyaret ayrıntıları" }).textContent,
  ).toContain("Önizleme");
  await choose("Nerede", "preview");
  await waitFor(() => expect(queries[2]?.get("surface")).toBe("preview"));
  expect(queries[1]?.get("from")).toMatch(/T00:00:00Z$/);
  await screen.findByText(/Kullanım yüklenemedi/);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(document.querySelector("tbody")).toBeNull();
  await choose("Gruplama", "month");
  await waitFor(() => expect(queries[3]?.get("period")).toBe("month"));
  expect(await screen.findByText(/En yüksek ay/)).toBeTruthy();
  await choose("Gruplama", "hour");
  expect(await screen.findByText(/En yüksek saat/)).toBeTruthy();
  expect(screen.getByRole("img").getAttribute("aria-label")).toContain("00:00");
  await choose("Dönem", "custom");
  expect(screen.getByLabelText("Başlangıç (UTC)")).toBeTruthy();
  expect(screen.getByLabelText("Bitiş (UTC, dahil değil)")).toBeTruthy();
});

it("rejects a custom range that ends before it starts", async () => {
  const queries: URLSearchParams[] = [];
  serve(queries);
  mount();
  await screen.findByText("Peak day: 1 view");
  await act(async () => {
    fireEvent.change(screen.getByLabelText("Period"), {
      target: { value: "custom" },
    });
  });
  const from = screen.getByLabelText("From (UTC)");
  const until = screen.getByLabelText("Until (UTC, not included)");
  await act(async () => {
    fireEvent.change(from, { target: { value: "2027-03-05" } });
    fireEvent.change(until, { target: { value: "2027-03-01" } });
  });
  expect(
    screen.getByText("Choose an end date after the start date."),
  ).toBeTruthy();
  const count = queries.length;
  await act(async () => {
    fireEvent.change(until, { target: { value: "2027-03-09" } });
  });
  await waitFor(() => expect(queries.length).toBe(count + 1));
});
