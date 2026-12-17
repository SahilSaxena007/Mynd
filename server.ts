// The web app's production entry point (Railway `npm start`). It is `next start` plus one thing
// Next's route handlers cannot do: the WebSocket for the phone's live transcript (B2).
import { createServer } from "node:http";
import { parse } from "node:url";

async function main() {
  const dev = process.argv.includes("--dev");
  if (!dev) Object.assign(process.env, { NODE_ENV: "production" });
  const { default: next } = await import("next");
  const { attachLiveRelay } = await import("./lib/transcribe/live-relay");
  const port = Number(process.env.PORT) || 3000;
  const app = next({ dev, hostname: "0.0.0.0", port });
  const handle = app.getRequestHandler();
  await app.prepare();
  const server = createServer((req, res) => { void handle(req, res, parse(req.url ?? "/", true)); });
  const upgrade = app.getUpgradeHandler();
  attachLiveRelay(server, (req, socket, head) => { void upgrade(req, socket, head); });
  server.listen(port, "0.0.0.0", () => console.log(`Mynd listening on ${port}${dev ? " (dev)" : ""}`));
}

void main();
