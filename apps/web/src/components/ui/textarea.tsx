"use client";

import type { TextareaHTMLAttributes } from "react";
import { cn } from "../../cn";
import { useFieldProps } from "./field";
import { controlClass } from "./input";

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(controlClass, "min-h-24 resize-y py-3", className)}
      {...useFieldProps()}
      {...props}
    />
  );
}
