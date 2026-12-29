"use client";

import { Tabs as TabsPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../cn";

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  label,
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.List> & { label: string }) {
  return (
    <TabsPrimitive.List
      aria-label={label}
      className={cn(
        "flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]",
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "min-h-[46px] cursor-pointer border-b-2 border-transparent px-2.5 font-medium whitespace-nowrap text-muted -outline-offset-[3px] desk:px-3.5 data-[state=active]:border-primary data-[state=active]:font-semibold data-[state=active]:text-ink",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("pt-5", className)} {...props} />;
}
