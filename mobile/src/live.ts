import { authHeaders } from "./auth";
import { base64ToBytes } from "./base64";
import { LIVE_URL } from "./config";
import type { Mode } from "./api";

// The live preview: PCM chunks to the server's relay, transcript lines back. Only a preview — what
// gets filed is the whole recording, transcribed after "Done" — so a dropped connection costs
// nothing but the preview. It reconnects by itself while the recording runs.

export type LiveLine = { final: boolean; text: string; speaker: number | null };
export type LiveState = "connecting" | "live" | "reconnecting" | "limit" | "off";

type Handlers = { onLine: (line: LiveLine) => void; onState: (state: LiveState) => void };

export class LiveTranscript {
  private socket: WebSocket | null = null;
  private stopped = false;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private state: LiveState = "off";

  constructor(private mode: Mode, private readonly handlers: Handlers) {}

  start() {
    this.stopped = false;
    void this.connect();
  }

  setMode(mode: Mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    // Speaker separation is chosen when the stream opens: reopen it.
    this.socket?.close();
  }

  sendBase64(chunk: string) {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const bytes = base64ToBytes(chunk);
    socket.send(bytes.buffer as ArrayBuffer);
  }

  finish() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    const socket = this.socket;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "finish" }));
      setTimeout(() => socket.close(), 3000);
    } else {
      socket?.close();
    }
    this.setState("off");
  }

  private setState(state: LiveState) {
    if (state === this.state) return;
    this.state = state;
    this.handlers.onState(state);
  }

  private async connect() {
    if (this.stopped) return;
    this.setState(this.attempt === 0 ? "connecting" : "reconnecting");
    let headers: Record<string, string>;
    try { headers = await authHeaders(); } catch { this.setState("off"); return; }
    // React Native's WebSocket takes headers as a third argument (the DOM typings do not know it).
    const NativeSocket = WebSocket as unknown as new (url: string, protocols: undefined, options: { headers: Record<string, string> }) => WebSocket;
    const socket = new NativeSocket(`${LIVE_URL}?mode=${this.mode}`, undefined, { headers });
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    let limited = false;
    socket.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      let message: { type?: string; final?: boolean; text?: string; speaker?: number | null; code?: string };
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.type === "ready") { this.attempt = 0; this.setState("live"); }
      if (message.type === "transcript" && message.text) {
        this.handlers.onLine({ final: Boolean(message.final), text: message.text, speaker: message.speaker ?? null });
      }
      if (message.type === "limit" || (message.type === "error" && message.code === "limit")) limited = true;
    };
    socket.onclose = () => {
      if (this.socket === socket) this.socket = null;
      if (this.stopped) return;
      if (limited) { this.setState("limit"); return; }
      this.attempt += 1;
      this.setState("reconnecting");
      const delay = Math.min(15000, 1000 * 2 ** Math.min(this.attempt - 1, 4));
      this.timer = setTimeout(() => { void this.connect(); }, delay);
    };
  }
}
