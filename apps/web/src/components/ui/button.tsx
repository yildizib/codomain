import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../cn";

export const buttonVariants = cva(
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-control border font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
  {
    variants: {
      variant: {
        default:
          "border-line-strong bg-surface px-[18px] text-ink hover:border-ink",
        primary:
          "border-primary bg-primary px-[18px] text-on-primary hover:border-primary-hover hover:bg-primary-hover hover:text-on-primary",
        danger:
          "border-danger bg-surface px-[18px] text-danger hover:bg-danger-soft",
        quiet: "border-transparent bg-transparent px-3 text-ink hover:bg-soft",
        link: "-my-2.5 min-h-0 justify-start border-0 bg-transparent px-0 py-2.5 text-left text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover",
      },
      fullWidth: { true: "w-full", false: "" },
    },
    defaultVariants: { variant: "default", fullWidth: false },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    /** Render the child element (for example a link) with the button look. */
    asChild?: boolean;
  };

export function Button({
  variant,
  fullWidth,
  asChild = false,
  className,
  type = "button",
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot.Root : "button";
  return (
    <Component
      {...(asChild ? {} : { type })}
      className={cn(buttonVariants({ variant, fullWidth }), className)}
      {...props}
    />
  );
}
