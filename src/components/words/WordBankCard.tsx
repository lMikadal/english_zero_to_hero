// /practice: the way into the word bank (/words). Static: it reads nothing, so it never fails on its own.
import Link from "next/link";
import { buttonClass } from "@/components/ui/button-styles";

export function WordBankCard() {
  return (
    <section aria-labelledby="word-bank-card-title" className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-4">
      <div className="min-w-0">
        <h2 id="word-bank-card-title" className="text-lg font-semibold">คลังคำ</h2>
        <p className="break-words text-sm text-muted">ดูคำศัพท์ทั้งหมด กรองตามระดับ หมวด และสถานะ และดูความคืบหน้าเทียบกับ <span lang="en">Oxford 3000</span></p>
      </div>
      <Link href="/words" className={buttonClass("secondary")}>เปิดคลังคำ</Link>
    </section>
  );
}
