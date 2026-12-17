import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import AppChrome from "../components/AppChrome";
import { isStaging } from "../lib/app-env";

const staging = isStaging();

export const metadata: Metadata = {
  title: staging ? "Mynd (staging)" : "Mynd",
  description: "A personal second brain.",
};

export const viewport: Viewport = { themeColor: "#8f6ac4" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "sans-serif", fontSize: 16 }}>
        {staging && (
          <div role="status" style={{ background: "#b45309", color: "white", textAlign: "center",
            padding: "4px 8px", fontSize: 13, fontWeight: 600 }}>
            STAGING: test data only, not your real vault
          </div>
        )}
        <AppChrome>{children}</AppChrome>
      </body>
    </html>
  );
}
