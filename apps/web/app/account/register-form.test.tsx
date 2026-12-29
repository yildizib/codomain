// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../src/i18n/provider";
import { RegisterForm } from "./register-form";

vi.mock("next/navigation", () => ({ usePathname: () => "/account" }));
afterEach(cleanup);

function renderForm(policies?: { terms: string; privacy: string }) {
  const onSubmit = vi.fn();
  render(
    <PanelIntlProvider>
      <RegisterForm
        busy={false}
        onGoogle={() => undefined}
        onSubmit={onSubmit}
        onMode={() => undefined}
        policies={policies}
      />
    </PanelIntlProvider>,
  );
  return onSubmit;
}

it("ticks a policy after the customer reads and accepts it", () => {
  renderForm({ terms: "terms-v1", privacy: "privacy-v1" });
  const terms = screen.getByRole<HTMLInputElement>("checkbox", {
    name: "I accept the terms of use",
  });
  expect(terms.checked).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Read Terms of use" }));
  const dialog = screen.getByRole("dialog", { name: "Terms of use" });
  expect(dialog.textContent).toContain("Draft text.");
  fireEvent.click(
    screen.getByRole("button", { name: "I've read it and accept" }),
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(terms.checked).toBe(true);
});

it("blocks registration while the policies are unavailable", () => {
  renderForm();
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "Create my account" })
      .disabled,
  ).toBe(true);
  expect(screen.getByRole("alert").textContent).toContain(
    "could not be loaded",
  );
});
