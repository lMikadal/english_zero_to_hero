// Which container the recorder writes. Client-safe and pure.
// Chrome / Android record webm (opus); iOS Safari only mp4 (docs/ARCHITECTURE.md 3.2). The recording is played back in the
// same browser, so any type it can record it can also play.
export const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"] as const;

/** The first supported candidate; `undefined` = let the browser choose (no check available, or none listed is supported). */
export function pickMimeType(isTypeSupported: ((type: string) => boolean) | undefined): string | undefined {
  if (!isTypeSupported) return undefined;
  return MIME_CANDIDATES.find((t) => isTypeSupported(t));
}
