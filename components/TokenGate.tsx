"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toNativeApp, useInNativeApp } from "./native-app";
import { getToken, setToken, useToken } from "./token";
import { LogoRing, Wordmark } from "./icons";

// B1: the way in is Sign in with Google. The older access token still works (the owner's own vault
// and the Android build use it), tucked behind a link so new people never see it.
export default function TokenGate({ children }: { children: ReactNode }) {
  const token = useToken();
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const nativeApp = useInNativeApp();
  // Inside the Android app the session comes from the app; if it is gone (expired or revoked), the
  // app shows its own sign-in rather than a second one in here.
  useEffect(() => {
    if (!nativeApp || token) return;
    // The first render after hydration can run before the stored session is read; only a session
    // that is still missing a moment later is reported.
    const timer = window.setTimeout(() => { if (!getToken()) toNativeApp({ type: "signedOut" }); }, 1500);
    return () => window.clearTimeout(timer);
  }, [nativeApp, token]);
  if (token) return children;
  if (nativeApp) return <div className="gate"><p role="status" className="muted">Signing in…</p></div>;

  // Verify before storing: a presence-only gate lets a typo look like success
  // until the first send fails with a 401.
  async function unlock(e: FormEvent) {
    e.preventDefault();
    if (checking || !input) return;
    setChecking(true);
    setError("");
    try {
      // Timed out rather than left hanging: without this a request that never
      // settles leaves the form readOnly and the button stuck on "Checking…".
      const response = await fetch("/api/me", {
        headers: { Authorization: `Bearer ${input.trim()}` },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (response.status === 401) {
        setError("That token isn't right.");
        return;
      }
      if (!response.ok) {
        // An unreachable or broken server must never be reported as a bad token.
        setError("Can't reach the server. Try again.");
        return;
      }
      if (!setToken(input.trim())) {
        setError("Site storage is unavailable. Enable it to unlock.");
        return;
      }
      setInput("");
    } catch {
      setError("Can't reach the server. Try again.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="gate">
      <div className="gate-card">
        <span className="app-icon"><LogoRing size={38} /></span>
        <h1 style={{ fontSize: 32 }}><Wordmark /></h1>
        <p className="lede">Say it once. It comes back when it matters.</p>
        <a href="/api/auth/google/start" className="btn block" style={{ fontWeight: 600 }}>
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/>
            <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/>
            <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/>
            <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/>
          </svg>
          Sign in with Google
        </a>
        {!showToken ? <button type="button" className="btn ghost" onClick={() => setShowToken(true)} style={{ color: "var(--muted)" }}>
          Use an access token instead</button>
          : <form onSubmit={unlock} className="stack" style={{ textAlign: "left", gap: 10 }}>
            <label htmlFor="token" className="field">Access token</label>
            {/* autoComplete off: a password field here invites the browser's own
                suggestion dropdown, which renders directly over the button below. */}
            <input id="token" className="input" type="password" autoComplete="off" autoFocus value={input}
              onChange={(e) => setInput(e.target.value)} />
            <button className="btn primary block" disabled={!input.trim() || checking}>
              {checking ? "Checking…" : "Unlock"}
            </button>
          </form>}
        {error && <p role="alert" className="notice error">{error}</p>}
      </div>
    </div>
  );
}
