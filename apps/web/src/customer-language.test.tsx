// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  rememberCustomerLanguage,
  useCustomerLanguage,
  useLanguageValue,
} from "./customer-language";

vi.mock("./api-client", () => ({
  createPanelApi: () => ({ GET: () => Promise.resolve({ data: undefined }) }),
}));

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

function Value() {
  return <p>{useLanguageValue()}</p>;
}
function Hook() {
  const [language] = useCustomerLanguage();
  return <output>{language}</output>;
}

it("keeps every reader of the language in step", () => {
  render(
    <>
      <Value />
      <Hook />
    </>,
  );
  expect(screen.getByText("en", { selector: "p" })).toBeTruthy();
  act(() => rememberCustomerLanguage("tr"));
  expect(screen.getByText("tr", { selector: "p" })).toBeTruthy();
  expect(screen.getByText("tr", { selector: "output" })).toBeTruthy();
  expect(window.localStorage.getItem("codomain-language")).toBe("tr");
});
