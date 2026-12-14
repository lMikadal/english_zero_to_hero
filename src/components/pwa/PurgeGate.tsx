"use client";
// The rule for a device whose purge failed (review 2026-12-14, src/lib/sw/purge-flag.ts): while the purge flag is set, a
// signed-in page shows NOTHING of the app. It purges the worker's copies first; only a purge that worked clears the flag
// and loads the page again (from the server, with the app). A failed purge stays closed with a retry. Public pages (nobody
// signed in) are never blocked: /login itself purges on sign-in. The flag is read from the server (the HTML has no app in
// it) and from the browser (a copy the worker served offline hides itself once it runs).
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/button-styles";
import { StatusScreen } from "@/components/ui/StatusScreen";
import { browserPurgeFlag, type PurgeFlag } from "@/lib/sw/purge-flag";
import { purgePageCaches, type PurgeResult } from "@/lib/sw/purge";

export const PURGE_GATE_TEXT = {
  working: "กำลังล้างข้อมูลเก่าในเครื่องนี้…",
  failed: "ล้างข้อมูลเก่าในเครื่องนี้ไม่สำเร็จ จึงยังไม่เปิดแอป ปิดแอปแล้วเปิดใหม่ หรือแตะ “ลองใหม่”",
} as const;

export type PurgeGateDeps = { purge(): Promise<PurgeResult>; reload(): void; flag: Pick<PurgeFlag, "get" | "clear"> };

const browserDeps: PurgeGateDeps = {
  purge: () => purgePageCaches(),
  reload: () => window.location.reload(),
  flag: browserPurgeFlag,
};

const noSubscribe = () => () => {};

export function PurgeGate({ active, required, children, deps = browserDeps }: { active: boolean; required: boolean; children: ReactNode; deps?: PurgeGateDeps }) {
  const flagged = useSyncExternalStore(noSubscribe, () => required || deps.flag.get(), () => required);
  const blocked = active && flagged;
  const [failed, setFailed] = useState(false);
  // a new try each time "ลองใหม่" is tapped
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!blocked) return;
    let gone = false;
    void deps.purge().then((r) => {
      if (gone) return;
      if (r === "not-purged") setFailed(true);
      else {
        deps.flag.clear();
        deps.reload();
      }
    });
    return () => {
      gone = true;
    };
  }, [blocked, deps, attempt]);

  if (!blocked) return <>{children}</>;
  return (
    <StatusScreen
      title="รอสักครู่"
      actions={
        failed ? (
          <button
            type="button"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
            className={buttonClass("primary")}
          >
            ลองใหม่
          </button>
        ) : undefined
      }
    >
      {failed ? (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-[15px] text-bad-fg">
          {PURGE_GATE_TEXT.failed}
        </p>
      ) : (
        <p role="status" className="text-base text-fg">
          {PURGE_GATE_TEXT.working}
        </p>
      )}
    </StatusScreen>
  );
}
