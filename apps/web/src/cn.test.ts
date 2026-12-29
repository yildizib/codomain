import { expect, it } from "vitest";
import { cn } from "./cn";

it("joins class names and lets the last Tailwind utility win", () => {
  expect(cn("px-2 py-1", false, "px-4")).toBe("py-1 px-4");
});
