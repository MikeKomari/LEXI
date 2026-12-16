import type { MetadataRoute } from "next";

/*
 * Web app manifest: lets "Add to Home Screen" open LEXI full screen with its
 * own name and icon. public/sw.js lets it open offline (TSD D-041); pages are
 * fetched network first, so an online launch still gets the latest deployment.
 *
 * Colours match the light theme background and the viewport themeColor in
 * layout.tsx, so the splash and status bar blend into the first screen.
 * Icons are copied from brand/web into public/icons.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "LEXI",
    short_name: "LEXI",
    description: "Local-first multilingual vocabulary workspace for Chinese, Japanese, and Korean.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fad3dd",
    theme_color: "#fad3dd",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
