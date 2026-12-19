import type { ReactNode } from "react";

// B10: loading shapes that take the place of what's coming, so nothing jumps when it arrives.
export function CardSkeleton({ lines = 3, tall = false }: { lines?: number; tall?: boolean }) {
  return <div className="card" aria-hidden="true" style={tall ? { minHeight: 160 } : undefined}>
    <span className="skeleton line" style={{ width: "40%", height: 12 }} />
    {Array.from({ length: lines }, (_, index) => <span key={index} className="skeleton line" style={{ width: `${92 - index * 14}%` }} />)}
  </div>;
}

export function HeadSkeleton() {
  return <div className="page-head" aria-hidden="true">
    <span className="skeleton line" style={{ width: 140, height: 12 }} />
    <span className="skeleton title-line" />
  </div>;
}

export function Loading({ cards = 2, head = true }: { cards?: number; head?: boolean }) {
  return <div className="stack" role="status" aria-label="Loading">
    {head && <HeadSkeleton />}
    {Array.from({ length: cards }, (_, index) => <CardSkeleton key={index} lines={index ? 2 : 3} />)}
  </div>;
}

export function PageHead({ kicker, title, lede, small, children }: {
  kicker?: ReactNode; title: ReactNode; lede?: ReactNode; small?: boolean; children?: ReactNode;
}) {
  return <header className={`page-head${children ? " row" : ""}`}>
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      {kicker && <p className="kicker">{kicker}</p>}
      <h1 className={`title${small ? " sm" : ""}`}>{title}</h1>
      {lede && <p className="lede">{lede}</p>}
    </div>
    {children}
  </header>;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return children ? <p role="alert" className="notice error">{children}</p> : null;
}
