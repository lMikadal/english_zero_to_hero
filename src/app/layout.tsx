import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { OfflineQueue } from "@/components/pwa/OfflineQueue";
import { LOCAL_LEARNER } from "@/lib/api-client/learner";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { DARK, LIGHT } from "@/lib/pwa/brand-colors";
import { serviceWorkerEnabled } from "@/lib/sw/switch";
import { THEME_COOKIE, parseTheme } from "@/lib/theme/theme";
import "./fonts.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "English Zero to Hero",
  description: "ฝึกภาษาอังกฤษ 365 วัน สำหรับคนไทย",
  // Added to the iPhone home screen from Safari. Status bar "default", NOT "black-translucent": the pages have no top
  // safe-area padding, so a translucent bar would cover the top of every page. Manifest and icons: manifest.ts, icon.tsx,
  // apple-icon.tsx, icons/[file].
  appleWebApp: { capable: true, title: "EZH", statusBarStyle: "default" },
};

// viewport-fit=cover: without it iOS reports env(safe-area-inset-bottom) as 0 and the bottom bars' safe-area padding does nothing
// (an installed app's bars would sit under the home indicator). Every bottom bar pads with max(…, env(safe-area-inset-bottom)).
// themeColor follows the device setting only (a static export cannot see the theme cookie).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: LIGHT.bg },
    { media: "(prefers-color-scheme: dark)", color: DARK.bg },
  ],
};

// Reads the theme cookie on the server so the very first paint already has the right colours (no flash).
// "system" is resolved by a prefers-color-scheme media query in globals.css.
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="th" data-theme={theme}>
      <body className="min-h-screen bg-bg text-fg">
        {/* the offline queue on this device (docs/ARCHITECTURE.md 5.1): restored and sent on whichever page opens first. It
            wraps the page so the page's learner is bound before anything on it renders (docs/plans/login-plan.md F.2);
            before login exists that is always the local learner, with no database call (/~offline renders here too) */}
        <OfflineQueue learner={LOCAL_LEARNER}>{children}</OfflineQueue>
        {/* the offline cache (docs/ARCHITECTURE.md 3.2); SERVICE_WORKER=off, read per request, unregisters it instead */}
        <ServiceWorkerRegister enabled={serviceWorkerEnabled(process.env)} />
      </body>
    </html>
  );
}
