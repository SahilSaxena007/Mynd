// B8: a YouTube link shared into Mynd. The video id is read from the link by code; the title and
// channel come from YouTube's public oEmbed endpoint (no key); the thumbnail is derived from the id,
// so it never needs storing and can't be wrong.
const ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "www.youtu.be"]);

export function youTubeId(link: string): string | null {
  let url: URL;
  try { url = new URL(link); } catch { return null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;
  const path = url.pathname.split("/").filter(Boolean);
  const id = host.endsWith("youtu.be") ? path[0]
    : path[0] === "watch" ? url.searchParams.get("v")
    : ["shorts", "live", "embed", "v"].includes(path[0]) ? path[1] : null;
  return id && ID.test(id) ? id : null;
}

export function watchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

export function thumbnailUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

// What Android's Share menu hands over: usually just the link (with a tracking "si" parameter),
// sometimes a title line before it. The first YouTube link wins; the rest is the person's own words.
export function readShare(text: string): { id: string; extra: string } | null {
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+/g)) {
    const link = match[0].replace(/[).,!?]+$/, "");
    const id = youTubeId(link);
    if (id) {
      const extra = text.replace(link, " ").replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/\s+([.,!?)])/g, "$1").trim();
      return { id, extra: /[\p{L}\p{N}]/u.test(extra) ? extra : "" };
    }
  }
  return null;
}

export type VideoInfo = { title: string; channel: string };

export async function fetchVideoInfo(id: string): Promise<VideoInfo | null> {
  try {
    const url = new URL("https://www.youtube.com/oembed");
    url.search = new URLSearchParams({ url: watchUrl(id), format: "json" }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(6_000) });
    if (!response.ok) return null;
    const body = await response.json() as { title?: unknown; author_name?: unknown };
    const clean = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
    const title = clean(body.title, 200);
    return title ? { title, channel: clean(body.author_name, 100) } : null;
  } catch {
    return null;
  }
}

// The capture's text. One block the organiser files whole (kind 'link' is never split), so the title
// and the link always land together; the link is on its own line so a note shows its thumbnail.
export function linkCaptureBody(id: string, info: VideoInfo | null, extra: string): string {
  const said = extra && (!info || extra.toLowerCase() !== info.title.toLowerCase()) ? `${extra}\n` : "";
  const what = info ? `YouTube: ${info.title}${info.channel ? ` (${info.channel})` : ""}` : "YouTube video";
  return `${said}${what}\n${watchUrl(id)}`;
}
