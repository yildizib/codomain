import { Slot } from "radix-ui";
import type { HTMLAttributes } from "react";
import { cn } from "../../cn";

/** A card of full-width rows with thin dividers (sites, customers, ...). */
export function List({
  className,
  ...props
}: HTMLAttributes<HTMLUListElement>) {
  return (
    <ul
      className={cn(
        "divide-y divide-line overflow-hidden rounded-card border border-line bg-surface",
        className,
      )}
      {...props}
    />
  );
}

/**
 * One row. `asChild` makes the child (a link or button) the whole clickable
 * row, with a hover background; without it the row is plain content.
 */
export function ListRow({
  asChild = false,
  className,
  children,
  ...props
}: HTMLAttributes<HTMLElement> & { asChild?: boolean }) {
  const Row = asChild ? Slot.Root : "div";
  return (
    <li>
      <Row
        className={cn(
          "flex w-full items-center gap-3.5 px-[18px] py-3.5 text-left desk:gap-4 desk:px-6 desk:py-4",
          asChild &&
            "cursor-pointer text-ink no-underline hover:bg-soft hover:text-ink",
          className,
        )}
        {...props}
      >
        {children}
      </Row>
    </li>
  );
}
