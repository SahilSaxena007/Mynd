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

// Absolute links for the share preview: APP_URL if set, else the public host Railway gives the build.
const origin = process.env.APP_URL?.trim() || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : undefined);
const line = "Say it once. It comes back when it matters.";

export const metadata: Metadata = {
  ...(origin ? { metadataBase: new URL(origin) } : {}),
  title: staging ? "Mynd (staging)" : "Mynd",
  description: line,
  openGraph: { title: "Mynd", description: line, type: "website", siteName: "Mynd" },
  twitter: { card: "summary_large_image", title: "Mynd", description: line },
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
