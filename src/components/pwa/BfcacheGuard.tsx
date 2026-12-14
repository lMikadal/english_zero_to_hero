"use client";
// The back button after signing out (review 2026-12-14): a page the browser restores from its back/forward cache never
// asks the server, so it would show the page of a learner who signed out. Signing out (AccountCard) leaves a mark in this
// tab's sessionStorage; a signed-in page restored from that cache while the mark is there loads again, and the proxy sends
// it to /login when nobody is signed in. The mark stays for the tab (a later sign-in does not make an old restored page
// right either).
import { useEffect } from "react";

export const SIGNED_OUT_KEY = "ezh:signed-out";

function markedSignedOut(): boolean {
  try {
    return sessionStorage.getItem(SIGNED_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

const reloadPage = () => window.location.reload();

export function BfcacheGuard({ signedIn, reload = reloadPage }: { signedIn: boolean; reload?: () => void }) {
  useEffect(() => {
    if (!signedIn) return;
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted && markedSignedOut()) reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [signedIn, reload]);
  return null;
}
