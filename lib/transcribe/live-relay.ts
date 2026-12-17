import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import WebSocket, { WebSocketServer } from "ws";
import { authenticate } from "../auth";
import { withOwner } from "../db/owner";
import { reserveLive, settle, TranscribeRefused, type Reservation } from "./guard";
import { CLOSE_STREAM, KEEP_ALIVE, LIVE_SAMPLE_RATE, openLiveSocket, parseLiveMessage, transcribeModel } from "./deepgram";
import type { CaptureMode } from "./format";

// The live transcript relay: phone ⇄ this server ⇄ provider. The provider key stays here, and the
// spend guard is enforced in code: the stream is cut when it reaches its reserved seconds.
//
// Phone → server: binary frames of 16 kHz mono 16-bit PCM; text {"type":"finish"} to end.
// Server → phone: {"type":"ready"}, {"type":"transcript","final":bool,"text":…,"speaker":n|null},
//                 {"type":"limit"} (cap reached, socket closes), {"type":"error","code":…}.

export const LIVE_PATH = "/api/transcribe/live";
const BYTES_PER_SECOND = LIVE_SAMPLE_RATE * 2;

export function attachLiveRelay(server: Server, passThrough?: (req: IncomingMessage, socket: Duplex, head: Buffer) => void) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://local");
    if (url.pathname !== LIVE_PATH) {
      if (passThrough) passThrough(req, socket, head);
      else socket.destroy();
      return;
    }
    const mode: CaptureMode = url.searchParams.get("mode") === "meeting" ? "meeting" : "thought";
    void userFor(req).then((userId) => {
      if (!userId) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (phone) => { void withOwner(userId, () => relay(phone, mode)); });
    });
  });
}

// The same check as every API route (lib/auth.ts authenticate): a session bearer token or the
// legacy SECRET_TOKEN header. Returns the owner the stream is billed to, or null.
async function userFor(req: IncomingMessage): Promise<string | null> {
  const headers = new Headers();
  for (const name of ["authorization", "secret_token"]) {
    const value = req.headers[name];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) headers.set(name, first);
  }
  try {
    return (await authenticate(new Request("http://local/", { headers })))?.id ?? null;
  } catch {
    console.error("Live transcription sign-in check failed.");
    return null;
  }
}

function send(phone: WebSocket, message: object) {
  if (phone.readyState === WebSocket.OPEN) phone.send(JSON.stringify(message));
}

async function relay(phone: WebSocket, mode: CaptureMode) {
  let reservation: Reservation;
  try {
    reservation = await reserveLive(transcribeModel());
  } catch (error) {
    const code = error instanceof TranscribeRefused ? "limit" : "unavailable";
    if (!(error instanceof TranscribeRefused)) console.error("Live transcription could not start.");
    send(phone, { type: "error", code });
    phone.close(1011);
    return;
  }

  const maxBytes = reservation.seconds * BYTES_PER_SECOND;
  let bytes = 0;
  let settled = false;
  let cut = false;
  let lastAudio = Date.now();
  const pending: Buffer[] = [];
  const provider = openLiveSocket(mode);

  const finish = async () => {
    if (settled) return;
    settled = true;
    clearInterval(keepAlive);
    try { await settle(reservation, "live", Math.ceil(bytes / BYTES_PER_SECOND)); }
    catch { console.error("Live transcription usage could not be settled; the reservation stands."); }
  };
  const keepAlive = setInterval(() => {
    // The provider closes a silent stream after ~10 s; Pause must not end the session.
    if (provider.readyState === WebSocket.OPEN && Date.now() - lastAudio > 3000) provider.send(KEEP_ALIVE);
  }, 2000);

  provider.on("open", () => {
    for (const chunk of pending.splice(0)) provider.send(chunk);
    send(phone, { type: "ready" });
  });
  provider.on("message", (data, isBinary) => {
    if (isBinary) return;
    const result = parseLiveMessage(data.toString(), mode);
    if (result) send(phone, { type: "transcript", ...result });
  });
  provider.on("error", () => send(phone, { type: "error", code: "provider" }));
  provider.on("close", () => {
    void finish();
    if (phone.readyState === WebSocket.OPEN) phone.close(1000);
  });

  phone.on("message", (data, isBinary) => {
    if (!isBinary) {
      if (data.toString().includes('"finish"') && provider.readyState === WebSocket.OPEN) provider.send(CLOSE_STREAM);
      return;
    }
    if (cut) return;
    const chunk = Buffer.isBuffer(data) ? data : Buffer.concat(data as Buffer[]);
    if (bytes + chunk.length > maxBytes) {
      cut = true;
      send(phone, { type: "limit" });
      if (provider.readyState === WebSocket.OPEN) provider.send(CLOSE_STREAM);
      else provider.terminate();
      return;
    }
    bytes += chunk.length;
    lastAudio = Date.now();
    if (provider.readyState === WebSocket.OPEN) provider.send(chunk);
    else if (provider.readyState === WebSocket.CONNECTING) pending.push(chunk);
  });
  phone.on("close", () => {
    if (provider.readyState === WebSocket.OPEN) provider.send(CLOSE_STREAM);
    else provider.terminate();
    setTimeout(() => { if (provider.readyState !== WebSocket.CLOSED) provider.terminate(); }, 5000).unref();
    void finish();
  });
}
