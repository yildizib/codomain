// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { List, ListRow } from "./list";
import { PageHeader } from "./page-header";
import { Table } from "./table";

afterEach(cleanup);

it("renders a heading with an optional muted line and action", () => {
  render(
    <PageHeader
      title="Sites"
      description="Your sites"
      action={<button type="button">New site</button>}
    />,
  );
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sites");
  expect(screen.getByText("Your sites").className).toContain("text-muted");
  expect(screen.getByRole("button", { name: "New site" })).toBeTruthy();
});

it("renders only the heading when nothing else is given", () => {
  const { container } = render(<PageHeader title="Usage" />);
  expect(container.querySelector("p")).toBeNull();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});

it("renders a card of divided rows, clickable ones as real links", () => {
  render(
    <List>
      <ListRow asChild>
        <a href="/sites/atlas">Atlas</a>
      </ListRow>
      <ListRow>Static row</ListRow>
    </List>,
  );
  const list = screen.getByRole("list");
  expect(list.className).toContain("rounded-card");
  expect(list.className).toContain("divide-y");
  const items = within(list).getAllByRole("listitem");
  expect(items).toHaveLength(2);
  const link = screen.getByRole("link", { name: "Atlas" });
  expect(link.className).toContain("hover:bg-soft");
  expect(link.className).toContain("w-full");
  expect(link.getAttribute("href")).toBe("/sites/atlas");
});

it("does not force scrolling on desktop", () => {
  const { container } = render(
    <Table>
      <tbody />
    </Table>,
  );
  const table = container.querySelector("table") as HTMLElement;
  expect(table.className).toContain("min-w-[460px]");
  expect(table.className).toContain("desk:min-w-0");
});
