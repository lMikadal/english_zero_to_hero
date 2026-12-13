import { MixedText } from "@/components/exercises/ui/MixedText";
import { WORDS_SHELL, WordsHeader } from "@/components/words/WordsHeader";

// /install: how to add the app to the home screen (docs/ARCHITECTURE.md 3.2 "การติดตั้ง"). Reached from /settings; no
// main nav (the (main) group holds only the four menu pages), one way back like /words. Static text, no database.
const IOS_STEPS = [
  "เปิดแอปนี้ใน Safari (ต้องเป็น Safari)",
  "แตะปุ่มแชร์ (สี่เหลี่ยมที่มีลูกศรชี้ขึ้น) ที่แถบด้านล่างของ Safari",
  "เลื่อนลงแล้วแตะ “เพิ่มไปยังหน้าจอโฮม” แล้วแตะ “เพิ่ม” ที่มุมขวาบน",
  "ปิด Safari แล้วเปิดแอปจากไอคอน EZH บนหน้าจอโฮม",
];

export default function InstallPage() {
  return (
    <main className={WORDS_SHELL}>
      <WordsHeader title={<h1 className="text-xl font-bold">ติดตั้งแอปลงหน้าจอโฮม</h1>} backHref="/settings" backLabel="กลับไปหน้าตั้งค่า" back="arrow" />
      <p className="text-muted">ติดตั้งแล้วแอปจะเปิดเต็มจอเหมือนแอปทั่วไป ไม่มีแถบที่อยู่เว็บ</p>

      <section aria-labelledby="install-ios" className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
        <h2 id="install-ios" className="font-semibold">
          <MixedText text="iPhone และ iPad" />
        </h2>
        <ol aria-label="ขั้นตอนบน iPhone" className="flex list-decimal flex-col gap-2 pl-5">
          {IOS_STEPS.map((s) => (
            <li key={s}>
              <MixedText text={s} />
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="install-note" className="flex flex-col gap-2 rounded-[20px] border border-line bg-hint-soft p-5">
        <h2 id="install-note" className="font-semibold">ข้อควรรู้</h2>
        <p>หลังเพิ่มแล้ว ให้เปิดแอปจากไอคอนใหม่อย่างน้อยหนึ่งครั้ง แอปจึงจะทำงานแบบเต็มจอ</p>
        <p>ไอคอนที่เคยเพิ่มไว้ก่อนอัปเดตนี้ยังใช้ได้ตามเดิม ถ้าอยากได้ไอคอนแบบใหม่ ให้เพิ่มอีกครั้งตามขั้นตอนข้างบน ผลการเรียนเก็บไว้ที่เซิร์ฟเวอร์ ไม่หายไปไหน</p>
      </section>

      <p className="text-sm text-muted">
        <MixedText text="Android และคอมพิวเตอร์: เปิดใน Chrome หรือ Edge แล้วเลือก “ติดตั้งแอป” จากเมนู ⋮ หรือจากไอคอนติดตั้งที่ช่องที่อยู่เว็บ" />
      </p>
    </main>
  );
}
