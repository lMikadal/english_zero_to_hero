# แผน: AI ตรวจงานเขียน และฝึกสนทนากับ AI (Claude)

สถานะ: PR 1 (แผนนี้ + การตั้งค่า, branch `feat/ai-config`, 2026-12-10) ฟีเจอร์ยังปิดอยู่ทั้งหมดและยังไม่มีการเรียก API ใดๆ แผนของ architect (2026-12-10) ปรับตามการตัดสินใจของเจ้าของวันที่ 2026-12-10 อ่านคู่กับ `docs/ARCHITECTURE.md` (Claude เรียกจาก server route เท่านั้น, โฟลเดอร์ `src/lib/ai/`), `docs/PROGRESS.md` §1, `docs/TESTING.md` และ `docs/DEPLOYMENT.md` หัวข้อ 5.1

ทั้งสองฟีเจอร์มีค่าใช้จ่ายจริงต่อการใช้งาน (เรียก Claude API ด้วยบัญชีของเจ้าของ) จึงเคยอยู่ในรายการ "ไม่สร้างจนกว่าจะสั่ง" ของ `docs/PLAN.md` เจ้าของสั่งแล้ว (2026-12-10)

ขอบเขต: ตรวจงานเขียน (`free_write`, `use_in_sentence`) และคุยต่อกับ AI ท้ายแบบฝึก `roleplay` **ไม่อยู่ในขอบเขต:** ไฟล์เสียง TTS และการให้คะแนนการออกเสียง

## 0. การตัดสินใจ

| # | เรื่อง | การตัดสินใจ | สถานะ |
|---|---|---|---|
| D1 | ตรวจงานเขียนเมื่อไร | ตรวจเมื่อผู้เรียนแตะปุ่ม "ให้ AI ตรวจ" หลังบันทึกคำตอบแล้วเท่านั้น ไม่ตรวจอัตโนมัติ | เจ้าของตัดสินแล้ว 2026-12-10 |
| D2 | ผลของ AI นับไหม | เป็นคำแนะนำเท่านั้น ไม่เปลี่ยนคะแนนบทเรียน จุดอ่อน หรือระดับ | เจ้าของตัดสินแล้ว 2026-12-10 |
| D3 | บทสนทนาอยู่ที่ไหน | ขั้น "คุยต่อกับ AI" ท้ายแบบฝึก `roleplay` ที่มีอยู่ ใช้ฉากและ `aiRole` เดิม ไม่มีหน้าแยก ไม่มีเนื้อหาใหม่ | เจ้าของตัดสินแล้ว 2026-12-10 |
| D4 | จำนวนรอบ | 8 รอบของผู้เรียนต่อหนึ่งบทสนทนา รอบละไม่เกิน 300 ตัวอักษร แล้วสรุปภาษาไทย 2–3 ข้อที่ควรแก้ | ค่าเริ่มต้นของผู้ทำ ยังไม่ได้ถาม |
| D5 | ออฟไลน์หรือไม่มีคีย์ | ไม่มีคีย์หรือฟีเจอร์ปิด = ไม่แสดงปุ่ม; ออฟไลน์ = "ต้องใช้อินเทอร์เน็ต" และไม่เข้าคิว บทเรียนยังบันทึกตามปกติ | ตามแผนเดิม (สอดคล้องกับ `docs/ARCHITECTURE.md`) |
| D6 | วงเงินต่อเดือน | **แอปไม่มีวงเงินของตัวเองโดยค่าเริ่มต้น** ("ตาม limit ของ package ของ api ที่ฉันสมัคร") วงเงินคือที่บัญชี Claude Console ของเจ้าของอนุญาต `AI_MONTHLY_CAP_USD` เป็นทางเลือก (ว่าง = ไม่มีวงเงินของแอป) แอปยังบันทึกการใช้ไว้แสดงผล และเมื่อ API ปฏิเสธเพราะเครดิต/วงเงินบัญชี ผู้เรียนต้องเห็นข้อความไทยที่ชัด (หัวข้อ 3.6) | เจ้าของตัดสินแล้ว 2026-12-10 (แทนข้อเสนอเดิม US$2) |
| D7 | เก็บผลไหม | เก็บผลตรวจและบทสนทนาในฐานข้อมูลของแอปเอง ย้อนอ่านได้ | ค่าเริ่มต้นของผู้ทำ ยังไม่ได้ถาม |
| D8 | ใช้โมเดลไหน | "โมเดลที่ถูกที่สุดที่ตรวจความถูกต้องได้แม่น" ชื่อโมเดลเป็นค่าตั้ง **ไม่มีค่าเริ่มต้น** ฟีเจอร์ที่ไม่ได้ตั้งโมเดล = ปิด เลือกจากผลการทดสอบเทียบ (eval, หัวข้อ 4.2) ซึ่งใช้เครดิตของเจ้าของ จึงต้องได้คำยืนยันพร้อมประมาณค่าใช้จ่ายก่อน | เจ้าของตัดสินแล้ว 2026-12-10 |
| D9 | คีย์ | เจ้าของสร้างคีย์ที่ platform.claude.com และใส่ในไฟล์ env เอง ผู้ทำไม่อ่าน/แก้ `.env`, `.env.prod` และไม่เขียนคีย์จริงหรือคล้ายจริงลงที่ใด | เจ้าของตัดสินแล้ว 2026-12-10 |

## 1. ข้อเท็จจริงใน repo ที่บังคับการออกแบบ

สิ่งที่มีอยู่:
- **`free_write`** (92 ข้อ, `src/components/exercises/FreeWrite.tsx`): ช่องพิมพ์ นับคำเทียบ `minWords` เก็บ `attempts.answer = {kind:"text", text, checklist?}` และ `score` เป็น null schema มี `rubric` แบบไม่บังคับอยู่แล้ว
- **`use_in_sentence`** (103 ข้อ, `UseInSentence.tsx`, `src/lib/answers/sentence-check.ts`): ตรวจบนเครื่อง (มีคำเป้าหมาย, อย่างน้อย 3 คำ) แล้วให้ประเมินตัวเอง เก็บ `{kind:"self", rating, text}` ซึ่งตั้งใจเก็บข้อความไว้ "ตรวจใหม่ทีหลัง"
- **`roleplay`** (37 ข้อ, `Roleplay.tsx`, `src/lib/answers/roleplay.ts`): บทพูดของคู่สนทนาตายตัว ตอบด้วย "พูดแล้ว" หรือพิมพ์ หนึ่ง attempt ต่อทั้งแบบฝึก schema มี `aiRole` "เก็บไว้สำหรับโหมด AI"
- **Route**: `route.ts` บาง → `runJsonRoute` (`src/lib/server/route.ts`) → handler ใน `src/lib/server/*-handler.ts`, สัญญา zod ใน `src/lib/<feature>/contract.ts`, กันซ้ำด้วย uuid จาก client, เทสต์ `*.int.test.ts` กับ Postgres จริง

ข้อที่ขัดกับสมมติฐานของแผนเดิม (ต้องออกแบบรอบ):
1. **คีย์ใน `.env.prod` ไม่ถึงแอปมาก่อน** เพราะ `docker-compose.prod.yml` ส่งเฉพาะตัวแปรที่ระบุ **แก้แล้วใน PR 1:** ส่งตัวแปร AI ทุกตัวแบบ `${VAR:-}` (ว่างเมื่อไม่ตั้ง, `docker compose config` ไม่ error)
2. **attempt ที่ประเมินตัวเองมี `score` null และจุดอ่อน/ระดับนับเฉพาะ score ที่ไม่ใช่ null** (`docs/PROGRESS.md` §1) ถ้าเขียนคะแนน AI ลงไปสูตรพัฒนาการจะเปลี่ยน ตาม D2 ผล AI จึงอยู่ตารางแยก ไม่แตะ `attempts`
3. **`runJsonRoute` รองรับแค่ JSON** และแปลง error ที่ไม่ใช่ฐานข้อมูลเป็น 500 ทั้งหมด จึงไม่ใช้ streaming (คำตอบสั้น) และ handler ต้องจับ error ของ SDK เอง
4. **กติกา "client เขียนข้อมูลผ่านคิวออฟไลน์" ไม่เหมาะกับการเรียก AI:** รอบสนทนาที่เข้าคิวไว้ไม่มีประโยชน์ และส่งซ้ำแบบไม่ระวังคือจ่ายเงินสองครั้ง จึงเป็นข้อยกเว้นที่ตั้งใจ: ไม่เข้าคิว, `id` ของคำขอกันจ่ายซ้ำ (D7 ทำให้ส่งซ้ำได้ผลเดิมโดยไม่เสียเงิน)
5. **ไม่มีแพ็กเกจ `server-only`** ตัวกันคือ `src/lib/client-safe.test.ts` **PR 1 เพิ่ม** `lib/ai/config` และ `lib/ai/client` เข้า `FORBIDDEN_SRC` แล้ว
6. **รอบ roleplay ที่ตอบ "พูดแล้ว" ไม่มีข้อความ** และไม่มี speech-to-text บทสนทนา AI จึงพิมพ์อย่างเดียว (การพูดผ่านแป้นพิมพ์ iOS ยังใช้ได้)
7. **`free_write` ไม่มี `maxLength`** (สัญญายอม 5000 ตัวอักษร) route ของ AI จึงต้องจำกัดเอง (1500)
8. **ไม่มี login** ด่านเดียวคือ `ALLOWED_IPS` และเมื่อ D6 ไม่มีวงเงินของแอป สิ่งที่กันการใช้เกินจึงเหลือ: วงเงินในบัญชี Claude Console, rate limit ของแอป (1 คำขอพร้อมกัน, 20 ครั้งต่อชั่วโมง) และ `AI_MONTHLY_CAP_USD` ถ้าเจ้าของตั้ง แนะนำให้เจ้าของตั้งวงเงินในบัญชีเอง (`docs/DEPLOYMENT.md` 5.1)
9. **(พบใน PR 1) e2e รันกับ production build** (`make e2e` ใช้ `docker-compose.prod.yml` + `docker-compose.e2e-prod.yml`, `NODE_ENV=production`) แต่ `AI_CLIENT=fake` ใช้ได้เฉพาะนอก production และมีเทสต์ห้ามไฟล์ compose ของ production ตั้งมัน แผนเดิมที่ให้ e2e ตั้ง `AI_CLIENT=fake` จึงทำไม่ได้ ข้อเสนอ: e2e ของหน้าจอ AI จำลองคำตอบที่ route ของแอปเองด้วย `page.route("/api/ai/**")` ของ Playwright ส่วนความถูกต้องของ handler ตรวจด้วย integration test กับ fake client ตัดสินใน PR 6

## 2. พฤติกรรมที่ผู้เรียนเห็น

- **ตรวจงานเขียน (D1, D2):** หลังบันทึกคำตอบ ปุ่ม "ให้ AI ตรวจ" แสดงผล: สรุปหนึ่งบรรทัด, ประโยคที่แก้แล้ว, ข้อผิดไม่เกิน 5 ข้อ (ประเภท, เดิม → แก้, คำอธิบายไทยสั้นๆ) และคำชมภาษาไทยหนึ่งบรรทัด น้ำเสียงอ่อนโยน ตามระดับ CEFR ของบท ป้ายบอกว่า "คำแนะนำ ไม่นับคะแนน"
- **คุยต่อกับ AI (D3, D4):** ขั้นท้าย `roleplay` ใช้ฉากและ `aiRole` เดิม ครบ 8 รอบแล้วสรุปภาษาไทย คำตอบของ AI อ่านออกเสียงด้วยเสียงของเครื่อง (ไม่ใช่ TTS แบบเสียเงิน)
- **ปิด/ออฟไลน์/ผิดพลาด (D5, หัวข้อ 3.6):** ไม่มีปุ่มเมื่อฟีเจอร์ปิด; ออฟไลน์ขึ้น "ต้องใช้อินเทอร์เน็ต"; ข้อผิดพลาดแต่ละแบบมีข้อความไทยบอกว่าเกิดอะไรและทำอะไรต่อ
- หน้าตาและข้อความจริงเป็นการตัดสินของเจ้าของ: ดูภาพหน้าจอที่ 360px ก่อน merge (PR 6, PR 8)

## 3. สถาปัตยกรรม

### 3.1 โฟลเดอร์
- `src/lib/ai/`: `config.ts` (PR 1), `status.ts` (PR 1, บรรทัดในหน้าตั้งค่า), `client.ts` (ไฟล์เดียวที่ import `@anthropic-ai/sdk`), `fake-client.ts`, `pricing.ts`, `budget.ts`, `errors.ts`
- `src/lib/writing-feedback/`: `contract.ts`, `prompt.ts`, `schema.ts`
- `src/lib/conversation/`: `contract.ts`, `prompt.ts`
- Handler: `src/lib/server/writing-feedback-handler.ts`, `conversation-handler.ts`
- Route: `src/app/api/ai/writing-feedback/route.ts`, `src/app/api/ai/conversation/route.ts`

### 3.2 การตั้งค่า (ทำแล้วใน PR 1)
ตัวแปร (ใน `.env.example`, `.env.prod.example`, ส่งผ่าน `docker-compose.prod.yml`, ตรวจใน `scripts/prod/check-env.sh`):

| ตัวแปร | ค่า | ว่าง/ไม่ตั้ง |
|---|---|---|
| `ANTHROPIC_API_KEY` | คีย์ของเจ้าของ (ใช้ได้เฉพาะใน `config.ts` ผ่าน `aiApiKey()` นอกนั้นรู้แค่ `hasKey`) | ทุกฟีเจอร์ปิด (`no_key`) |
| `AI_WRITING_ENABLED`, `AI_CONVERSATION_ENABLED` | `true` / `false` | ปิด (`disabled`) |
| `AI_WRITING_MODEL`, `AI_CONVERSATION_MODEL` | `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5` | ปิด (`no_model`); ชื่ออื่น = ปิด (`unknown_model`) |
| `AI_MONTHLY_CAP_USD` | ตัวเลขมากกว่า 0 | ไม่มีวงเงินของแอป (D6) |
| `AI_CLIENT` | `fake` (เฉพาะนอก production), `real` | real; ห้ามตั้งใน production เลย |

`readAiConfig(env)` เป็นฟังก์ชันบริสุทธิ์ ไม่ throw ไม่ทำให้แอปเริ่มไม่ได้ ฟีเจอร์ "เปิด" เมื่อมีคีย์ + flag `true` + โมเดลที่รู้จัก ลำดับเหตุผลเมื่อปิด: `no_key` → `disabled` → `no_model` → `unknown_model` → `invalid_setting` (เพิ่มจากที่ brief ระบุ: วงเงินหรือ `AI_CLIENT` ผิดรูปแบบ ปิดทั้งสองฟีเจอร์ เพราะถ้าเดาว่า "ไม่มีวงเงิน" จะใช้เงินเกินที่เจ้าของตั้งใจ) ฝั่ง production ค่าที่ผิดรูปแบบถูก `check-env.sh` ปฏิเสธก่อนเริ่ม; flag `true` ที่ไม่มีคีย์หรือไม่มีโมเดลเป็นแค่คำเตือน

client ไม่เคยเห็นคีย์: ได้แค่ boolean ผ่าน props ของ server component (`aiWriting`, `aiConversation`) ไม่มีตัวแปร `NEXT_PUBLIC_`

### 3.3 Claude port
`ClaudePort.complete({model, system, messages, format?, maxTokens, effort}) → {text | parsed, usage, stopReason, model}`
- adapter จริง: `new Anthropic({timeout: 20_000, maxRetries: 1})`
- Haiku ผ่าน `client.messages.create`; Sonnet และ Opus ผ่าน `client.beta.messages.create` พร้อม server-side fallback **(ต้องตรวจกับเอกสาร SDK ใน PR 3 ก่อนใช้)**
- ตั้ง `output_config: {effort: "low"}` เสมอ ไม่ใช้ `temperature`, prefill หรือ `thinking`
- ดู `stop_reason` ก่อนอ่านเนื้อหา: `refusal` → `ai_refused`, `max_tokens` → `ai_truncated` ไม่ parse JSON ที่ขาด
- error ของ SDK แปลงเป็น code ของแอป (หัวข้อ 3.6)

### 3.4 ตรวจงานเขียน
- คำขอ: `{id: uuid, exerciseId, text (≤1500)}` server โหลดโจทย์ ระดับ CEFR คำเป้าหมาย และ rubric จาก `content/` เอง client ไม่ส่งบริบท
- ผลแบบ structured output ตรวจซ้ำด้วย zod: `{verdict: "correct"|"minor_errors"|"needs_work", corrected, errors: [{type, original, fix, explainTh}], praiseTh}` (type: grammar, spelling, word_choice, word_order, punctuation, missing_word, extra_word)
- ตรวจฝั่ง server: `correct` ต้องไม่มี error และ `corrected` เท่ากับข้อความเดิม; เก็บ error ไม่เกิน 5 ข้อ; `max_tokens` 2000
- prompt ระบบตายตัว: บทบาท, อธิบายภาษาไทย, "ไม่แก้ภาษาอังกฤษที่ถูกอยู่แล้ว ทั้ง UK และ US", กติกาตามระดับ ข้อความผู้เรียนอยู่ในฟิลด์ JSON `learnerText` และ prompt ระบุว่าเป็นข้อมูล ไม่ใช่คำสั่ง ผลแสดงเป็นข้อความล้วน

### 3.5 บทสนทนา
- คำขอ: `{id, conversationId, exerciseId, history, message}` server ตรวจ history ซ้ำ (ไม่เกิน 16 ข้อความ, ข้อความละ 300 ตัวอักษร) และนับรอบต่อ `conversationId` จากบันทึกการใช้ จึงข้ามขีด 8 รอบไม่ได้
- คำตอบเป็นข้อความ 1–2 ประโยคตามระดับบท `max_tokens` 600 ไม่ใช้ streaming หน้าจอแสดง "กำลังพิมพ์…" และยกเลิกที่ 25 วินาที

### 3.6 ข้อผิดพลาด และเมื่อบัญชีหมดเครดิต/ถึงวงเงิน (ออกแบบไว้ ยังไม่สร้าง)
| สถานการณ์ | code ของแอป | HTTP | ข้อความถึงผู้เรียน (ร่าง ให้เจ้าของเลือกถ้อยคำ) |
|---|---|---|---|
| ฟีเจอร์ปิด/ไม่มีคีย์/คีย์ใช้ไม่ได้ (401/403 จาก API) | `ai_not_configured` | 503 | "ตอนนี้ยังใช้ AI ตรวจไม่ได้ (ยังไม่ได้ตั้งค่า)" |
| บัญชีเครดิตหมด หรือถึงวงเงินที่ตั้งใน Claude Console | `ai_billing` | 402 | "เครดิต AI ของบัญชีหมดหรือถึงวงเงินที่ตั้งไว้แล้ว ให้เจ้าของเติมเครดิตหรือปรับวงเงินที่ platform.claude.com คำตอบของคุณบันทึกไว้แล้ว" |
| ถึง `AI_MONTHLY_CAP_USD` (ถ้าตั้ง) | `ai_cap_reached` | 429 | "งบ AI ของเดือนนี้ที่ตั้งไว้ในแอปหมดแล้ว" |
| ถูกจำกัดอัตรา (429 จาก API หรือ rate limit ของแอป) | `ai_busy` | 429 | "AI ไม่ว่างตอนนี้ ลองใหม่ในอีกสักครู่" |
| API ล่ม/หมดเวลา | `ai_unavailable` | 502 | "ติดต่อ AI ไม่ได้ ลองใหม่อีกครั้ง" |
| AI ปฏิเสธ/คำตอบขาด | `ai_refused` / `ai_truncated` | 502 | "ตรวจข้อนี้ไม่ได้ ลองใหม่" |

การแยก `ai_billing` ออกจาก error อื่น: ดูจาก status และชนิด error ใน body ของ API (เช่น ข้อความเรื่อง credit balance / spend limit) **รูปแบบจริงของ error เรื่องเครดิตและวงเงินยังไม่ได้ตรวจ** ต้องยืนยันกับเอกสาร API ใน PR 3 แล้วเขียน contract test จากตัวอย่างที่บันทึกไว้ ถ้าแยกไม่ได้แน่ชัดให้ตกไปที่ `ai_unavailable` (ไม่เดา) ทุกกรณีบทเรียนยังบันทึกตามปกติ ไม่มีอะไรเข้าคิว

### 3.7 บันทึกการใช้ (D6, D7)
- ตารางใหม่ `ai_calls` (Drizzle migration): `id` (uuid ของคำขอ กันซ้ำ), `userId`, `feature`, `exerciseId`, `conversationId`, `model`, token เข้า/ออก/cache, `costMicroUsd`, `status`, `latencyMs`, `createdAt` ไม่มีข้อความ
- `ai_results` (`callId`, `result` jsonb) เก็บผลตรวจและบทสนทนา (D7) และใช้ตอบคำขอซ้ำโดยไม่เรียก API อีก
- **ถ้าตั้ง `AI_MONTHLY_CAP_USD`:** ก่อนเรียก เทียบยอดเดือนนี้ + ค่าใช้จ่ายสูงสุดที่จองไว้กับวงเงิน ภายใต้ lock ของแถว profile (แบบ `handleBuyPiece`) **ถ้าไม่ตั้ง:** ไม่เทียบ แต่ยังบันทึกทุกครั้งเพื่อแสดงยอดในหน้าตั้งค่า (PR 9)
- rate limit: 1 คำขอพร้อมกัน และ 20 ครั้งต่อชั่วโมง

### 3.8 ความเป็นส่วนตัวและ log
- ส่งให้ Claude เฉพาะข้อความของผู้เรียน + โจทย์ ระดับ คำเป้าหมาย ไม่มีชื่อ user id IP หรือประวัติ
- log มีแค่ feature, model, status, token, latency handler จับ error ของ SDK เอง `runJsonRoute` จึงไม่ print body ของคำขอ
- service worker ไม่ต้องแก้: `/api/*` เป็น `"none"` อยู่แล้ว และ POST ไม่ถูก cache การเรียก AI ไม่ผ่าน `http-sink`

## 4. การตรวจสอบ

### 4.1 โดยไม่เสียเงิน (ทุก PR, อยู่ใน `make check`)
- **เทสต์ไม่เรียก API จริงเด็ดขาด:** `vitest.setup.ts` ทำให้ fetch ไป `api.anthropic.com` throw (PR 3); CI ไม่มีคีย์
- unit: การอ่าน config (PR 1: `src/lib/ai/config.test.ts`), prompt builder, ตรวจ schema, ราคา, คณิตของวงเงิน
- contract test ของคำขอที่สร้างต่อโมเดล: มี effort, ไม่มี `temperature`, ช่อง fallback เฉพาะ Sonnet/Opus, ข้อความผู้เรียนอยู่ในฟิลด์ JSON เท่านั้น
- integration: handler กับ `fake-client.ts` ที่ฉีดผ่าน deps (แบบ `PictureSource` ใน `rewards-handler.ts`): ส่งซ้ำ, ถึงวงเงิน, ปฏิเสธ, ขาด, 401, 402/เครดิตหมด, 429, แถว ledger ไม่มีข้อความ
- ตัวกันคีย์ (PR 1): `src/lib/client-safe.test.ts` ห้าม client import `lib/ai/config` / `lib/ai/client`; `src/lib/ai/secret-scan.test.ts` หาสตริงรูปแบบคีย์ใน `src/`, `docs/`, `scripts/`, `e2e/`, `.env*.example` และ snapshot; `scripts/prod/prod-scripts.test.ts` ห้ามไฟล์ compose ของ production ตั้ง `AI_CLIENT`
- e2e: ดูข้อ 9 ของหัวข้อ 1

### 4.2 Eval เลือกโมเดล (เลือกทำ, ใช้เงินจริง, ต้องได้คำยืนยันจากเจ้าของ)
- ไฟล์: `scripts/ai-eval.ts`, `evals/writing/dataset.jsonl`
- ชุดข้อมูลราว 60 แถว `{id, level, task, text, expected: "correct"|"errors", errors: [{type, fix}]}` ประโยคถูกอย่างน้อย 20 แถว รวม UK/US และภาษาไม่เป็นทางการที่ยอมรับได้ เขียนเองทั้งหมดตามกฎของ repo
- ตัววัดต่อโมเดล: recall ของการจับข้อผิด, การแก้ผิดในประโยคที่ถูก, ประโยคที่แก้ตรงกับคำแก้ที่ยอมรับ, rubric ภาษาไทย (เจ้าของหรือผู้ตรวจอ่าน 15 ตัวอย่าง × 3 คำถามใช่/ไม่ใช่), ค่าใช้จ่ายต่อครั้ง, latency p50/p95
- เกณฑ์ที่เสนอ: recall ≥ 90%, แก้ผิด ≤ 5%, rubric ≥ 13/15 **โมเดลที่ถูกที่สุดที่ผ่านเกณฑ์ชนะ** (D8)
- ขั้น 1 `make ai-eval-estimate`: ไม่เรียก API พิมพ์ค่าใช้จ่ายสูงสุดจากจำนวนตัวอักษร (คาดว่าต่ำกว่า US$1.50 สำหรับทั้งสามโมเดล ต้องยืนยันด้วยราคาปัจจุบัน)
- ขั้น 2 หลังเจ้าของยืนยันเป็นลายลักษณ์อักษรเท่านั้น: `make ai-eval CONFIRM=spend` ใช้คีย์ที่เจ้าของใส่ไว้เอง
- ผลลง `docs/AI_EVAL.md` (ตาราง, วันที่, ชื่อโมเดล, การตัดสิน) และ `evals/writing/results/<date>.json` (ไม่มีคีย์) แล้วเจ้าของตั้ง `AI_*_MODEL` เอง

## 5. ลำดับ PR (ฟีเจอร์ปิดจนถึงขั้นสุดท้าย)

| # | เป้าหมาย | ไฟล์หลัก | เทสต์ | เจ้าของเห็น |
|---|---|---|---|---|
| 1 | แผนนี้ + การตั้งค่าและ env | `src/lib/ai/config.ts`, `status.ts`, env examples, prod compose, `check-env.sh`, docs | config unit, prod-scripts, client-safe, secret scan, หน้าตั้งค่า | บรรทัด "AI: ยังไม่ได้ตั้งค่า" ในหน้าตั้งค่า |
| 2 | บันทึกการใช้, ราคา, วงเงินที่เลือกได้ | `src/db/schema.ts` + migration, `pricing.ts`, `budget.ts` | unit, integration | ไม่มี |
| 3 | Claude port, adapter จริง, fake, การแปลง error (รวม `ai_billing`) | `client.ts`, `fake-client.ts`, `errors.ts`, `package.json` (SDK) | contract, network guard | ไม่มี |
| 4 | eval harness และชุดข้อมูล | `scripts/ai-eval.ts`, `evals/`, `Makefile` | scorer unit กับ fake | ประมาณค่าใช้จ่าย แล้วถูกถามว่าอนุมัติไหม |
| 5 | API ตรวจงานเขียน | `src/lib/writing-feedback/*`, handler, route | integration | ไม่มี |
| 6 | หน้าจอตรวจงานเขียน | `FreeWrite.tsx`, `UseInSentence.tsx`, `ui/AiFeedback.tsx` | component, e2e | ภาพหน้าจอ 360px |
| 7 | API บทสนทนา | `src/lib/conversation/*`, handler, route | integration | ไม่มี |
| 8 | หน้าจอบทสนทนา | `Roleplay.tsx`, `AiChat.tsx` | component, e2e | ภาพหน้าจอ |
| 9 | ยอดใช้เดือนนี้, เอกสารเปิดใช้, ติ๊ก `PLAN.md`, `FEATURE_MAP.md` | หน้าตั้งค่า, docs | integration | ยอดใช้เดือนนี้ |

## 6. ความเสี่ยงและคำถามที่ยังเปิด
- **Haiku อาจแก้เกินหรือเขียนไทยไม่ดี** eval ตัดสิน ถ้ามีแค่ Sonnet ผ่าน ค่าตรวจต่อครั้งสูงขึ้นราว 20 เท่า (ยังหลักเซนต์ต่อเดือน)
- **ไม่มีวงเงินของแอปโดยค่าเริ่มต้น (D6):** ถ้าบัญชีของเจ้าของไม่ได้ตั้งวงเงิน การใช้ผิดปกติ (บั๊กวนเรียก, อุปกรณ์ที่ไม่ควรเข้าถึง) จำกัดได้แค่ด้วย rate limit ของแอป แนะนำให้เจ้าของตั้ง spend limit ในบัญชี
- **รูปแบบ error เรื่องเครดิตหมด/ถึงวงเงิน** ยังไม่ได้ตรวจกับ API จริง (หัวข้อ 3.6) ทดสอบด้วยตัวอย่างที่บันทึกไว้ ไม่ใช่การทำให้บัญชีหมดเครดิตจริง
- **structured output อาจไม่รองรับข้อจำกัดความยาว** จึงมี zod ตรวจซ้ำ ยืนยันกับเอกสารใน PR 3 พร้อม structured output บน beta endpoint ที่ใช้ fallback
- **Haiku ปฏิเสธแล้วไม่มี fallback ฝั่ง server** ผู้เรียนเห็น "ตรวจข้อนี้ไม่ได้ ลองใหม่"
- **iOS PWA อาจพักคำขอเมื่ออยู่เบื้องหลัง** `id` ทำให้ลองใหม่ได้ปลอดภัยและไม่เสียเงินซ้ำเมื่อเก็บผลไว้ (D7)
- **ใครเขียนและติดป้ายชุดข้อมูล eval** (ต้องเขียนเองตามกฎของ repo) ยังไม่ได้ถาม
- **ราคาใน `pricing.ts`** ต้องปรับเมื่อราคาเปลี่ยน ยอดที่แสดงเป็นค่าประมาณจาก `usage` คูณราคา ไม่ใช่ใบแจ้งหนี้จริง
- **e2e กับ fake client** (หัวข้อ 1 ข้อ 9) ตัดสินใน PR 6
