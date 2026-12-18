import * as SecureStore from "expo-secure-store";
import { API_BASE } from "./config";

// The one place the app knows how it signs in. Today: the vault's SECRET_TOKEN, pasted once and
// kept in the phone's secure storage. B1's Google sign-in replaces this with a session token sent as
// `Authorization: Bearer …`; only this file changes.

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

export async function signOut(): Promise<void> {
  cached = null;
  await SecureStore.deleteItemAsync(KEY);
}
