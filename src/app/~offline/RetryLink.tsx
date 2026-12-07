"use client";

import { buttonClass } from "@/components/ui/button-styles";

/** "ลองใหม่" on the offline page: reloads the address in the address bar (the page that was asked for). A plain link to "/" without JavaScript. */
export function RetryLink() {
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load is the point: the service worker then asks the server again
    <a
      href="/"
      className={buttonClass("primary")}
      onClick={(e) => {
        e.preventDefault();
        window.location.reload();
      }}
    >
      ลองใหม่
    </a>
  );
}
