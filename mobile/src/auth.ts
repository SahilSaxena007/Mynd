import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { Linking } from "react-native";
import { API_BASE } from "./config";

// The one place the app knows how it signs in. Normally Sign in with Google (B1's server flow, in a
// browser tab), which yields a session sent as `Authorization: Bearer …`. Sahil's vault token
// (SECRET_TOKEN) still works as a hidden fallback.

type Credential = { kind: "legacy" | "session"; token: string };
const KEY = "mynd.credential";
let cached: Credential | null = null;

export async function loadCredential(): Promise<Credential | null> {
  if (cached) return cached;
  const raw = await SecureStore.getItemAsync(KEY);
  if (!raw) return null;
  try {
    cached = JSON.parse(raw) as Credential;
  } catch {
    cached = null;
  }
  return cached;
}

function headersFor(credential: Credential): Record<string, string> {
  return credential.kind === "session"
    ? { Authorization: `Bearer ${credential.token}` }
    : { SECRET_TOKEN: credential.token };
}

export async function authHeaders(): Promise<Record<string, string>> {
  const credential = await loadCredential();
  if (!credential) throw new Error("Not signed in.");
  return headersFor(credential);
}

// Checks the token against the server before keeping it (CAP6).
export async function signInWithToken(token: string): Promise<"ok" | "wrong" | "offline"> {
  const credential: Credential = { kind: "legacy", token: token.trim() };
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/me`, { headers: headersFor(credential) });
  } catch {
    return "offline";
  }
  if (response.status === 401) return "wrong";
  if (!response.ok) return "offline";
  await SecureStore.setItemAsync(KEY, JSON.stringify(credential));
  cached = credential;
  return "ok";
}

// Is the stored credential still good? Used when the vault page says it has no session.
export async function checkSession(): Promise<"ok" | "rejected" | "offline"> {
  const credential = await loadCredential();
  if (!credential) return "rejected";
  try {
    const response = await fetch(`${API_BASE}/api/me`, { headers: headersFor(credential) });
    return response.status === 401 ? "rejected" : response.ok ? "ok" : "offline";
  } catch {
    return "offline";
  }
}

const signedOutListeners = new Set<() => void>();
export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => { signedOutListeners.delete(listener); };
}

export async function signOut(): Promise<void> {
  const credential = cached;
  cached = null;
  await SecureStore.deleteItemAsync(KEY);
  if (credential?.kind === "session") {
    fetch(`${API_BASE}/api/auth/signout`, { method: "POST", headers: headersFor(credential) }).catch(() => {});
  }
  signedOutListeners.forEach((listener) => listener());
}

// The server said 401: the session expired or was revoked. Back to the sign-in screen; recordings
// stay on the phone.
export async function credentialRejected(): Promise<void> {
  cached = null;
  await SecureStore.deleteItemAsync(KEY);
  signedOutListeners.forEach((listener) => listener());
}

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function base64url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += alphabet[(n >> 18) & 63] + alphabet[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += alphabet[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += alphabet[n & 63];
  }
  return out;
}

export type GoogleResult = "ok" | "cancelled" | "closed" | "failed" | "expired" | "offline";

const PENDING_KEY = "mynd.pending-sign-in";
const RETURN_URL = "mynd://signed-in";

// Sign in with Google: the server's B1 flow in a browser tab, which comes back to mynd://signed-in with
// a one-time code. The code is bound to a secret (the verifier) that never leaves this phone, so
// another app that caught the link could not use it (lib/app-sign-in.ts on the server).
//
// On Android, Expo's auth tab races "browser closed" against the incoming link, and the close can win
// even though the link arrived; so the app also listens for the link itself. The verifier is kept in
// SecureStore so that if Android restarted the app while the tab was open, the link still completes
// sign-in at launch (resumeSignIn).
// Opens a browser tab (Custom Tab) that finishes by handing back a mynd:// link, and returns that link,
// or null if the tab was closed first. Android's auth tab can report "closed" before the link
// arrives, so the app also listens for the link itself and waits briefly for it.
export async function openAuthTab(url: string, returnUrl: string): Promise<string | null> {
  let caught: string | null = null;
  const subscription = Linking.addEventListener("url", ({ url: link }) => {
    if (link.startsWith(returnUrl)) caught = link;
  });
  let returned: string | null = null;
  try {
    const result = await WebBrowser.openAuthSessionAsync(url, returnUrl);
    if (result.type === "success") returned = result.url;
    for (let i = 0; !returned && !caught && i < 20; i++) await new Promise((r) => setTimeout(r, 100));
  } finally {
    subscription.remove();
  }
  return returned ?? caught;
}

export async function signInWithGoogle(): Promise<GoogleResult> {
  const verifier = base64url(Crypto.getRandomBytes(32));
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier,
    { encoding: Crypto.CryptoEncoding.BASE64 });
  const challenge = digest.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await SecureStore.setItemAsync(PENDING_KEY, JSON.stringify({ verifier, at: Date.now() }));

  const url = await openAuthTab(`${API_BASE}/api/auth/google/start?app_challenge=${challenge}`, RETURN_URL);
  if (!url) return "cancelled";
  return completeSignIn(url);
}

// A mynd://signed-in link that reached the app at launch (Android restarted it during sign-in).
export async function resumeSignIn(url: string | null): Promise<GoogleResult | null> {
  if (!url?.startsWith(RETURN_URL)) return null;
  return completeSignIn(url);
}

async function completeSignIn(url: string): Promise<GoogleResult> {
  const raw = await SecureStore.getItemAsync(PENDING_KEY);
  await SecureStore.deleteItemAsync(PENDING_KEY);
  let verifier: string | null = null;
  try {
    const pending = raw ? JSON.parse(raw) as { verifier?: string; at?: number } : null;
    if (pending?.verifier && Date.now() - (pending.at ?? 0) < 10 * 60_000) verifier = pending.verifier;
  } catch { /* unreadable: start again */ }
  // The server puts the result in the query; older servers used the fragment.
  const [beforeHash, hash = ""] = url.split("#");
  const query = beforeHash.split("?")[1] ?? "";
  const fragment = new URLSearchParams(query.includes("code=") || query.includes("error=") ? query : hash);
  const code = fragment.get("code");
  if (!code) {
    const error = fragment.get("error");
    return error === "closed" ? "closed" : error === "cancelled" ? "cancelled" : error === "expired" ? "expired" : "failed";
  }
  if (!verifier) return "expired";
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/auth/app/exchange`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, verifier }),
    });
  } catch {
    return "offline";
  }
  if (response.status === 400) return "expired";
  if (!response.ok) return "failed";
  const { token } = await response.json() as { token?: string };
  if (!token) return "failed";
  const credential: Credential = { kind: "session", token };
  await SecureStore.setItemAsync(KEY, JSON.stringify(credential));
  cached = credential;
  return "ok";
}
