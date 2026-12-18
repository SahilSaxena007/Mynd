import { Caveat, Courier_Prime } from "next/font/google";

// B4: the two writing styles that need a face every device has. Self-hosted at build time by
// next/font, so reading a note fetches nothing from Google.
export const handwritten = Caveat({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-handwritten", display: "swap" });
export const typewriter = Courier_Prime({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-typewriter", display: "swap" });
export const noteFontVariables = `${handwritten.variable} ${typewriter.variable}`;
