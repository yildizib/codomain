// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  rememberCustomerLanguage,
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
function Other() {
  return <output>{useLanguageValue()}</output>;
}

it("keeps every reader of the language in step", () => {
  render(
    <>
      <Value />
      <Other />
    </>,
  );
  expect(screen.getByText("en", { selector: "p" })).toBeTruthy();
  act(() => rememberCustomerLanguage("tr"));
  expect(screen.getByText("tr", { selector: "p" })).toBeTruthy();
  expect(screen.getByText("tr", { selector: "output" })).toBeTruthy();
  expect(window.localStorage.getItem("codomain-language")).toBe("tr");
});

it("still changes the language on this page when the browser blocks storage", () => {
  const blocked = vi.spyOn(window, "localStorage", "get");
  blocked.mockImplementation(() => {
    throw new Error("blocked");
  });
  try {
    render(<Value />);
    expect(screen.getByText("en")).toBeTruthy();
    act(() => rememberCustomerLanguage("tr"));
    expect(screen.getByText("tr")).toBeTruthy();
  } finally {
    blocked.mockRestore();
    act(() => rememberCustomerLanguage("en"));
  }
});

it("prefers the newest choice when only writing fails", () => {
  const full = vi.spyOn(window, "localStorage", "get").mockReturnValue({
    getItem: () => "en",
    setItem: () => {
      throw new Error("quota");
    },
  } as unknown as Storage);
  try {
    render(<Value />);
    act(() => rememberCustomerLanguage("tr"));
    expect(screen.getByText("tr")).toBeTruthy();
  } finally {
    full.mockRestore();
    act(() => rememberCustomerLanguage("en"));
  }
});
