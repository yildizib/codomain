import type { HTMLAttributes } from "react";
import { cn } from "../../cn";

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  /** Add the standard 24px padding (18px on mobile). Leave off for list rows. */
  padded?: boolean;
};

export function Card({ padded = false, className, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-card border border-line bg-surface",
        padded && "p-[18px] desk:p-6",
        className,
      )}
      {...props}
    />
  );
}
