import { Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../cn";

export type NoticeProps = Omit<HTMLAttributes<HTMLDivElement>, "role"> & {
  /** `danger` is announced at once (alert); `info` politely (status). */
  tone?: "info" | "danger";
  /** An optional link or button on the right. */
  action?: ReactNode;
  /** Replaces the default status icon. */
  icon?: LucideIcon;
};

export function Notice({
  tone = "info",
  action,
  icon,
  className,
  children,
  ...props
}: NoticeProps) {
  const danger = tone === "danger";
  const Icon = icon ?? (danger ? TriangleAlert : Info);
  return (
    <div
      role={danger ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-start gap-3 rounded-tile px-4 py-3.5",
        danger ? "bg-danger-soft text-ink" : "bg-soft",
        className,
      )}
      {...props}
    >
      <Icon
        size={20}
        aria-hidden="true"
        className={cn(
          "mt-0.5 flex-none",
          danger ? "text-danger" : "text-primary",
        )}
      />
      <div className="min-w-[14rem] flex-1">{children}</div>
      {action}
    </div>
  );
}
