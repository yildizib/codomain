// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { useTranslations } from "next-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { rememberCustomerLanguage } from "../customer-language";
import { PanelIntlProvider } from "./provider";

const path = vi.hoisted(() => ({ current: "/account" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.current }));

beforeEach(() => {
  window.localStorage.clear();
  path.current = "/account";
});
afterEach(cleanup);

function Words() {
  const t = useTranslations("common");
  return <p>{t("skipToContent")}</p>;
}

it("speaks English by default and marks the page language", () => {
  render(
    <PanelIntlProvider>
      <Words />
    </PanelIntlProvider>,
  );
  expect(screen.getByText("Skip to content")).toBeTruthy();
  expect(document.documentElement.lang).toBe("en");
});

it("follows a language change and updates the page language", () => {
  render(
    <PanelIntlProvider>
      <Words />
    </PanelIntlProvider>,
  );
  act(() => rememberCustomerLanguage("tr"));
  expect(screen.getByText("İçeriğe geç")).toBeTruthy();
  expect(document.documentElement.lang).toBe("tr");
});

it("shows the Turkish landing page in Turkish whatever was saved", () => {
  window.localStorage.setItem("codomain-language", "en");
  path.current = "/tr";
  render(
    <PanelIntlProvider>
      <Words />
    </PanelIntlProvider>,
  );
  expect(screen.getByText("İçeriğe geç")).toBeTruthy();
  expect(document.documentElement.lang).toBe("tr");
});
