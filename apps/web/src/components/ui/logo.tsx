import { cn } from "../../cn";

/** The Codomain mark (from Marka.dc.html) with the wordmark. */
export function Logo({
  wordmark = "Codomain",
  subtitle,
  hideWordmark = false,
  className,
}: {
  /** Replaces the name, for the narrow administration header. */
  wordmark?: string;
  /** A second line under the wordmark, for example "Administration". */
  subtitle?: string;
  hideWordmark?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex items-center gap-2.5 text-h2 font-semibold tracking-[-0.025em] text-ink",
        className,
      )}
    >
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="flex-none text-primary"
      >
        <path
          d="M14 4.5H8a3.5 3.5 0 00-3.5 3.5V24a3.5 3.5 0 003.5 3.5h6"
          transform="translate(1.5 0)"
          stroke="currentColor"
          strokeWidth="3"
        />
        <path
          d="M17 3h2a10 10 0 0110 10v11a5 5 0 01-5 5h-7z"
          fill="currentColor"
        />
      </svg>
      {!hideWordmark && (
        <span className="leading-tight">
          {wordmark}
          {subtitle && (
            <span className="block text-[13px] font-medium tracking-normal text-muted">
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
