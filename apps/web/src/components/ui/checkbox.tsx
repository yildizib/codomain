"use client";

import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "../../cn";
import { describe } from "./field";

export type CheckboxProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type"
> & {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
};

/** A checkbox that carries its own label, hint and error (no Field needed). */
export function Checkbox({
  label,
  hint,
  error,
  className,
  id,
  ...props
}: CheckboxProps) {
  const generated = useId();
  const base = id ?? generated;
  const { hintId, errorId, describedBy } = describe(base, hint, error);
  return (
    <div className={cn("flex flex-col", className)}>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2.5">
        <input
          type="checkbox"
          id={base}
          className="mt-px size-5 flex-none accent-primary"
          {...(describedBy ? { "aria-describedby": describedBy } : {})}
          {...(error ? { "aria-invalid": true } : {})}
          {...props}
        />
        <span>{label}</span>
      </label>
      {hint && (
        <p id={hintId} className="pl-8 text-small text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={errorId}
          role="alert"
          className="pl-8 text-small font-semibold text-danger"
        >
          {error}
        </p>
      )}
    </div>
  );
}
