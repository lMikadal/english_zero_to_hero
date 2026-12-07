// Browser-tab icon (Next adds the <link rel="icon">). Same mark as the app icons, src/lib/pwa/icon.tsx.
import { ICONS, renderIcon } from "@/lib/pwa/icon";

export const size = { width: ICONS.favicon.size, height: ICONS.favicon.size };
export const contentType = "image/png";

export default function Icon() {
  return renderIcon(ICONS.favicon);
}
