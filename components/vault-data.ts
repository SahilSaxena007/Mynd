"use client";

import { useCallback, useEffect, useState } from "react";
import { clearToken, authHeader } from "./token";
import type { Folder, Note, OrganizeRun } from "@/lib/db/types";

export type NoteJSON = Omit<Note, "createdAt" | "updatedAt"> & { createdAt: string; updatedAt: string };
export type VaultJSON = {
  folders: (Omit<Folder, "createdAt"> & { createdAt: string })[];
  notes: NoteJSON[];
  openQuickCalls: number;
  lastRun: (Omit<OrganizeRun, "startedAt" | "finishedAt"> & { startedAt: string; finishedAt: string }) | null;
};

export async function vaultFetch(url: string, options: RequestInit = {}) {
  const response = await fetch(url, { ...options, cache: "no-store",
    headers: { ...options.headers, ...authHeader() } });
  if (response.status === 401) clearToken();
  return response;
}

// The sidebar and the screen both want the vault: one request serves everyone asking at once.
let shared: { at: number; promise: Promise<VaultJSON> } | null = null;

function loadVault(fresh = false): Promise<VaultJSON> {
  if (!fresh && shared && Date.now() - shared.at < 3000) return shared.promise;
  const promise = vaultFetch("/api/vault", { signal: AbortSignal.timeout(15000) }).then(async (response) => {
    if (!response.ok) throw new Error("Could not load the vault.");
    return response.json() as Promise<VaultJSON>;
  });
  shared = { at: Date.now(), promise };
  promise.catch(() => { if (shared?.promise === promise) shared = null; });
  return promise;
}

export function forgetVault() { shared = null; }

export function useVault() {
  const [vault, setVault] = useState<VaultJSON | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    const next = await loadVault(true);
    setVault(next);
    setError("");
  }, []);
  useEffect(() => {
    let live = true;
    loadVault().then((result) => { if (live) setVault(result); },
      () => { if (live) setError("Could not load the vault. Reload to try again."); });
    return () => { live = false; };
  }, []);
  return { vault, error, reload, setVault };
}
