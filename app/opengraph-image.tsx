import { ImageResponse } from "next/og";

// B10.1: the preview picture when a Mynd link is shared (messages, Slack, X): logo E and the line.
export const alt = "Mynd: say it once, it comes back when it matters";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 96px",
      background: "#F6F5F2", color: "#17161C", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
        <div style={{ width: 120, height: 120, borderRadius: 28, background: "#5B3FC4", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="72" height="72" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="46" fill="none" stroke="#FFFFFF" strokeWidth="14" />
            <circle cx="78" cy="42" r="11" fill="#FFD166" />
          </svg>
        </div>
        <div style={{ display: "flex", fontSize: 96, fontWeight: 700, letterSpacing: -3 }}>my<span style={{ color: "#E0A100" }}>·</span>nd</div>
      </div>
      <div style={{ marginTop: 56, fontSize: 60, fontWeight: 700, letterSpacing: -1.5, lineHeight: 1.1, maxWidth: 940 }}>
        Say it once. It comes back when it matters.</div>
      <div style={{ marginTop: 24, fontSize: 30, color: "#5E5C66" }}>Talk it through; every word is filed for you.</div>
    </div>,
    size,
  );
}
