import type { Metadata } from "next";
import { buttonClass } from "@/components/ui/button-styles";
import { StatusScreen } from "@/components/ui/StatusScreen";
import { RetryLink } from "./RetryLink";

export const metadata: Metadata = { title: "ออฟไลน์ · English Zero to Hero" };

// /~offline: precached by the service worker at install and shown in place of a page that was never opened on this device
// while there is no connection (docs/ARCHITECTURE.md 3.2). The address bar keeps the address that was asked for, so
// "ลองใหม่" reloads it (RetryLink). No database, no nav.
export default function OfflinePage() {
  return (
    <StatusScreen
      icon="📶"
      title="ไม่มีการเชื่อมต่อ"
      actions={
        <>
          <RetryLink />
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className={buttonClass("secondary")}>กลับหน้าแรก</a>
        </>
      }
    >
      <p className="text-sm leading-relaxed text-muted">
        ตอนนี้ติดต่อแอปไม่ได้ (อาจไม่มีอินเทอร์เน็ต หรือคอมที่บ้านปิดอยู่) และหน้านี้ยังไม่เคยเปิดในเครื่องนี้ จึงเปิดแบบออฟไลน์ไม่ได้
      </p>
      <p className="text-sm leading-relaxed text-muted">
        คำตอบที่ทำไปแล้วเก็บไว้ในแอป และจะส่งให้เองเมื่อกลับมาออนไลน์ ถ้ายังไม่ปิดแอป หน้าที่เคยเปิดแล้วยังใช้ได้ แต่ตัวเลขความคืบหน้าอาจยังไม่อัปเดต
      </p>
    </StatusScreen>
  );
}
