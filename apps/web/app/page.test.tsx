import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import Layout from "./layout";
import Home from "./page";
import TurkishHome from "./tr/page";

it("renders the default landing with a localized account link and publishing workflow", () => {
  const html = renderToStaticMarkup(Layout({ children: Home() }));
  expect(html).toContain('<main lang="en">');
  expect(html).toContain("Publish websites with your AI assistant");
  expect(html).toContain('href="/account?language=en"');
  expect(html).toContain('href="/tr"');
  expect(html).toContain("Publish a version or restore an earlier one.");
});

it("renders Turkish content with a link back to English", () => {
  const html = renderToStaticMarkup(Layout({ children: TurkishHome() }));
  expect(html).toContain('<main lang="tr">');
  expect(html).toContain("Yapay zekâ asistanınla web siteleri yayınla");
  expect(html).toContain('href="/account?language=tr"');
  expect(html).toContain('href="/"');
});
