// Web App Manifest, served at /manifest.webmanifest (Next adds the <link rel="manifest">). docs/ARCHITECTURE.md 3.2.
import type { MetadataRoute } from "next";
import { LIGHT } from "@/lib/pwa/brand-colors";
import { ICONS, MANIFEST_ICON_FILES } from "@/lib/pwa/icon";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "English Zero to Hero",
    short_name: "EZH",
    description: "ฝึกภาษาอังกฤษ 365 วัน สำหรับคนไทย",
    start_url: "/today",
    scope: "/",
    display: "standalone",
    lang: "th",
    background_color: LIGHT.bg,
    theme_color: LIGHT.bg,
    icons: MANIFEST_ICON_FILES.map((file) => {
      const { size, purpose } = ICONS[file];
      return { src: `/icons/${file}`, sizes: `${size}x${size}`, type: "image/png", purpose };
    }),
    shortcuts: [
      { name: "บทเรียนวันนี้", url: "/today" },
      { name: "ทบทวนคำศัพท์", url: "/review" },
    ],
  };
}
