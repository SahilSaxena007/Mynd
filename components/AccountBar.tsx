"use client";

import { useEffect, useState } from "react";
import { toNativeApp } from "./native-app";
import { authHeader, clearToken } from "./token";
import { vaultFetch } from "./vault-data";

type Me = { email: string | null; name: string | null; legacyOwner: boolean };

export default function AccountBar() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    vaultFetch("/api/me", { signal: controller.signal })
      .then(async (response) => { if (response.ok) setMe((await response.json()).user); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  async function signOut() {
    // Inside the Android app, the app signs out (both the app and this page, in one place).
    if (toNativeApp({ type: "signOut" })) return;
    try { await fetch("/api/auth/signout", { method: "POST", headers: authHeader() }); }
    finally { clearToken(); }
  }
  if (!me) return null;
  return <p style={{ fontSize: 14, color: "#666", borderTop: "1px solid #eee", paddingTop: 12, marginTop: 32 }}>
    {me.email ? <>Signed in as {me.email}</> : me.legacyOwner ? "Signed in with an access token" : "Signed in"}
    {" · "}<button type="button" onClick={signOut} style={{ background: "none", border: 0, padding: 0,
      color: "#245bc4", textDecoration: "underline", font: "inherit", cursor: "pointer" }}>Sign out</button>
  </p>;
}
