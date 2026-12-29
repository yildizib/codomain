import type { ReactNode } from "react";
import { CustomerFrame } from "../../../src/components/shell/customer-frame";

export default function UsageLayout({ children }: { children: ReactNode }) {
  return (
    <CustomerFrame section="usage" guard={false}>
      {children}
    </CustomerFrame>
  );
}
