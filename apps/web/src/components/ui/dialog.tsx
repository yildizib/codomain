"use client";

import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import {
  useRef,
  type ComponentProps,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "../../cn";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

/** Centered card on desktop, bottom sheet on mobile. Radix traps focus. */
export function DialogContent({
  title,
  description,
  closeLabel,
  className,
  children,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: Omit<ComponentProps<typeof DialogPrimitive.Content>, "title"> & {
  title: string;
  description: string;
  /** The translated accessible name of the close button. */
  closeLabel: string;
  children?: ReactNode;
}) {
  // Dialogs opened from state (no Radix trigger) would drop focus on close;
  // remember the opener and give focus back to it.
  const opener = useRef<HTMLElement | null>(null);
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-[rgba(8,16,12,0.5)]" />
      <div className="pointer-events-none fixed inset-0 z-50 grid place-items-end desk:place-items-center desk:p-5">
        <DialogPrimitive.Content
          className={cn(
            "pointer-events-auto relative flex max-h-full w-full flex-col gap-5 overflow-auto rounded-t-panel bg-surface px-5 pt-6 pb-7 shadow-overlay desk:max-w-[500px] desk:rounded-panel desk:p-7",
            className,
          )}
          onOpenAutoFocus={(event) => {
            opener.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            onOpenAutoFocus?.(event);
          }}
          onCloseAutoFocus={(event) => {
            onCloseAutoFocus?.(event);
            if (event.defaultPrevented || !opener.current?.isConnected) return;
            event.preventDefault();
            opener.current.focus();
          }}
          {...props}
        >
          <div className="flex flex-col gap-2 pr-10">
            <DialogPrimitive.Title className="text-[22px] leading-tight font-semibold tracking-[-0.018em]">
              {title}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="text-muted">
              {description}
            </DialogPrimitive.Description>
          </div>
          {children}
          <DialogPrimitive.Close
            aria-label={closeLabel}
            className="absolute top-3 right-3 inline-grid size-11 cursor-pointer place-items-center rounded-control hover:bg-soft"
          >
            <X size={20} aria-hidden="true" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </div>
    </DialogPrimitive.Portal>
  );
}

/** Buttons row: stacked with the main action first on mobile. */
export function DialogFooter({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 desk:flex-row desk:justify-end [&>*]:w-full desk:[&>*]:w-auto",
        className,
      )}
      {...props}
    />
  );
}
