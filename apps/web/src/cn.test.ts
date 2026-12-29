import { expect, it } from "vitest";
import { cn } from "./cn";

it("joins class names and lets the last Tailwind utility win", () => {
  expect(cn("px-2 py-1", false, "px-4")).toBe("py-1 px-4");
});

it("keeps a custom font size next to a text colour", () => {
  expect(cn("text-h2 text-ink")).toBe("text-h2 text-ink");
  expect(cn("text-small text-muted", "text-caption")).toBe(
    "text-muted text-caption",
  );
});
