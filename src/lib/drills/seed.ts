// The seed of a drill: the same learner, weakness and local date always give the same order, on the device and on the server.
// Client-safe.
import { weaknessTag, type Weakness } from "@/lib/progress/weakness";

export const drillSeed = (userId: string, w: Weakness, date: string): string => `${userId}|${weaknessTag(w)}|${date}`;

/** FNV-1a (32 bit) of seed + id: a stable pseudo-random rank for ordering ties. */
export function seededRank(seed: string, id: string): number {
  let h = 0x811c9dc5;
  const s = `${seed}\u0000${id}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}
