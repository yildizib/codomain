// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import Layout from "./layout";
import Home from "./page";
import TurkishHome from "./tr/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
afterEach(cleanup);

it("renders the default landing with a localized account link and the approval promise", () => {
  const html = renderToStaticMarkup(Layout({ children: Home() }));
  expect(html).toContain('<main lang="en"');
  expect(html).toContain(
    "Let your assistant build the site. You decide what goes live.",
  );
  expect(html).toContain('href="/account?language=en"');
  expect(html).toContain('href="/tr"');
  expect(html).toContain("Static sites such as company pages");
  expect(html).not.toContain("Claude Code");
});

it("renders Turkish content with a link back to English", () => {
  const html = renderToStaticMarkup(Layout({ children: TurkishHome() }));
  expect(html).toContain('<main lang="tr"');
  expect(html).toContain("Siteni asistanın yapsın, yayın kararı sende kalsın.");
  expect(html).toContain('href="/account?language=tr"');
  expect(html).toContain('href="/"');
});

it("opens registration from the start button and shows one demo step at a time", () => {
  const view = render(Home());
  expect(
    view.container.querySelector(
      'a[href="/account?language=en&mode=register"]',
    ),
  ).not.toBeNull();
  expect(view.getByText(/Open the link to take a look/)).toBeTruthy();
  fireEvent.click(view.getByRole("tab", { name: "Publish" }));
  expect(view.getByText(/V5 is live/)).toBeTruthy();
  expect(view.queryByText(/Open the link to take a look/)).toBeNull();
});
