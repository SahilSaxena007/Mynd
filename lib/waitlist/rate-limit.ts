// In-memory limits for the one unauthenticated write. Railway runs a single app instance, so one
// process sees every request; a redeploy resets the counts, which only ever loosens them briefly.
// Two layers: per client address, and a global ceiling that holds even if addresses are spoofed.
type Window = { count: number; resetAt: number };

export type WaitlistLimits = { perClient: number; global: number; windowMs: number };
export const defaultLimits: WaitlistLimits = { perClient: 5, global: 300, windowMs: 10 * 60 * 1000 };

export function createRateLimiter(limits: WaitlistLimits = defaultLimits, now: () => number = Date.now) {
  const clients = new Map<string, Window>();
  let global: Window = { count: 0, resetAt: 0 };

  function take(win: Window | undefined, max: number, t: number): Window | null {
    const current = !win || win.resetAt <= t ? { count: 0, resetAt: t + limits.windowMs } : win;
    if (current.count >= max) return null;
    current.count++;
    return current;
  }

  return {
    // True when the request may go ahead; it is counted either way it is allowed.
    allow(client: string): boolean {
      const t = now();
      if (clients.size > 10_000) {
        for (const [key, win] of clients) if (win.resetAt <= t) clients.delete(key);
        if (clients.size > 10_000) return false; // still flooded: fail closed
      }
      if (global.resetAt <= t) global = { count: 0, resetAt: t + limits.windowMs };
      if (global.count >= limits.global) return false;
      const win = take(clients.get(client), limits.perClient, t);
      if (!win) return false;
      clients.set(client, win);
      global.count++;
      return true;
    },
  };
}

// Railway's edge sets X-Real-IP and appends the caller to X-Forwarded-For; a client can prepend
// anything it likes to the latter, so the last entry is the one the edge added.
export function clientKey(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = req.headers.get("x-forwarded-for")?.split(",").map((part) => part.trim()).filter(Boolean);
  return forwarded?.at(-1) ?? "unknown";
}
