"use client";

import { useId } from "react";

export type Choice<T extends string> = {
  value: T;
  title: string;
  hint: string;
};

/** Radio options drawn as bordered rows, as in the roll back design. */
export function ChoiceList<T extends string>({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="sr-only">{label}</legend>
      {choices.map((choice) => (
        <label
          key={choice.value}
          className="flex min-h-11 cursor-pointer items-start gap-3 rounded-tile border border-line-strong px-4 py-3 has-[:checked]:border-primary"
        >
          <input
            type="radio"
            name={name}
            value={choice.value}
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
            className="mt-0.5 size-5 flex-none accent-primary"
          />
          <span className="flex flex-col">
            <span className="font-semibold">{choice.title}</span>
            <span className="text-small text-muted">{choice.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
