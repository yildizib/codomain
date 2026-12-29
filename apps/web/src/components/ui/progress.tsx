import { Progress as ProgressPrimitive } from "radix-ui";
import { cn } from "../../cn";

/** A usage bar. `label` is the accessible name, for example "Storage". */
export function Progress({
  label,
  value,
  max = 100,
  className,
}: {
  label: string;
  value: number;
  max?: number;
  className?: string;
}) {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.min(Math.max(value, 0), safeMax);
  const percent = (clamped / safeMax) * 100;
  return (
    <ProgressPrimitive.Root
      aria-label={label}
      value={clamped}
      max={safeMax}
      className={cn("h-2 overflow-hidden rounded-full bg-line", className)}
    >
      <ProgressPrimitive.Indicator
        data-fill
        className="h-full rounded-full bg-primary"
        style={{ width: `${percent}%` }}
      />
    </ProgressPrimitive.Root>
  );
}
