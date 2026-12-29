// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  appearanceBootScript,
  readAppearance,
  saveAppearance,
} from "./appearance";
import { AppearanceSelect } from "./components/appearance-select";

beforeEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.appearance;
  document.documentElement.lang = "en";
});
afterEach(cleanup);

function boot(path = "/account", languages: string[] = ["en-US"]) {
  (
    window as unknown as { happyDOM: { setURL(url: string): void } }
  ).happyDOM.setURL(`http://localhost${path}`);
  Object.defineProperty(window.navigator, "languages", {
    value: languages,
    configurable: true,
  });
  new Function(appearanceBootScript)();
}

it("applies a saved dark or light choice before the first paint", () => {
  window.localStorage.setItem("codomain-appearance", "dark");
  boot();
  expect(document.documentElement.dataset.appearance).toBe("dark");
  window.localStorage.setItem("codomain-appearance", "light");
  boot();
  expect(document.documentElement.dataset.appearance).toBe("light");
});

it("leaves the theme to the system without a valid saved choice", () => {
  window.localStorage.setItem("codomain-appearance", "purple");
  boot();
  expect(document.documentElement.dataset.appearance).toBeUndefined();
});

it("sets the page language from the saved language, then the browser", () => {
  window.localStorage.setItem("codomain-language", "tr");
  boot();
  expect(document.documentElement.lang).toBe("tr");
  window.localStorage.clear();
  boot("/account", ["de-DE", "tr-TR"]);
  expect(document.documentElement.lang).toBe("tr");
  boot("/account", ["de-DE"]);
  expect(document.documentElement.lang).toBe("en");
});

it("uses English on the English landing page", () => {
  window.localStorage.setItem("codomain-language", "tr");
  boot("/", ["tr-TR"]);
  expect(document.documentElement.lang).toBe("en");
});

it("uses Turkish on the Turkish landing page", () => {
  window.localStorage.setItem("codomain-language", "en");
  boot("/tr");
  expect(document.documentElement.lang).toBe("tr");
});

it("does not break the page when storage is blocked", () => {
  const original = Object.getOwnPropertyDescriptor(window, "localStorage");
  Object.defineProperty(window, "localStorage", {
    get() {
      throw new Error("blocked");
    },
    configurable: true,
  });
  try {
    expect(() => boot()).not.toThrow();
  } finally {
    if (original) Object.defineProperty(window, "localStorage", original);
  }
});

it("saves and reads the choice under the existing key", () => {
  expect(readAppearance()).toBe("system");
  saveAppearance("dark");
  expect(window.localStorage.getItem("codomain-appearance")).toBe("dark");
  expect(document.documentElement.dataset.appearance).toBe("dark");
  expect(readAppearance()).toBe("dark");
  saveAppearance("system");
  expect(document.documentElement.dataset.appearance).toBeUndefined();
  expect(readAppearance()).toBe("system");
});

it("offers System, Light and Dark and remembers the pick", () => {
  window.localStorage.setItem("codomain-appearance", "dark");
  render(
    <AppearanceSelect
      label="Appearance"
      options={{ system: "System", light: "Light", dark: "Dark" }}
    />,
  );
  const select = screen.getByLabelText("Appearance") as HTMLSelectElement;
  expect(select.value).toBe("dark");
  fireEvent.change(select, { target: { value: "light" } });
  expect(document.documentElement.dataset.appearance).toBe("light");
  expect(window.localStorage.getItem("codomain-appearance")).toBe("light");
  expect(
    screen.getAllByRole("option").map((option) => option.textContent),
  ).toEqual(["System", "Light", "Dark"]);
});

it("keeps a choice for this page when the browser blocks storage", () => {
  const blocked = vi.spyOn(window, "localStorage", "get");
  blocked.mockImplementation(() => {
    throw new Error("blocked");
  });
  try {
    expect(readAppearance()).toBe("system");
    saveAppearance("dark");
    expect(document.documentElement.dataset.appearance).toBe("dark");
    expect(readAppearance()).toBe("dark");
  } finally {
    blocked.mockRestore();
    saveAppearance("system");
  }
});
