import { cn } from "../../cn";

export type SegmentedOption<T extends string> = {
  value: T;
  /** The visible text, for example "TR". */
  label: string;
  /** The accessible name when it differs from `label`, for example "Türkçe". */
  name?: string;
  /** The language of the option text. */
  lang?: string;
};

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  fullWidth = false,
  className,
}: {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  fullWidth?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "gap-0.5 rounded-[12px] border border-line bg-surface p-[3px]",
        fullWidth ? "flex" : "inline-flex flex-none flex-wrap",
        className,
      )}
    >
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          aria-pressed={option.value === value}
          {...(option.name ? { "aria-label": option.name } : {})}
          {...(option.lang ? { lang: option.lang } : {})}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-9 min-w-[38px] cursor-pointer rounded-[9px] px-2 text-[14px] font-semibold",
            fullWidth && "flex-1",
            option.value === value
              ? "bg-primary text-bg"
              : "bg-transparent text-ink",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
