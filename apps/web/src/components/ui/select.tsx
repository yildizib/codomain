"use client";

import type { SelectHTMLAttributes } from "react";
import { cn } from "../../cn";
import { useFieldProps } from "./field";
import { controlClass } from "./input";

/** A native select: it works on every phone and with every screen reader. */
export function Select({
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(controlClass, className)}
      {...useFieldProps()}
      {...props}
    />
  );
}
