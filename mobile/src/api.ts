import { authHeaders, credentialRejected } from "./auth";
import { API_BASE } from "./config";

export type Mode = "thought" | "meeting";
export type TypedNote = { at: number; text: string };
export type Filed = { id: string; seconds: number; words: number; speakers: number };

export class FileError extends Error {
  // `unfileable`: the server will never accept this recording (nothing heard, not a valid recording,
  // too long), so retrying cannot help.
  constructor(message: string, public readonly retryable: boolean, public readonly unfileable = false) { super(message); }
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
  if (response.status === 422) throw new FileError(message || "Nothing was heard or typed.", false, true);
  if (response.status === 400 || response.status === 413) throw new FileError(message || `Mynd could not use this recording (${response.status}).`, false, true);
  throw new FileError(message || `Mynd could not file it (${response.status}). Your recording is saved on this phone.`, true);
}

export type SavedLink = { id: string; repeated: boolean; title: string | null; channel: string | null; thumbnail: string };

// A link shared from Android's Share menu: the same server path as the website's /share (B8), which
// saves it with its YouTube title and thumbnail.
export async function shareLink(text: string, title: string): Promise<SavedLink> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/captures/link`, {
      method: "POST", headers: { ...(await authHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify({ text, title, device: "phone" }),
    });
  } catch (error) {
    const reason = error instanceof Error && error.message ? error.message : String(error);
    throw new FileError(`Could not reach Mynd (${reason}).`, true);
  }
  let body: { error?: string } & Partial<SavedLink> = {};
  try { body = await response.json(); } catch { /* not JSON */ }
  if (response.ok && body.id) return body as SavedLink;
  if (response.status === 401) {
    void credentialRejected();
    throw new FileError("Signed out. Sign in, and the link will be saved.", false);
  }
  throw new FileError(body.error || `Mynd could not save it (${response.status}).`, response.status >= 500);
}
