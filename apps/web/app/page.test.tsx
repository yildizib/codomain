import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import Layout from "./layout";
import Home from "./page";

it("renders the foundation page with the default language", () => {
  expect(renderToStaticMarkup(Layout({ children: Home() }))).toContain(
    '<html lang="en"><head></head><body><main><h1>Codomain</h1></main>',
  );
});
