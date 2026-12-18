"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// Public pages (the landing page) stand alone: no vault navigation, no vault padding.
const publicPaths = ["/join"];

export default function AppChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (publicPaths.some((path) => pathname === path || pathname?.startsWith(`${path}/`))) return children;
  return <>
    <div style={{ padding: 16, paddingBottom: 90 }}>{children}</div>
    <nav aria-label="Main navigation" style={{ position: "fixed", bottom: 0, left: 0, right: 0,
      display: "flex", justifyContent: "space-around", background: "white", borderTop: "1px solid #ccc",
      paddingBottom: "env(safe-area-inset-bottom)" }}>
      <Link href="/" style={{ padding: "18px 10px" }}>Today</Link>
      <Link href="/vault" style={{ padding: "18px 10px" }}>Vault</Link>
      <Link href="/ask" style={{ padding: "18px 10px" }}>Ask</Link>
      <Link href="/capture" style={{ padding: "18px 10px" }}>Capture</Link>
      <Link href="/captures" style={{ padding: "18px 10px" }}>Captures</Link>
    </nav>
  </>;
}
