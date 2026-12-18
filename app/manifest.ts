import type { MetadataRoute } from "next";
import { isStaging } from "../lib/app-env";

export default function manifest(): MetadataRoute.Manifest {
  const name = isStaging() ? "Mynd staging" : "Mynd";
  return {
    name, short_name: name, display: "standalone", start_url: "/",
    theme_color: "#8f6ac4", background_color: "#ffffff",
    icons: [192, 512].map((size) => ({ src: `/icon/${size}`, sizes: `${size}x${size}`, type: "image/png" })),
    // B8: once Mynd is installed from the browser on Android, it appears in the Share menu (YouTube's
    // included); a shared link opens /share, which saves it.
    share_target: { action: "/share", method: "GET", params: { title: "title", text: "text", url: "url" } },
  };
}
