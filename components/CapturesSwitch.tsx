import Link from "next/link";

// B10: Meetings live inside Captures, as a segment (All | Meetings).
export default function CapturesSwitch({ current }: { current: "all" | "meetings" }) {
  return <nav className="segmented" aria-label="Captures views">
    <Link href="/captures" className="segment" aria-current={current === "all" ? "page" : undefined}>All</Link>
    <Link href="/meetings" className="segment" aria-current={current === "meetings" ? "page" : undefined}>Meetings</Link>
  </nav>;
}
