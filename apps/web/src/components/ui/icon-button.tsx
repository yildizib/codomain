import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../cn";

export type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label" | "children"
> & {
  /** The accessible name; an icon alone has none. */
  label: string;
  /** Show the small "something new" dot. Describe it in `label` too. */
  dot?: boolean;
  children: ReactNode;
};

export function IconButton({
  label,
  dot = false,
  className,
  type = "button",
  children,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        "relative inline-grid size-11 flex-none cursor-pointer place-items-center rounded-control bg-transparent text-ink hover:bg-soft disabled:cursor-not-allowed disabled:opacity-45",
        className,
      )}
      {...props}
    >
      {children}
      {dot && (
        <span
          data-dot
          aria-hidden="true"
          className="box-content absolute top-2.5 right-2.5 size-[9px] rounded-full border-2 border-bg bg-primary"
        />
      )}
    </button>
  );
}
