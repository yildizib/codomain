import type { ReactNode } from "react";
import { RestoreAppearance } from "./appearance";
import "./panel.css";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <RestoreAppearance />
        {children}
      </body>
    </html>
  );
}
