import { createContext, useContext, type ReactNode } from "react";
import { Card } from "../../src/components/ui/card";

/** Inside a dialog the dialog supplies the title, so sections render bare. */
export const BareSections = createContext(false);

/** A titled block of an admin page: a heading above one card. */
export function AdminSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  if (useContext(BareSections))
    return <div className="grid gap-4">{children}</div>;
  return (
    <section
      aria-labelledby={id}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
    >
      <h2 id={id}>{title}</h2>
      {description && <p className="text-muted">{description}</p>}
      <Card padded className="grid gap-4">
        {children}
      </Card>
    </section>
  );
}
