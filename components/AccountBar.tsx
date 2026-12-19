"use client";

import { useEffect, useState } from "react";
import { toNativeApp } from "./native-app";
import { authHeader, clearToken } from "./token";
import { vaultFetch } from "./vault-data";

type Me = { email: string | null; name: string | null; legacyOwner: boolean };

// Who is signed in, and Sign out. Inside the Android app, sign out goes to the app (it signs out
// both the app and this page in one place).
export default function AccountBar({ compact = false }: { compact?: boolean }) {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    vaultFetch("/api/me", { signal: controller.signal })
      .then(async (response) => { if (response.ok) setMe((await response.json()).user); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  async function signOut() {
    if (toNativeApp({ type: "signOut" })) return;
    try { await fetch("/api/auth/signout", { method: "POST", headers: authHeader() }); }
    finally { clearToken(); }
  }
  if (!me) return null;
  const who = me.email ?? (me.legacyOwner ? "Signed in with an access token" : "Signed in");
  return <p className="small" style={compact ? { overflowWrap: "anywhere" } : { textAlign: "center", padding: "16px 8px 0", overflowWrap: "anywhere" }}>
    {who}{compact ? <br /> : " · "}
    <button type="button" className="link-btn" onClick={() => void signOut()}>Sign out</button>
  </p>;
}
