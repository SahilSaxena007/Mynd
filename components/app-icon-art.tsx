// Logo E as a square app icon (next/og): a white ring holding a gold dot, on violet.
export function AppIconArt({ size }: { size: number }) {
  const ring = size * 0.6;
  return <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#5B3FC4" }}>
    <svg width={ring} height={ring} viewBox="0 0 120 120">
      <circle cx="60" cy="60" r="46" fill="none" stroke="#FFFFFF" strokeWidth="14" />
      <circle cx="78" cy="42" r="11" fill="#FFD166" />
    </svg>
  </div>;
}
