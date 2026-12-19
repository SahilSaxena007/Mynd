"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { setToken } from "@/components/token";

const messages: Record<string, string> = {
  cancelled: "Sign-in was cancelled.",
  expired: "That sign-in link expired. Try again.",
  closed: "Mynd is in a private beta. Join the waitlist and we'll let you in soon.",
  not_configured: "Google sign-in isn't set up yet.",
  failed: "Sign-in didn't work. Try again.",
};

// The callback hands the session over in the URL fragment, which never reaches a server. Store it,
// then wipe the fragment from the address bar and history before going on.
export default function SignedIn() {
  const [error, setError] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    window.history.replaceState(null, "", "/signed-in");
    const token = params.get("token");
    if (token && setToken(token)) {
      window.location.replace("/");
      return;
    }
    // Reading the fragment is only possible after mount; this is the one state it sets.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(token ? "Site storage is unavailable. Enable it to sign in." : messages[params.get("error") ?? ""] ?? messages.failed);
  }, []);
  return <main className="gate"><div className="gate-card">
    {error ? <><p role="alert" className="notice error">{error}</p><Link href="/" className="btn block">Back to sign in</Link></>
      : <p role="status" className="muted">Signing you in…</p>}
  </div></main>;
}
