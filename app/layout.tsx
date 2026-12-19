import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter, Space_Grotesk } from "next/font/google";
import AppChrome from "../components/AppChrome";
import { isStaging } from "../lib/app-env";
import "./mynd.css";

const staging = isStaging();
// B10: Look A's two faces, self-hosted at build time by next/font.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter", display: "swap" });
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-grotesk", display: "swap" });

export const metadata: Metadata = {
  title: staging ? "Mynd (staging)" : "Mynd",
  description: "A personal second brain.",
};

export const viewport: Viewport = { themeColor: "#F6F5F2", viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable}`}>
      <body>
        {staging && <div role="status" className="staging-bar">STAGING: test data only, not your real vault</div>}
        <AppChrome>{children}</AppChrome>
      </body>
    </html>
  );
}
