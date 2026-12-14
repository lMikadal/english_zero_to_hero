"use client";
// /settings "บัญชี" (docs/plans/login-plan.md I, F.4): who is signed in on this device and the one way out, "ออกจากระบบ"
// (this device only; user-password signs a learner out everywhere). Signing out:
//   - answers still waiting in the offline queue are KEPT on the device; with any, the learner is told how many first and
//     confirms with a second tap (they go out when this learner signs in here again);
//   - the server ends the session and clears the cookie (a 401 = already signed out: go on); a failure = stay and say so;
//   - the worker's copies of this learner's pages are purged, this tab's sessionStorage (the word search) is cleared, and
//     /login is a FULL page load (a fresh page with nobody's queue). checkpoint-skipped:* in localStorage stays (plan F.4).
//   - offline: the button is off ("ออกจากระบบต้องต่ออินเทอร์เน็ต").
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { MixedText } from "@/components/exercises/ui/MixedText";
import { SIGNED_OUT_KEY } from "@/components/pwa/BfcacheGuard";
import { buttonClass } from "@/components/ui/button-styles";
import { useOnline } from "@/components/ui/use-online";
import { apiFetch } from "@/lib/api-client/api-fetch";
import { getSyncSink } from "@/lib/offline/http-sink";
import { purgePageCaches, type PurgeResult } from "@/lib/sw/purge";

export const ACCOUNT_TEXT = {
  offline: "ออกจากระบบต้องต่ออินเทอร์เน็ต",
  failed: "ออกจากระบบไม่สำเร็จ ลองใหม่อีกครั้ง",
} as const;

export const pendingOnSignOutText = (n: number) => `มี ${n} รายการยังไม่ได้ส่ง จะส่งเมื่อคุณเข้าสู่ระบบอีกครั้งในเครื่องนี้`;

export type AccountDeps = {
  logout(): Promise<Response>;
  purge(): Promise<PurgeResult>;
  /** a full page load */
  navigate(url: string): void;
  /** this learner's answers still waiting (default: the offline queue's count) */
  pending?: number;
};

const browserDeps: AccountDeps = {
  logout: () => apiFetch("/api/auth/logout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
  purge: () => purgePageCaches(),
  navigate: (url) => window.location.replace(url),
};

const noSubscribe = () => () => {};

function usePending(given: number | undefined): number {
  const sink = given === undefined ? getSyncSink() : null;
  return useSyncExternalStore(
    sink ? sink.subscribe : noSubscribe,
    () => given ?? sink?.getState().pending ?? 0,
    () => 0,
  );
}

export function AccountCard({ name, isOwner, deps = browserDeps }: { name: string; isOwner: boolean; deps?: AccountDeps }) {
  const headingId = useId();
  const online = useOnline();
  const pending = usePending(deps.pending);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const warningRef = useRef<HTMLParagraphElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (confirming) warningRef.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  const signOut = async () => {
    setBusy(true);
    setError(null);
    let signedOut = false;
    try {
      const res = await deps.logout();
      // 401: the session was already gone (the proxy answers signed_out): this device is signed out either way
      signedOut = res.ok || res.status === 401;
    } catch {
      signedOut = false; // the app could not be reached
    }
    if (!signedOut) {
      setBusy(false);
      setConfirming(false);
      setError(ACCOUNT_TEXT.failed);
      return;
    }
    // a failed purge is logged by purgePageCaches; the next sign-in on this device purges again and refuses to go on without it
    await deps.purge();
    try {
      sessionStorage.clear();
      // the back-button guard: a signed-in page of this tab restored from the back/forward cache loads again (BfcacheGuard)
      sessionStorage.setItem(SIGNED_OUT_KEY, "1");
    } catch {
      // storage unavailable: nothing to clear
    }
    deps.navigate("/login");
  };

  const start = () => {
    if (pending > 0) setConfirming(true);
    else void signOut();
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
      <h2 id={headingId} className="text-lg font-bold">
        บัญชี
      </h2>
      <p className="flex flex-wrap items-center gap-2 text-base text-fg">
        <span data-account-name>
          <MixedText text={`เข้าสู่ระบบในชื่อ ${name}`} />
        </span>
        {isOwner ? <span className="rounded-full border border-line px-2.5 py-0.5 text-sm text-muted">เจ้าของ</span> : null}
      </p>
      {error ? (
        <p ref={alertRef} role="alert" tabIndex={-1} className="rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-[15px] text-bad-fg">
          {error}
        </p>
      ) : null}
      {confirming ? (
        <>
          <p ref={warningRef} tabIndex={-1} className="text-sm text-fg">
            {pendingOnSignOutText(pending)}
          </p>
          <button type="button" disabled={busy || !online} onClick={() => void signOut()} className={buttonClass("primary")}>
            ออกจากระบบเลย
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={buttonClass("secondary")}>
            ยกเลิก
          </button>
        </>
      ) : (
        <button type="button" disabled={busy || !online} onClick={start} className={buttonClass("secondary")}>
          ออกจากระบบ
        </button>
      )}
      {!online ? <p className="text-sm text-muted">{ACCOUNT_TEXT.offline}</p> : null}
    </section>
  );
}
