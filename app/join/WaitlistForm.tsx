"use client";

import { useId, useState, type FormEvent } from "react";
import styles from "./join.module.css";

type State = { kind: "idle" } | { kind: "sending" } | { kind: "done" } | { kind: "error"; message: string };

// The address is sent once and never shown back: the thank-you state does not repeat it.
export default function WaitlistForm() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const emailId = useId();
  const errorId = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind === "sending") return;
    const form = new FormData(event.currentTarget);
    const source = new URLSearchParams(window.location.search).get("ref") ?? undefined;
    setState({ kind: "sending" });
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), company: form.get("company"), source }),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return setState({ kind: "done" });
      const body = await response.json().catch(() => null) as { error?: unknown } | null;
      setState({ kind: "error", message: typeof body?.error === "string" ? body.error : "Something went wrong. Please try again." });
    } catch {
      setState({ kind: "error", message: "Couldn't reach Mynd. Check your connection and try again." });
    }
  }

  if (state.kind === "done") {
    return <div className={styles.thanks} role="status">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1F7A4D" strokeWidth="2.2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.8" />
      </svg>
      <div>
        <p className={styles.thanksTitle}>You&apos;re on the list.</p>
        <p className={styles.thanksText}>We&apos;ll email you when your invite is ready. Invites go out in small batches.</p>
      </div>
    </div>;
  }

  const error = state.kind === "error" ? state.message : "";
  return <form className={styles.form} onSubmit={submit} noValidate={false}>
    <label htmlFor={emailId} className={styles.label}>Your email</label>
    <div className={styles.field}>
      <input id={emailId} name="email" type="email" required autoComplete="email" inputMode="email"
        maxLength={254} placeholder="you@example.com" className={styles.input}
        aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} />
      <button type="submit" className={styles.button} disabled={state.kind === "sending"}>
        {state.kind === "sending" ? "Joining…" : "Join the waitlist"}
      </button>
    </div>
    {/* Bot trap: hidden from people and screen readers; anything typed here is silently dropped. */}
    <div className={styles.trap} aria-hidden="true">
      <label>Company <input name="company" type="text" tabIndex={-1} autoComplete="off" /></label>
    </div>
    {error && <p id={errorId} className={styles.error} role="alert">{error}</p>}
  </form>;
}
