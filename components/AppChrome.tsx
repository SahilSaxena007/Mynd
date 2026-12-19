"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { toNativeApp, useInNativeApp } from "./native-app";

// Public pages (the landing page) stand alone: no vault navigation, no vault padding.
const publicPaths = ["/join"];

export default function AppChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const nativeApp = useInNativeApp();
  // Inside the Android app, capture is the app's own recorder (screen-off, live transcript).
  useEffect(() => {
    if (nativeApp && pathname === "/capture" && toNativeApp({ type: "capture" })) router.replace("/");
  }, [nativeApp, pathname, router]);
  if (publicPaths.some((path) => pathname === path || pathname?.startsWith(`${path}/`))) return children;
  return <>
    <div style={{ padding: 16, paddingBottom: 90 }}>{children}</div>
    <nav aria-label="Main navigation" style={{ position: "fixed", bottom: 0, left: 0, right: 0,
      display: "flex", justifyContent: "space-around", background: "white", borderTop: "1px solid #ccc",
      paddingBottom: "env(safe-area-inset-bottom)" }}>
      <Link href="/" style={{ padding: "18px 10px" }}>Today</Link>
      <Link href="/vault" style={{ padding: "18px 10px" }}>Vault</Link>
      <Link href="/ask" style={{ padding: "18px 10px" }}>Ask</Link>
      {nativeApp
        ? <button type="button" onClick={() => toNativeApp({ type: "capture" })} style={{ padding: "18px 10px",
          background: "none", border: 0, font: "inherit", color: "LinkText", textDecoration: "underline", cursor: "pointer" }}>Capture</button>
        : <Link href="/capture" style={{ padding: "18px 10px" }}>Capture</Link>}
      <Link href="/captures" style={{ padding: "18px 10px" }}>Captures</Link>
    </nav>
  </>;
}
