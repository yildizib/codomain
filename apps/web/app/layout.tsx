import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/instrument-sans";
import { appearanceBootScript } from "../src/appearance";
import { PanelIntlProvider } from "../src/i18n/provider";
import { ToastProvider } from "../src/components/ui/toast";
import { RestoreAppearance } from "./appearance";
import "./globals.css";

/** Fallback title for signed-out pages; signed-in pages set their own. */
export const metadata: Metadata = { title: "Codomain" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceBootScript }} />
      </head>
      <body>
        <RestoreAppearance />
        <PanelIntlProvider>
          <ToastProvider>{children}</ToastProvider>
        </PanelIntlProvider>
      </body>
    </html>
  );
}
