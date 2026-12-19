"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toNativeApp, useInNativeApp } from "./native-app";
import { useToken } from "./token";
import { useVault, vaultFetch } from "./vault-data";
import { folderColor, noteCounts, orderSpaces } from "./folder-colors";
import { CaptureProvider, CaptureSheet, type CaptureMode } from "./CaptureSheet";
import { CapturesIcon, LogoRing, MicIcon, SearchIcon, SpacesIcon, SunIcon, Wordmark } from "./icons";
import AccountBar from "./AccountBar";

// B10: one app. On a phone (and inside the Android app) the tabs sit at the bottom: Today · Spaces ·
// hold to talk · Captures · Ask. From 768px wide the same screens sit beside a sidebar with the
// Spaces and what's next. Public pages (the landing page) stand alone.
const publicPaths = ["/join"];

type Section = "today" | "spaces" | "captures" | "ask" | null;

function sectionOf(pathname: string): Section {
  if (pathname === "/" || pathname.startsWith("/quick-calls") || pathname.startsWith("/calendar") || pathname.startsWith("/welcome")) return "today";
  if (pathname.startsWith("/vault") || pathname.startsWith("/folder") || pathname.startsWith("/note") || pathname.startsWith("/todo")) return "spaces";
  if (pathname.startsWith("/captures") || pathname.startsWith("/meetings") || pathname.startsWith("/capture")) return "captures";
  if (pathname.startsWith("/ask")) return "ask";
  return null;
}

type Call = { id: string; title: string; start: string; people: string[]; notes: { id: string; title: string }[] };

function NextUp() {
  const [call, setCall] = useState<Call | null>(null);
  useEffect(() => {
    let live = true;
    async function check() {
      try {
        const response = await vaultFetch("/api/calendar/upcoming");
        if (!response.ok) return;
        const result = await response.json() as { calls: Call[] };
        if (live) setCall(result.calls[0] ?? null);
      } catch { /* a hint, never an error */ }
    }
    void check();
    const timer = setInterval(() => void check(), 60_000);
    return () => { live = false; clearInterval(timer); };
  }, []);
  if (!call) return null;
  const time = new Date(call.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return <Link href="/" className="next-up">
    <span className="when">Next up · {time}</span>
    <span className="what">{call.title}</span>
    <span className="why">{call.notes.length ? `${call.notes.length} ${call.notes.length === 1 ? "note" : "notes"} about it` : "Nothing in your spaces about it yet"}</span>
  </Link>;
}

function Sidebar({ section, pathname }: { section: Section; pathname: string }) {
  const { vault } = useVault();
  const counts = noteCounts(vault?.notes ?? []);
  const link = (href: string, label: string, icon: ReactNode, active: boolean) =>
    <Link href={href} className="side-link" aria-current={active ? "page" : undefined}>{icon}{label}</Link>;
  return <nav className="sidebar" aria-label="Main">
    <Link href="/" className="brand" aria-label="Mynd, Today">
      <span className="brand-mark"><LogoRing size={20} /></span><Wordmark />
    </Link>
    {link("/", "Today", <SunIcon size={18} />, section === "today")}
    {link("/captures", "Captures", <CapturesIcon size={18} />, section === "captures")}
    {link("/ask", "Ask", <SearchIcon size={18} />, section === "ask")}
    <Link href="/vault" className="side-label" style={{ textDecoration: "none" }}>Spaces</Link>
    {vault ? orderSpaces(vault.folders, counts).map((folder) => {
      const href = `/folder/${encodeURIComponent(folder.slug)}`;
      return <Link key={folder.id} href={href} className="space-link" aria-current={pathname === href ? "page" : undefined}>
        <span className="swatch" style={{ background: folderColor(folder) }} />
        <span className="name">{folder.name}</span><span className="count">{counts.get(folder.id) ?? 0}</span>
      </Link>;
    }) : [0, 1, 2, 3, 4].map((index) => <span key={index} className="skeleton line" style={{ margin: "11px 12px", width: `${70 - index * 6}%` }} />)}
    <NextUp />
    <div className="side-foot"><AccountBar compact /></div>
  </nav>;
}

// The centre mic answers the moment a finger lands: a quick pulse, and the capture opens on the press
// itself, not after the finger lifts. A keyboard press still goes through the click.
function MicTab({ onTalk }: { onTalk: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  function pulse() {
    const node = button.current;
    if (!node) return;
    node.classList.remove("pulse");
    void node.offsetWidth; // restart the animation on a second tap
    node.classList.add("pulse");
  }
  return <button ref={button} type="button" className="mic-button" aria-label="Talk or type"
    onPointerDown={(event) => { if (event.button !== 0) return; pressed.current = true; setTimeout(() => { pressed.current = false; }, 600); pulse(); onTalk(); }}
    onClick={() => { if (pressed.current) { pressed.current = false; return; } pulse(); onTalk(); }}
    onAnimationEnd={() => button.current?.classList.remove("pulse")}><MicIcon size={24} /></button>;
}

function Tabs({ section, onTalk }: { section: Section; onTalk: () => void }) {
  const tab = (href: string, label: string, icon: ReactNode, active: boolean) =>
    <Link href={href} className="tab" aria-current={active ? "page" : undefined}>{icon}{label}</Link>;
  return <nav className="tabs" aria-label="Main">
    {tab("/", "Today", <SunIcon />, section === "today")}
    {tab("/vault", "Spaces", <SpacesIcon />, section === "spaces")}
    <div className="tab-mic">
      <MicTab onTalk={onTalk} />
    </div>
    {tab("/captures", "Captures", <CapturesIcon />, section === "captures")}
    {tab("/ask", "Ask", <SearchIcon />, section === "ask")}
  </nav>;
}

export default function AppChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const nativeApp = useInNativeApp();
  const token = useToken();
  const [sheet, setSheet] = useState<CaptureMode | null>(null);

  // Inside the Android app, capture is the app's own recorder (screen-off, live transcript).
  useEffect(() => {
    if (nativeApp && pathname === "/capture" && toNativeApp({ type: "capture" })) router.replace("/");
  }, [nativeApp, pathname, router]);

  const open = useCallback((mode: CaptureMode = "thought") => {
    if (toNativeApp({ type: "capture", mode })) return;
    if (pathname === "/capture") return;
    setSheet(mode);
  }, [pathname]);

  // Space opens "Talk or type" on a keyboard, unless you're typing somewhere.
  useEffect(() => {
    if (!token) return;
    function key(event: KeyboardEvent) {
      if (event.code !== "Space" || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, button, a, [contenteditable=true], [role=dialog]")) return;
      event.preventDefault();
      open();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, token]);

  if (publicPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`))) return children;
  const section = sectionOf(pathname);
  return <CaptureProvider value={{ open }}>
    <div className="shell">
      {token && <Sidebar section={section} pathname={pathname} />}
      <div className="shell-main">{children}</div>
    </div>
    {token && !pathname.startsWith("/welcome") && <Tabs section={section} onTalk={() => open()} />}
    {sheet && <CaptureSheet mode={sheet} onClose={() => setSheet(null)} onFiled={({ id, mode }) => {
      setSheet(null);
      router.push(mode === "meeting" ? `/meetings/${id}` : `/captures/${id}?new=1`);
    }} />}
  </CaptureProvider>;
}
