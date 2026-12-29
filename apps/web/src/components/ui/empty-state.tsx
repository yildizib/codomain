import type { ReactNode } from "react";
import { cn } from "../../cn";

export function EmptyState({
  title,
  action,
  children,
  className,
  headingLevel = 3,
}: {
  title: string;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 rounded-tile border-[1.5px] border-dashed border-line-strong p-6 text-center text-small text-muted",
        className,
      )}
    >
      <Heading className="text-h3 text-ink">{title}</Heading>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
