// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Badge } from "./badge";
import { Card } from "./card";
import { EmptyState } from "./empty-state";
import { Logo } from "./logo";
import { Notice } from "./notice";
import { Progress } from "./progress";
import { SegmentedControl } from "./segmented-control";
import { SiteTile } from "./site-tile";
import { StatusMark } from "./status-mark";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./table";

afterEach(cleanup);

it("always pairs a status shape with its text", () => {
  const shapes = {
    live: "filled-square",
    draft: "dashed-square",
    preview: "outline-square",
    off: "faint-outline-square",
    active: "filled-dot",
    inactive: "outline-dot",
    error: "triangle",
  } as const;
  for (const [kind, shape] of Object.entries(shapes)) {
    const { container, unmount } = render(
      <StatusMark
        kind={kind as keyof typeof shapes}
      >{`Label ${kind}`}</StatusMark>,
    );
    expect(screen.getByText(`Label ${kind}`)).toBeTruthy();
    const mark = container.querySelector("[data-shape]");
    expect(mark?.getAttribute("data-shape")).toBe(shape);
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    unmount();
  }
});

it("draws a site tile from the initial and hides it from screen readers", () => {
  const { container, rerender } = render(<SiteTile name="atlas Mimarlık" />);
  const tile = container.firstElementChild as HTMLElement;
  expect(tile.textContent).toBe("A");
  expect(tile.getAttribute("aria-hidden")).toBe("true");
  const tone = tile.getAttribute("data-tone");
  rerender(<SiteTile name="atlas Mimarlık" />);
  expect(
    (container.firstElementChild as HTMLElement).getAttribute("data-tone"),
  ).toBe(tone);
  rerender(<SiteTile name="  ışık" />);
  expect((container.firstElementChild as HTMLElement).textContent).toBe("I");
});

it("capitalises the initial in the active language and keeps the tone", () => {
  const { container, unmount } = render(<SiteTile name="istanbul" />);
  const tile = () => container.firstElementChild as HTMLElement;
  const tone = tile().getAttribute("data-tone");
  expect(tile().textContent).toBe("I");
  unmount();
  window.localStorage.setItem("codomain-language", "tr");
  const turkish = render(<SiteTile name="istanbul" />);
  const turkishTile = turkish.container.firstElementChild as HTMLElement;
  expect(turkishTile.textContent).toBe("İ");
  expect(turkishTile.getAttribute("data-tone")).toBe(tone);
  window.localStorage.clear();
});

it("spreads different site names over several colours", () => {
  const tones = new Set(
    [
      "Atlas",
      "Deniz Kafe",
      "Elif Arslan",
      "Mavi",
      "Portfolio",
      "Studio",
      "Kitap",
    ].map((name) => {
      const { container, unmount } = render(<SiteTile name={name} />);
      const tone = (container.firstElementChild as HTMLElement).getAttribute(
        "data-tone",
      );
      unmount();
      return tone;
    }),
  );
  expect(tones.size).toBeGreaterThan(2);
});

it("announces a progress value with its label", () => {
  render(<Progress label="Storage" value={30} max={120} />);
  const bar = screen.getByRole("progressbar", { name: "Storage" });
  expect(bar.getAttribute("aria-valuenow")).toBe("30");
  expect(bar.getAttribute("aria-valuemax")).toBe("120");
  expect(bar.querySelector("[data-fill]")?.getAttribute("style")).toContain(
    "25%",
  );
});

it("clamps a progress value", () => {
  render(<Progress label="Traffic" value={500} max={100} />);
  expect(
    screen
      .getByRole("progressbar")
      .querySelector("[data-fill]")
      ?.getAttribute("style"),
  ).toContain("100%");
});

it("uses a polite status for information and an alert for danger", () => {
  render(
    <>
      <Notice>Saved</Notice>
      <Notice tone="danger" action={<button type="button">Retry</button>}>
        Failed
      </Notice>
    </>,
  );
  expect(screen.getByRole("status").textContent).toContain("Saved");
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Failed");
  expect(alert.textContent).toContain("Retry");
});

it("switches a segmented control with aria-pressed", () => {
  const onChange = vi.fn();
  render(
    <SegmentedControl
      label="Language"
      value="tr"
      onChange={onChange}
      options={[
        { value: "tr", label: "TR", name: "Türkçe", lang: "tr" },
        { value: "en", label: "EN", name: "English", lang: "en" },
      ]}
    />,
  );
  expect(screen.getByRole("group", { name: "Language" })).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Türkçe" }).getAttribute("aria-pressed"),
  ).toBe("true");
  const english = screen.getByRole("button", { name: "English" });
  expect(english.getAttribute("aria-pressed")).toBe("false");
  expect(english.getAttribute("lang")).toBe("en");
  fireEvent.click(english);
  expect(onChange).toHaveBeenCalledWith("en");
});

it("renders badge, card, empty state, logo and table primitives", () => {
  const { container } = render(
    <>
      <Badge tone="primary">New</Badge>
      <Card padded>Body</Card>
      <EmptyState
        title="No sites yet"
        action={<button type="button">New site</button>}
      >
        Create the first one.
      </EmptyState>
      <Logo subtitle="Administration" />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Atlas</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </>,
  );
  expect(screen.getByText("New")).toBeTruthy();
  expect(screen.getByText("Body").className).toContain("rounded-card");
  expect(screen.getByRole("heading", { name: "No sites yet" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "New site" })).toBeTruthy();
  expect(screen.getByText("Codomain")).toBeTruthy();
  expect(screen.getByText("Administration")).toBeTruthy();
  expect(container.querySelector("svg[aria-hidden='true']")).toBeTruthy();
  expect(
    screen.getByRole("columnheader", { name: "Name" }).getAttribute("scope"),
  ).toBe("col");
  expect(screen.getByRole("cell", { name: "Atlas" })).toBeTruthy();
});
