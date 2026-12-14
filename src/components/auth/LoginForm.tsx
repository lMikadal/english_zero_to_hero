"use client";
// The sign-in form of /login (docs/plans/login-plan.md I). Thai, one form, one accent button. The fields are what the iPhone
// keychain looks for (autocomplete username / current-password, name and password attributes, a real <form> submit), never
// auto-capitalised. After a success: the worker's copies of the previous learner's pages are purged FIRST (F.3), then a FULL
// page load of `next` (location.replace, not the router), so the root layout makes a fresh offline queue for this learner
// and a queue that paused on a 401 is sent (F.2). When nothing could be purged it does NOT go on: the new session is ended
// again and the page says so (L.3). Works without the service worker (no worker = nothing to purge).
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { othersText } from "@/components/settings/PendingQueueCard";
import { buttonClass } from "@/components/ui/button-styles";
import { useOnline } from "@/components/ui/use-online";
import { apiFetch } from "@/lib/api-client/api-fetch";
import { needsHttpsForLogin, safeNextPath, sameOriginHref } from "@/lib/auth/next-path";
import { getSyncSink, type WaitingLearner } from "@/lib/offline/http-sink";
import { purgePageCaches, type PurgeResult } from "@/lib/sw/purge";
import { browserPurgeFlag, type PurgeFlag } from "@/lib/sw/purge-flag";

export const LOGIN_TEXT = {
  wrong: "ชื่อหรือรหัสผ่านไม่ถูกต้อง",
  empty: "พิมพ์ชื่อและรหัสผ่านก่อน",
  busy: "ระบบไม่ว่างชั่วคราว ลองใหม่อีกครั้งในไม่กี่วินาที",
  database: "เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง",
  failed: "เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง",
  unreachable: "ติดต่อแอปไม่ได้ ตรวจการเชื่อมต่อแล้วลองใหม่",
  offline: "เข้าสู่ระบบต้องต่ออินเทอร์เน็ต",
  notPurged: "ล้างข้อมูลเก่าในเครื่องนี้ไม่สำเร็จ จึงยังไม่เปิดแอป ปิดแอปแล้วเปิดใหม่ แล้วเข้าสู่ระบบอีกครั้ง",
  // the purge failed AND the new session could not be ended: the next page load purges before showing the app (PurgeGate)
  notPurgedSignedIn: "ล้างข้อมูลเก่าในเครื่องนี้ไม่สำเร็จ ปิดแอปแล้วเปิดใหม่ แอปจะล้างข้อมูลเก่าให้ก่อนเปิดทุกครั้งจนกว่าจะสำเร็จ",
  needsHttps: "ที่อยู่นี้ (http) เข้าสู่ระบบไม่ได้ เปิดแอปผ่านที่อยู่ https ของเครื่องที่รันแอป (ชื่อ Tailscale ที่ลงท้ายด้วย .ts.net)",
  noScript: "ต้องเปิด JavaScript ในเบราว์เซอร์ก่อน จึงจะเข้าสู่ระบบได้",
  forgot: "ลืมรหัสผ่าน: เจ้าของแอปตั้งรหัสใหม่ได้ด้วยคำสั่ง make prod-user-password บนเครื่องที่รันแอป",
} as const;

/** 429: the wait, rounded up to whole minutes (at least 1). */
export const throttledText = (retryAfterSec: number) => `พิมพ์ผิดหลายครั้ง ลองใหม่ได้ในอีก ${Math.max(1, Math.ceil(retryAfterSec / 60))} นาที`;

export type LoginFormDeps = {
  post(body: { name: string; password: string }): Promise<Response>;
  purge(): Promise<PurgeResult>;
  /** a full page load */
  navigate(url: string): void;
  /** ends the session just made (when the purge failed): true = ended (or already gone), false = could not */
  logout(): Promise<boolean>;
  /** the "purge before the app shows anything" flag (src/lib/sw/purge-flag.ts) */
  purgeFlag: Pick<PurgeFlag, "set" | "clear">;
  /** this page was opened over plain http from another device (default: read from location) */
  insecure?: boolean;
  /** another learner's answers waiting on this device (default: the offline queue's count) */
  others?: readonly WaitingLearner[];
};

const jsonPost = (url: string, body: unknown) => apiFetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const browserDeps: LoginFormDeps = {
  post: (body) => jsonPost("/api/auth/login", body),
  purge: () => purgePageCaches(),
  // never anything but an address of this very origin (sameOriginHref checks `next` again and builds it against the origin)
  navigate: (url) => window.location.replace(sameOriginHref(url, window.location.origin)),
  logout: () =>
    jsonPost("/api/auth/logout", {}).then(
      (res) => res.ok || res.status === 401,
      () => false,
    ),
  purgeFlag: browserPurgeFlag,
};

const live = () => true;
const notLive = () => false;
const insecureHere = () => needsHttpsForLogin(window.location.protocol, window.location.hostname);

const NONE: readonly WaitingLearner[] = [];
const noSubscribe = () => () => {};

/** Another learner's answers waiting on this device, from the offline queue (nobody is signed in here: all are "others"). */
function useOthers(given: readonly WaitingLearner[] | undefined): readonly WaitingLearner[] {
  const sink = given ? null : getSyncSink();
  const others = useSyncExternalStore(
    sink ? sink.subscribe : noSubscribe,
    () => given ?? sink?.getState().others ?? NONE,
    () => NONE,
  );
  useEffect(() => void sink?.refreshWaiting?.(), [sink]);
  return others;
}

const FIELD = "min-h-12 w-full rounded-xl border border-control bg-card px-3.5 py-2 text-base text-fg";

async function errorOf(res: Response): Promise<{ text: string; waitSec?: number }> {
  const body = (await res.json().catch(() => null)) as { error?: unknown; retryAfterSec?: unknown } | null;
  if (res.status === 401) return { text: LOGIN_TEXT.wrong };
  if (res.status === 429) {
    const fromBody = typeof body?.retryAfterSec === "number" ? body.retryAfterSec : NaN;
    const sec = Number.isFinite(fromBody) && fromBody > 0 ? fromBody : Number(res.headers.get("retry-after")) || 60;
    return { text: throttledText(sec), waitSec: sec };
  }
  if (res.status === 503 && body?.error === "busy") return { text: LOGIN_TEXT.busy };
  if (res.status === 503 && body?.error === "database_unavailable") return { text: LOGIN_TEXT.database };
  return { text: LOGIN_TEXT.failed };
}

export function LoginForm({ next, deps = browserDeps }: { next: string; deps?: LoginFormDeps }) {
  const nameId = useId();
  const passwordId = useId();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const focusAfter = useRef<"password" | "alert" | null>(null);
  const online = useOnline();
  const others = useOthers(deps.others);
  // false in the server's HTML and until React runs: a native submit before then could only be a POST of an empty form,
  // and the fields cannot even be typed into (review 2026-12-14: no password may ever end up in an address)
  const hydrated = useSyncExternalStore(noSubscribe, live, notLive);
  const detectedInsecure = useSyncExternalStore(noSubscribe, insecureHere, notLive);
  const insecure = deps.insecure ?? detectedInsecure;
  const closed = !hydrated || insecure;

  // move focus once the message is on screen: back to the password after a wrong one, else to the message itself
  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === "password") passwordRef.current?.focus();
    else if (target === "alert") alertRef.current?.focus();
  }, [error]);

  const fail = (text: string, focus: "password" | "alert" = "alert") => {
    focusAfter.current = focus;
    setError(text);
    setSending(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending || blocked || !online || closed) return;
    if (name.trim() === "" || password === "") return fail(LOGIN_TEXT.empty);
    setSending(true);
    setError(null);
    let res: Response;
    try {
      res = await deps.post({ name, password });
    } catch {
      return fail(LOGIN_TEXT.unreachable);
    }
    if (!res.ok) {
      const { text, waitSec } = await errorOf(res);
      if (res.status === 401) {
        setPassword("");
        return fail(text, "password");
      }
      if (waitSec !== undefined) {
        setBlocked(true);
        setTimeout(() => setBlocked(false), waitSec * 1000);
      }
      return fail(text);
    }
    const purged = await deps.purge();
    if (purged === "not-purged") {
      // the flag first: whatever happens next, a page load of this device purges before it shows the app
      deps.purgeFlag.set();
      const ended = (await deps.logout()) || (await deps.logout()); // one retry
      return fail(ended ? LOGIN_TEXT.notPurged : LOGIN_TEXT.notPurgedSignedIn);
    }
    deps.purgeFlag.clear();
    deps.navigate(safeNextPath(next)); // the page goes away; the button stays "กำลังเข้าสู่ระบบ…" until it does
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-14">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl leading-[1.4] font-bold">เข้าสู่ระบบ</h1>
        <p lang="en" className="text-sm text-muted">
          English Zero to Hero
        </p>
      </header>
      {insecure ? (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-[15px] text-bad-fg">
          {LOGIN_TEXT.needsHttps}
        </p>
      ) : null}
      <noscript>
        <p className="text-base text-fg">{LOGIN_TEXT.noScript}</p>
      </noscript>
      {/* POST to this page, never GET: even a submit the script did not catch cannot put the fields in an address */}
      <form method="post" action="/login" className="flex flex-col gap-4" onSubmit={submit} noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={nameId} className="text-base font-medium">
            ชื่อ
          </label>
          <input
            id={nameId}
            name="username"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            disabled={closed}
            className={FIELD}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={passwordId} className="text-base font-medium">
            รหัสผ่าน
          </label>
          <div className="flex gap-2">
            <input
              ref={passwordRef}
              id={passwordId}
              name="password"
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              disabled={closed}
              className={`${FIELD} min-w-0 flex-1`}
            />
            <button
              type="button"
              aria-pressed={show}
              aria-controls={passwordId}
              onClick={() => setShow((s) => !s)}
              className="min-h-12 min-w-11 shrink-0 rounded-xl border border-line px-3 text-sm font-medium text-fg"
            >
              {show ? "ซ่อนรหัส" : "แสดงรหัส"}
            </button>
          </div>
        </div>
        {error ? (
          <p ref={alertRef} role="alert" tabIndex={-1} className="rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-[15px] text-bad-fg">
            {error}
          </p>
        ) : null}
        {!online ? (
          <p role="status" className="text-sm text-muted">
            {LOGIN_TEXT.offline}
          </p>
        ) : null}
        <button type="submit" disabled={sending || blocked || !online || closed} className={buttonClass("primary")}>
          {sending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
        </button>
      </form>
      {others.map((w) => (
        <p key={w.id} className="text-sm text-fg">
          {othersText(w)}
        </p>
      ))}
      <p className="text-sm text-muted">{LOGIN_TEXT.forgot}</p>
    </main>
  );
}
