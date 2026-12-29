"use client";

import type { InputHTMLAttributes } from "react";
import { cn } from "../../cn";
import { useFieldProps } from "./field";

export const controlClass =
  "min-h-[46px] w-full rounded-control border border-line-strong bg-surface px-3.5 font-normal text-ink placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-45 aria-[invalid=true]:border-danger";

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(controlClass, className)}
      {...useFieldProps()}
      {...props}
    />
  );
}
