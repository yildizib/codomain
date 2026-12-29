"use client";

import {
  createContext,
  useContext,
  useId,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "../../cn";

type FieldContext = {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
};

const FieldState = createContext<FieldContext | undefined>(undefined);

/** Props a control gets from its surrounding Field. */
export function useFieldProps(): {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
} {
  const field = useContext(FieldState);
  if (!field) return {};
  return {
    id: field.id,
    ...(field.describedBy ? { "aria-describedby": field.describedBy } : {}),
    ...(field.invalid ? { "aria-invalid": true as const } : {}),
  };
}

/** Hint and error text ids for a control that renders its own label. */
export function describe(id: string, hint?: ReactNode, error?: ReactNode) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return {
    hintId,
    errorId,
    describedBy: [hintId, errorId].filter(Boolean).join(" ") || undefined,
  };
}

export type FieldProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  label: ReactNode;
  hint?: ReactNode;
  /** An error message; also marks the control invalid and is announced. */
  error?: ReactNode;
  children: ReactNode;
};

/** Label, one control (Input, Textarea or Select), hint and error. */
export function Field({
  label,
  hint,
  error,
  className,
  children,
  ...props
}: FieldProps) {
  const id = useId();
  const { hintId, errorId, describedBy } = describe(id, hint, error);
  return (
    <FieldState.Provider value={{ id, describedBy, invalid: Boolean(error) }}>
      <div className={cn("flex flex-col gap-1.5", className)} {...props}>
        <label htmlFor={id} className="text-[14px] font-semibold">
          {label}
        </label>
        {children}
        {hint && (
          <p id={hintId} className="text-small text-muted">
            {hint}
          </p>
        )}
        {error && (
          <p
            id={errorId}
            role="alert"
            className="text-small font-semibold text-danger"
          >
            {error}
          </p>
        )}
      </div>
    </FieldState.Provider>
  );
}
