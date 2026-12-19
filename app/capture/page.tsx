"use client";

import { useRouter } from "next/navigation";
import TokenGate from "@/components/TokenGate";
import { CapturePanel } from "@/components/CaptureSheet";

// The capture screen on its own (a bookmark, or "Say something" from elsewhere): the same panel the
// mic button opens. Inside the Android app this route hands over to the app's recorder (AppChrome).
export default function CapturePage() {
  const router = useRouter();
  return <TokenGate>
    <main className="page" style={{ minHeight: "calc(100dvh - var(--tab-height))" }}>
      <section className="card" style={{ flex: 1, gap: 16 }} aria-label="Talk or type">
        <CapturePanel onFiled={({ id, mode }) => router.push(mode === "meeting" ? `/meetings/${id}` : `/captures/${id}?new=1`)} />
      </section>
    </main>
  </TokenGate>;
}
