"use client";

import { useSyncExternalStore } from "react";

// B2: the Android app shows this website inside a WebView and marks the page before it loads
// (window.MyndNative). Inside the app, capture, sign-out and Google sign-ins belong to the app, so the
// few places that do them ask the app instead.
type Bridge = { postMessage(message: string): void };
type NativeWindow = Window & { MyndNative?: { inApp?: boolean }; ReactNativeWebView?: Bridge };

function inApp(): boolean {
  const w = window as NativeWindow;
  return Boolean(w.MyndNative?.inApp && w.ReactNativeWebView);
}

const noSubscribe = () => () => {};

// False on the server and during hydration, then the real answer.
export function useInNativeApp(): boolean {
  return useSyncExternalStore(noSubscribe, inApp, () => false);
}

export type NativeMessage =
  | { type: "capture"; mode?: "thought" | "meeting" }
  | { type: "signOut" }
  | { type: "signedOut" };

export function toNativeApp(message: NativeMessage): boolean {
  if (!inApp()) return false;
  (window as NativeWindow).ReactNativeWebView!.postMessage(JSON.stringify(message));
  return true;
}

export function isInNativeApp(): boolean {
  return typeof window !== "undefined" && inApp();
}
