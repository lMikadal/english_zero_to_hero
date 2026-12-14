import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { SpeechAudioProvider } from "@/components/audio/SpeechAudioProvider";
import type { Accent } from "@/lib/audio/source";
import { SPEED_COOKIE, parseSpeed, speedRate } from "@/lib/audio/speed";
import { getAccent } from "./access";
import { rethrowIfSignedOut } from "@/lib/server/page-errors";

export default async function LearnLayout({ children }: { children: ReactNode }) {
  let accent: Accent = "us";
  try {
    accent = await getAccent();
  } catch (e) {
    rethrowIfSignedOut(e);
    // The page itself shows the database-error screen; the layout must not take the whole route down.
    console.error("Cannot read the learner's accent, using us:", e);
  }
  // the listening speed is a choice of this device (/settings), not of the profile
  const rate = speedRate(parseSpeed((await cookies()).get(SPEED_COOKIE)?.value));
  return <SpeechAudioProvider accent={accent} rate={rate}>{children}</SpeechAudioProvider>;
}
