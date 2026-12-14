import Link from "next/link";
import { buttonClass } from "@/components/ui/button-styles";
import { StatusScreen } from "@/components/ui/StatusScreen";

export const FIRST_RUN_TEXT = {
  how: "เจ้าของแอปพิมพ์คำสั่งนี้บนเครื่องที่รันแอป แล้วตั้งชื่อและรหัสผ่าน:",
  dev: "(แอปที่ใช้พัฒนา: make user-owner)",
  data: "ข้อมูลเดิมทั้งหมดอยู่ในบัญชีนี้ ตั้งเสร็จแล้วแตะ “ลองใหม่”",
} as const;

/**
 * /login while nobody can sign in yet (docs/plans/login-plan.md B, I): no account has a name and a password. Says the one
 * command that fixes it, and nothing else: no form, no learner data. The proxy keeps every other page closed meanwhile.
 */
export function FirstRunScreen() {
  return (
    <StatusScreen
      title="ยังไม่ได้ตั้งบัญชี"
      actions={
        <Link href="/login" className={buttonClass("primary")}>
          ลองใหม่
        </Link>
      }
    >
      <p className="text-base leading-relaxed text-fg">{FIRST_RUN_TEXT.how}</p>
      <code lang="en" className="rounded-xl border border-line bg-card px-4 py-3 text-base">
        make prod-user-owner
      </code>
      <p className="text-sm leading-relaxed text-muted">{FIRST_RUN_TEXT.dev}</p>
      <p className="text-sm leading-relaxed text-muted">{FIRST_RUN_TEXT.data}</p>
    </StatusScreen>
  );
}
