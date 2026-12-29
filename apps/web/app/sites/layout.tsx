import type { ReactNode } from "react";
import { CustomerFrame } from "../../src/components/shell/customer-frame";

export default function SitesLayout({ children }: { children: ReactNode }) {
  return (
    <CustomerFrame section="sites" guard={false}>
      {children}
    </CustomerFrame>
  );
}
