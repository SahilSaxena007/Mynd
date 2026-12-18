import { authHeaders, credentialRejected } from "./auth";
import { API_BASE } from "./config";

export type Mode = "thought" | "meeting";
export type TypedNote = { at: number; text: string };
export type Filed = { id: string; seconds: number; words: number; speakers: number };

export class FileError extends Error {
  constructor(message: string, public readonly retryable: boolean) { super(message); }
}

// "Done, file it": the whole recording goes to the server, which transcribes it and files one
// capture. The phone's copy is kept until this succeeds (and after: it moves to recordings/filed).
export async function fileRecording(uri: string, mode: Mode, typed: TypedNote[]): Promise<Filed> {
  const form = new FormData();
  // React Native's FormData takes a file by URI.
  form.append("audio", { uri, name: "recording.wav", type: "audio/wav" } as unknown as Blob);
  form.append("mode", mode);
  form.append("typed", JSON.stringify(typed));
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/capture/audio`, { method: "POST", headers: await authHeaders(), body: form });
  } catch (error) {
    // Say what actually went wrong: "No connection" hid a client-side upload bug once.
    const reason = error instanceof Error && error.message ? error.message : String(error);
    throw new FileError(`Could not send it (${reason}). Your recording is saved on this phone.`, true);
  }
  if (response.status === 201) return await response.json() as Filed;
  let message = "";
  try { message = ((await response.json()) as { error?: string }).error ?? ""; } catch { /* not JSON */ }
  if (response.status === 401) {
    void credentialRejected();
    throw new FileError("Signed out. Sign in again; the recording is kept on this phone.", false);
  }
  if (response.status === 422) throw new FileError(message || "Nothing was heard or typed.", false);
  throw new FileError(message || `Mynd could not file it (${response.status}). Your recording is saved on this phone.`, true);
}
