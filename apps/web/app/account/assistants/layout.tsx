import type { ReactNode } from "react";
import { CustomerFrame } from "../../../src/components/shell/customer-frame";

export default function AssistantsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <CustomerFrame section="assistants" guard={false}>
      {children}
    </CustomerFrame>
  );
}
