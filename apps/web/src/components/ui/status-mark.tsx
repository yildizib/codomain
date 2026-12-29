import type { ReactNode } from "react";
import { cn } from "../../cn";

const shapes = {
  /** A site or version that is published. */
  live: {
    name: "filled-square",
    mark: "size-3.5 rounded-[3px_7px_3px_3px] border-[1.75px] border-primary bg-primary",
  },
  /** A draft: dashed outline. */
  draft: {
    name: "dashed-square",
    mark: "size-3.5 rounded-[3px_7px_3px_3px] border-[1.75px] border-dashed border-primary",
  },
  /** A preview: solid outline. */
  preview: {
    name: "outline-square",
    mark: "size-3.5 rounded-[3px_7px_3px_3px] border-[1.75px] border-primary",
  },
  /** Not published. */
  off: {
    name: "faint-outline-square",
    mark: "size-3.5 rounded-[3px_7px_3px_3px] border-[1.75px] border-line-strong",
  },
  /** An active key or service. */
  active: {
    name: "filled-dot",
    mark: "m-[2.5px] size-[9px] rounded-full border-[1.75px] border-primary bg-primary",
  },
  /** An inactive key or service. */
  inactive: {
    name: "outline-dot",
    mark: "m-[2.5px] size-[9px] rounded-full border-[1.75px] border-line-strong",
  },
  /** A failure; the triangle differs from the others without colour. */
  error: {
    name: "triangle",
    mark: "size-3.5 bg-danger [clip-path:polygon(50%_0,100%_100%,0_100%)]",
  },
} as const;

export type StatusKind = keyof typeof shapes;

/** A status is a shape plus words, never colour alone. */
export function StatusMark({
  kind,
  children,
  className,
}: {
  kind: StatusKind;
  children: ReactNode;
  className?: string;
}) {
  const shape = shapes[kind];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-small font-semibold whitespace-nowrap",
        kind === "error" && "text-danger",
        className,
      )}
    >
      <i
        aria-hidden="true"
        data-shape={shape.name}
        className={cn("flex-none", shape.mark)}
      />
      {children}
    </span>
  );
}
