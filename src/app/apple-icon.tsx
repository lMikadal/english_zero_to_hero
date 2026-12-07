// apple-touch-icon (Next adds the <link>): what iOS shows on the home screen. Opaque, see src/lib/pwa/icon.tsx.
import { ICONS, renderIcon } from "@/lib/pwa/icon";

export const size = { width: ICONS.apple.size, height: ICONS.apple.size };
export const contentType = "image/png";

export default function AppleIcon() {
  return renderIcon(ICONS.apple);
}
