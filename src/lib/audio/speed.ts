/**
 * How fast the "ฟัง" button speaks, chosen per device (a cookie, like the theme: the phone's voice and the computer's are
 * not the same speed). "ฟังช้า 0.75×" is not affected.
 */
export const SPEEDS = ["normal", "slow"] as const;
export type Speed = (typeof SPEEDS)[number];
export const DEFAULT_SPEED: Speed = "normal";
export const SPEED_COOKIE = "ezh-speed";

const RATE: Record<Speed, number> = { normal: 1, slow: 0.85 };
export const speedRate = (speed: Speed): number => RATE[speed];

const isSpeed = (v: string | null | undefined): v is Speed => (SPEEDS as readonly string[]).includes(v ?? "");
export const parseSpeed = (value: string | null | undefined): Speed => (isSpeed(value) ? value : DEFAULT_SPEED);

/** Cookie string for `document.cookie`: one year, whole site. */
export const speedCookie = (speed: Speed): string => `${SPEED_COOKIE}=${speed}; path=/; max-age=31536000; samesite=lax`;

/** Browser only: the speed this device has stored, or null when the cookie is missing or not a speed. */
export function storedSpeed(): Speed | null {
  const value = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SPEED_COOKIE}=`))
    ?.slice(SPEED_COOKIE.length + 1);
  return isSpeed(value) ? value : null;
}
