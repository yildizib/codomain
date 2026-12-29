// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "./dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";
import { ToastProvider, useToast } from "./toast";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("opens a named dialog that is a bottom sheet on mobile", () => {
  render(
    <Dialog>
      <DialogTrigger asChild>
        <button type="button">Delete</button>
      </DialogTrigger>
      <DialogContent
        title="Delete the site?"
        description="You can restore it for 7 days."
        closeLabel="Close"
      >
        <p>Body</p>
        <DialogFooter>
          <DialogClose asChild>
            <button type="button">Keep</button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  const dialog = screen.getByRole("dialog", { name: "Delete the site?" });
  expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
  expect(dialog.className).toContain("rounded-t-panel");
  expect(dialog.className).toContain("desk:rounded-panel");
  expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Keep" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("shows one tab panel at a time", () => {
  render(
    <Tabs defaultValue="versions">
      <TabsList label="Site sections">
        <TabsTrigger value="versions">Versions</TabsTrigger>
        <TabsTrigger value="seo">SEO</TabsTrigger>
      </TabsList>
      <TabsContent value="versions">Version list</TabsContent>
      <TabsContent value="seo">SEO list</TabsContent>
    </Tabs>,
  );
  expect(screen.getByRole("tablist", { name: "Site sections" })).toBeTruthy();
  expect(
    screen.getByRole("tab", { name: "Versions" }).getAttribute("aria-selected"),
  ).toBe("true");
  expect(screen.getByText("Version list")).toBeTruthy();
  expect(screen.queryByText("SEO list")).toBeNull();
});

function Trigger() {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.show("Copied")}>
      Copy
    </button>
  );
}

it("announces a toast in a status region and removes it later", () => {
  render(
    <ToastProvider>
      <Trigger />
    </ToastProvider>,
  );
  const region = screen.getByRole("status");
  expect(region.textContent).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Copy" }));
  expect(region.textContent).toBe("Copied");
  act(() => {
    vi.advanceTimersByTime(6000);
  });
  expect(region.textContent).toBe("");
});

it("returns focus to the opener when a controlled dialog closes", async () => {
  function Controlled() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open it</button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent title="Title" description="Body" closeLabel="Close">
            <button>Inside</button>
          </DialogContent>
        </Dialog>
      </>
    );
  }
  render(<Controlled />);
  const opener = screen.getByText("Open it");
  opener.focus();
  await act(async () => opener.click());
  expect(screen.getByRole("dialog")).toBeTruthy();
  await act(async () => {
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  });
  await act(async () => {
    vi.runAllTimers();
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(opener);
});
