import type { ReactNode } from "react";
import "@fontsource-variable/instrument-sans";
import { appearanceBootScript } from "../src/appearance";
import { PanelIntlProvider } from "../src/i18n/provider";
import { ToastProvider } from "../src/components/ui/toast";
import { RestoreAppearance } from "./appearance";
import { PanelQueryProvider } from "./query-provider";
import "./globals.css";
import "./panel.css";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceBootScript }} />
      </head>
      <body>
        <RestoreAppearance />
        <PanelIntlProvider>
          <PanelQueryProvider>
            <ToastProvider>{children}</ToastProvider>
          </PanelQueryProvider>
        </PanelIntlProvider>
      </body>
    </html>
  );
}
