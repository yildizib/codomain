import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cn } from "../../cn";

/** Scrolls sideways on a narrow screen; on desktop the columns shrink to fit. */
export function Table({
  className,
  ...props
}: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto" tabIndex={0}>
      <table
        className={cn(
          "w-full min-w-[460px] desk:min-w-0 border-separate border-spacing-0 text-left",
          className,
        )}
        {...props}
      />
    </div>
  );
}

export const TableHeader = (props: HTMLAttributes<HTMLTableSectionElement>) => (
  <thead {...props} />
);
export const TableBody = ({
  className,
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) => (
  <tbody
    className={cn("[&_tr:last-child>*]:border-b-0", className)}
    {...props}
  />
);
export const TableRow = (props: HTMLAttributes<HTMLTableRowElement>) => (
  <tr {...props} />
);

export function TableHead({
  className,
  scope = "col",
  ...props
}: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope={scope}
      className={cn(
        "border-b border-line py-3 pr-3 text-left text-small font-medium text-muted",
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({
  className,
  ...props
}: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn("border-b border-line py-3 pr-3 align-middle", className)}
      {...props}
    />
  );
}
