import { ImageResponse } from "next/og";
import { AppIconArt } from "../components/app-icon-art";

export function generateImageMetadata() {
  return [192, 512].map((size) => ({ id: String(size), size: { width: size, height: size }, contentType: "image/png" }));
}

export default async function Icon({ id }: { id: Promise<string> }) {
  const size = (await id) === "512" ? 512 : 192;
  return new ImageResponse(<AppIconArt size={size} />, { width: size, height: size });
}
