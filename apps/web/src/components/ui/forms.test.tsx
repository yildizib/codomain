// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { Bell } from "lucide-react";
import { afterEach, expect, it } from "vitest";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { Field } from "./field";
import { IconButton } from "./icon-button";
import { Input } from "./input";
import { Select } from "./select";
import { Textarea } from "./textarea";

afterEach(cleanup);

it("renders every button variant 44px tall with the design colours", () => {
  render(
    <>
      <Button>Default</Button>
      <Button variant="primary">Primary</Button>
      <Button variant="danger">Danger</Button>
      <Button variant="quiet">Quiet</Button>
      <Button variant="link">Link</Button>
    </>,
  );
  for (const name of ["Default", "Primary", "Danger", "Quiet"])
    expect(screen.getByRole("button", { name }).className).toContain(
      "min-h-11",
    );
  // The link look reaches 44px with 10px padding, as in the design.
  expect(screen.getByRole("button", { name: "Link" }).className).toContain(
    "py-2.5",
  );
  expect(screen.getByRole("button", { name: "Primary" }).className).toContain(
    "bg-primary",
  );
  expect(screen.getByRole("button", { name: "Danger" }).className).toContain(
    "text-danger",
  );
  expect(screen.getByRole("button", { name: "Link" }).className).toContain(
    "underline",
  );
  expect(
    screen.getByRole("button", { name: "Default" }).getAttribute("type"),
  ).toBe("button");
});

it("can render a real link with the button look", () => {
  render(
    <Button asChild variant="primary">
      <a href="/sites">Sites</a>
    </Button>,
  );
  const link = screen.getByRole("link", { name: "Sites" });
  expect(link.getAttribute("href")).toBe("/sites");
  expect(link.className).toContain("bg-primary");
});

it("names an icon button and marks an unread dot", () => {
  render(
    <IconButton label="Notifications" dot>
      <Bell />
    </IconButton>,
  );
  const button = screen.getByRole("button", { name: "Notifications" });
  expect(button.className).toContain("size-11");
  expect(button.querySelector("[data-dot]")?.getAttribute("aria-hidden")).toBe(
    "true",
  );
});

it("wires label, hint and error to the control", () => {
  render(
    <Field label="Email" hint="We never share it" error="Enter a valid email">
      <Input name="email" />
    </Field>,
  );
  const input = screen.getByLabelText("Email");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  const described = (input.getAttribute("aria-describedby") ?? "").split(" ");
  expect(described).toHaveLength(2);
  const texts = described.map((id) => document.getElementById(id)?.textContent);
  expect(texts).toEqual(["We never share it", "Enter a valid email"]);
  expect(screen.getByRole("alert").textContent).toBe("Enter a valid email");
  expect(input.className).toContain("min-h-[46px]");
});

it("does not mark a valid field as invalid", () => {
  render(
    <Field label="Name">
      <Input name="name" />
    </Field>,
  );
  const input = screen.getByLabelText("Name");
  expect(input.getAttribute("aria-invalid")).toBeNull();
  expect(input.getAttribute("aria-describedby")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("wires Textarea and Select the same way", () => {
  render(
    <>
      <Field label="Notes" error="Too long">
        <Textarea />
      </Field>
      <Field label="Plan" hint="Pick one">
        <Select defaultValue="b">
          <option value="a">A</option>
          <option value="b">B</option>
        </Select>
      </Field>
    </>,
  );
  expect(screen.getByLabelText("Notes").getAttribute("aria-invalid")).toBe(
    "true",
  );
  const select = screen.getByLabelText("Plan");
  expect(select.tagName).toBe("SELECT");
  expect(
    document.getElementById(select.getAttribute("aria-describedby") ?? "")
      ?.textContent,
  ).toBe("Pick one");
});

it("renders a checkbox with its own label, hint and error", () => {
  render(
    <Checkbox
      label="I accept the terms"
      hint="Required"
      error="Accept to continue"
    />,
  );
  const box = screen.getByRole("checkbox", { name: "I accept the terms" });
  expect(box.getAttribute("aria-invalid")).toBe("true");
  expect((box.getAttribute("aria-describedby") ?? "").split(" ")).toHaveLength(
    2,
  );
  expect(screen.getByRole("alert").textContent).toBe("Accept to continue");
});
