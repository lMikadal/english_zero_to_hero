"use client";
// Client boundary for /rewards: the shared offline queue, the network state, the guess request and the id generator.
import { useState, useSyncExternalStore } from "react";
import { newId } from "@/lib/attempts/contract";
import { getSyncSink } from "@/lib/offline/http-sink";
import type { RewardsPageData } from "@/lib/rewards/view";
import { postGuess } from "./guess-request";
import { RewardsScreen } from "./RewardsScreen";

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};
/** The browser's own idea of being online (a wrong "online" still fails the request, which the screen says). */
const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
const sendGuess = postGuess();

export function RewardsApp({ data }: { data: RewardsPageData }) {
  const [sink] = useState(getSyncSink);
  return <RewardsScreen data={data} sink={sink} sendGuess={sendGuess} newId={newId} online={useOnline()} />;
}
