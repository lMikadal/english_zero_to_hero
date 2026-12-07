// /icons/icon-192.png, /icons/icon-512.png, /icons/maskable-512.png: the manifest icons (src/app/manifest.ts), rendered
// once at build time from src/lib/pwa/icon.tsx. Any other name is a 404.
import { MANIFEST_ICON_FILES, ICONS, renderIcon, type ManifestIconFile } from "@/lib/pwa/icon";

export const dynamicParams = false;

export function generateStaticParams(): { file: ManifestIconFile }[] {
  return MANIFEST_ICON_FILES.map((file) => ({ file }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }): Promise<Response> {
  const { file } = await params;
  if (!(MANIFEST_ICON_FILES as string[]).includes(file)) return new Response("Not found", { status: 404 });
  return renderIcon(ICONS[file as ManifestIconFile]);
}
