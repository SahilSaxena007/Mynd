import { thumbnailUrl, watchUrl, youTubeId } from "@/lib/links/youtube";

// B8: a YouTube link shows as its thumbnail. The picture comes from the video id in the link, so it
// is the right one by construction. No referrer is sent to YouTube's image host.
export function VideoThumb({ id, title }: { id: string; title?: string }) {
  return <a href={watchUrl(id)} target="_blank" rel="noreferrer" style={{ display: "inline-block", maxWidth: 360, width: "100%" }}>
    {/* eslint-disable-next-line @next/next/no-img-element -- a remote thumbnail, shown as is */}
    <img src={thumbnailUrl(id)} alt={title ? `Thumbnail: ${title}` : "Video thumbnail"} loading="lazy" referrerPolicy="no-referrer"
      style={{ display: "block", width: "100%", aspectRatio: "4 / 3", objectFit: "cover", borderRadius: 10, background: "#eee" }} />
  </a>;
}

// The first YouTube link in a capture's text, for the captures list and the receipt.
export function CaptureVideo({ body }: { body: string }) {
  const link = body.match(/https?:\/\/[^\s<>"]+/g)?.map(youTubeId).find(Boolean);
  if (!link) return null;
  const title = /^YouTube: (.+)$/m.exec(body)?.[1];
  return <div style={{ margin: "6px 0" }}><VideoThumb id={link} title={title} /></div>;
}
