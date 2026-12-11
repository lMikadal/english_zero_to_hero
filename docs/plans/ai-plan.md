# แผน: AI ตรวจงานเขียน และฝึกสนทนากับ AI (Claude)

สถานะ: PR 1 (แผนนี้ + การตั้งค่า, branch `feat/ai-config`, 2026-12-10), PR 2 (บันทึกการใช้ ราคา วงเงิน, branch `feat/ai-ledger`, 2026-12-11) และ PR 3 (Claude port, adapter จริง, fake, ตัวกันเครือข่ายของเทสต์, branch `feat/ai-client`, 2026-12-11) ฟีเจอร์ยังปิดอยู่ทั้งหมดและยังไม่มีการเรียก API ใดๆ (ยังไม่มีฟีเจอร์ไหนใช้ port) แผนของ architect (2026-12-10) ปรับตามการตัดสินใจของเจ้าของวันที่ 2026-12-10 อ่านคู่กับ `docs/ARCHITECTURE.md` (Claude เรียกจาก server route เท่านั้น, โฟลเดอร์ `src/lib/ai/`), `docs/PROGRESS.md` §1, `docs/TESTING.md` และ `docs/DEPLOYMENT.md` หัวข้อ 5.1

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
- `src/lib/ai/`: `config.ts` (PR 1), `status.ts` (PR 1, บรรทัดในหน้าตั้งค่า), `port.ts` (PR 3, interface `ClaudePort` และ code ของ error), `client.ts` (PR 3, ไฟล์เดียวที่โหลด `@anthropic-ai/sdk` ตอนรัน: adapter จริง, `buildRequest`, `mapSdkError`, `getClaudePort`), `fake-client.ts` (PR 3), `pricing.ts`, `budget.ts`, `ledger.ts` (PR 2) (การแปลง error อยู่ใน `client.ts` จึงไม่มี `errors.ts` แยก)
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

### 3.3 Claude port (สร้างแล้วใน PR 3)
`ClaudePort.complete({model, system, messages, format?, maxTokens, effort, signal?})` → `{kind: "ok", text, parsed?, usage: {input, output, cacheRead, cacheWrite}, model, stopReason}` หรือ `{kind: "error", code}` ไม่ throw เมื่อ API ล้ม ไม่คืนหรือ log ข้อความของคำขอหรือคีย์ `messages` และ `format` ใช้ type ของ SDK เอง (`Anthropic.MessageParam`, `Anthropic.JSONOutputFormat`)
- adapter จริง (`createClaudeClient`): `new Anthropic({apiKey, timeout: 20_000, maxRetries: 1})` คีย์มาจาก `aiApiKey()` ของ `config.ts` ผ่าน `getClaudePort(env)` เท่านั้น (ไม่มีคีย์ = `null`, `AI_CLIENT=fake` = `FakeClaudePort`)
- **ตรวจกับเอกสาร SDK และ type ที่ติดตั้ง (`@anthropic-ai/sdk` 1.19.0) แล้ว:** Haiku 5.5 ผ่าน `client.messages.create` ไม่มีช่อง fallback (Haiku 5.5 ไม่มี server-side fallback และ `fallbacks` แบบ list เป็น 400); Sonnet 5.5 และ Opus 5.5 ผ่าน `client.beta.messages.create` พร้อม `fallbacks: "default"` (type `BetaFallbacksParam = Array<BetaFallbackParam> | "default"`) และ `betas: ["server-side-fallback-2026-07-01"]` (มีใน union `AnthropicBeta`; SDK ส่งเป็น header `anthropic-beta` ไม่ใส่ใน body และใช้ path `/v1/messages` เดียวกัน) fallback ทำงานเฉพาะเมื่อถูกปฏิเสธด้วยเหตุผลด้านนโยบาย rate limit/overload ไม่ fallback
- **structured output บน beta endpoint:** `BetaOutputConfig` มี `format?: BetaJSONOutputFormat` และ `effort` เหมือนฝั่งปกติ จึงส่ง `output_config: {effort, format}` ได้ทั้งสองทาง adapter parse JSON เองจาก text block (ไม่ใช้ `messages.parse()`) แล้วคืนเป็น `parsed` ส่วน zod ตรวจซ้ำที่ผู้เรียก เอกสารไม่ได้บอกว่า structured output รองรับข้อจำกัดความยาว จึงยังคง zod ไว้ตามแผน
- `output_config.effort` ใส่เสมอ (ค่าเริ่มต้นต่างกัน: Haiku/Opus 5.5 = medium, Sonnet 5.5 = high) ไม่ส่ง `temperature`/`top_p`/`top_k`/`thinking` (adaptive เป็นค่าเริ่มต้น `disabled` เป็น 400 บน Opus/Sonnet 5.5) และไม่มี prefill: `buildRequest` ปฏิเสธบทสนทนาที่ว่างหรือจบด้วย assistant
- ดู `stop_reason` ก่อนอ่านเนื้อหา: `refusal` → `ai_refused`, `max_tokens` และ `model_context_window_exceeded` → `ai_truncated` (ไม่ parse JSON ที่ขาด), `end_turn`/`stop_sequence` = ปกติ, อื่นๆ (`tool_use`, `pause_turn`) → `ai_unavailable`; อ่านเฉพาะ block `text` (ข้าม `thinking` และ `fallback`) ไม่มี text หรือ JSON parse ไม่ได้ → `ai_unavailable` `model` ในผลคือโมเดลที่ตอบจริง (fallback อาจตอบแทน)
- `usage` คือของรอบที่ตอบ (top-level) เมื่อมี fallback รอบที่ถูกปฏิเสธอยู่ใน `usage.iterations` ซึ่ง port ยังไม่รวม **(PR 2: ยังไม่นับ)** `pricing.ts` คิดเฉพาะ `usage` ที่ port ส่งมา ค่าของรอบที่ถูกปฏิเสธก่อน fallback จึงยังไม่อยู่ในยอด (ยอดของแอปอาจต่ำกว่าจริงกรณีนี้ ถ้าต้องการนับ ให้ port รวม iterations ใน PR 5)
- **error ที่มี message กลับมา (PR 2):** `CompleteError` มี `usage?` และ `model?` ซึ่ง `readMessage` ใส่ทุกครั้งที่ API ตอบเป็น message (`refusal`, `max_tokens`, `model_context_window_exceeded`, stop reason อื่น, ไม่มี text, JSON parse ไม่ได้) เพราะ token เหล่านั้นถูกคิดเงิน ledger จึงคิดราคาและบันทึกเหมือนคำตอบปกติ error ที่ SDK throw (HTTP, เครือข่าย, timeout) ไม่มี message จึงไม่มี `usage` และบันทึกเป็น 0
- error ของ SDK แปลงเป็น code ของแอปด้วย class ของ SDK (หัวข้อ 3.6) ไม่ดูข้อความ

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
| ถึง `AI_MONTHLY_CAP_USD` (ถ้าตั้ง; PR 2: อยู่ใน `AI_ERROR_CODES` ของ port แต่ port ไม่คืนเอง `meteredComplete` คืนโดยไม่เรียก port) | `ai_cap_reached` | 429 | "งบ AI ของเดือนนี้ที่ตั้งไว้ในแอปหมดแล้ว" |
| ถูกจำกัดอัตรา (429 จาก API หรือ rate limit ของแอป) | `ai_busy` | 429 | "AI ไม่ว่างตอนนี้ ลองใหม่ในอีกสักครู่" |
| API ล่ม/หมดเวลา | `ai_unavailable` | 502 | "ติดต่อ AI ไม่ได้ ลองใหม่อีกครั้ง" |
| AI ปฏิเสธ/คำตอบขาด | `ai_refused` / `ai_truncated` | 502 | "ตรวจข้อนี้ไม่ได้ ลองใหม่" |

การแยก `ai_billing` (ตรวจใน PR 3 กับเอกสาร error ของ API และ class ใน SDK 1.19.0, `mapSdkError` ใน `client.ts`):
- **ระบุได้:** 402 `billing_error` (class `PaymentRequiredError` รวม `LinkedOrganization*` ที่เป็นลูกของมัน) และ 429 ที่มี `error.details.error_code` เป็น `enforced_spend_limit_reached` (วงเงินรายเดือนของ tier, class `EnforcedSpendLimitReachedError`) หรือ `contract_spend_limit_reached` (`ContractSpendLimitReachedError`) SDK เลือก class จาก status + `error_code` เอง (`ERROR_CODE_CLASSES`) contract test ป้อน HTTP response จำลองผ่าน `fetch` ของ SDK แล้วตรวจว่าได้ code ถูก
- **ยังไม่รู้ (ไม่เดา):** (1) เครดิตหมดจริงตอบเป็น 402 `billing_error` หรือไม่: เอกสารบอกเพียงว่า 402 คือ "billing or payment problem" ถ้า API ตอบเป็น 400 `invalid_request_error` จะตกไปที่ `ai_unavailable` เพราะห้ามแยกด้วยข้อความ (2) spend limit ที่เจ้าของตั้งเองใน Console มี `error_code` ของตัวเองหรือไม่: เอกสารและ SDK ไม่มี code สำหรับกรณีนี้ ถ้าเป็น 429 ไม่มี code จะเป็น `ai_busy` ต้องยืนยันเมื่อเกิดจริง (port ยังไม่ log อะไร: handler ใน PR 5 ควร log status, `type` และ `errorCode` ของ error แต่ไม่ log ข้อความ)
- `ramp_limit_exceeded` (429) เป็น `ai_busy` เพราะลองใหม่ได้ ทุกกรณีบทเรียนยังบันทึกตามปกติ ไม่มีอะไรเข้าคิว

ตาราง code ของ port (PR 3): 401/403 → `ai_not_configured`; 402, spend limit 429 → `ai_billing`; 429, 529 → `ai_busy`; timeout ฝั่ง client, 504, 408, signal ถูกยกเลิก → `ai_timeout`; เครือข่าย, 5xx อื่น, 400, 404 และอื่นๆ → `ai_unavailable`

### 3.7 บันทึกการใช้ (D6, D7)
- **สร้างแล้วใน PR 2:** ตาราง `ai_calls` (migration 0012): `id` (uuid สุ่ม), `user_id`, `feature` (`writing` | `conversation` | `eval`), `model` (ที่ตอบจริง; error ที่ไม่มี message = ที่ขอ), token เข้า/ออก/cache read/cache write, `cost_micro_usd` (bigint), `outcome` (`ok` หรือ code ของ port), `created_at` ไม่มีข้อความ CHECK ค่าใน enum และไม่ติดลบ INDEX(user_id, created_at) สำหรับยอดเดือน **ยังไม่มี** `exerciseId`, `conversationId` (PR 7 ต้องเพิ่มเพื่อนับรอบ), `latencyMs` และ id ของคำขอสำหรับกันจ่ายซ้ำ (PR 5 เพิ่มพร้อม `ai_results`)
- **ราคา (PR 2, `pricing.ts`):** micro-USD จำนวนเต็ม คำนวณด้วย BigInt ปัดขึ้น ตารางครบทุกโมเดลบังคับด้วย type (`satisfies Record<AiModel, …>`) โมเดลที่ไม่รู้จัก (fallback) = ราคาสูงสุดที่รู้จักทุกช่อง ไม่ throw ไม่เป็น 0 ราคา input/output จากตารางที่ให้มา; Haiku 5.5 เกิน 100K token ของ prompt (input + cache) ใช้ 0.50/2.50 ทั้งการเรียก; cache read 0.05× (Sonnet/Opus 5.5) และ 0.1× (Haiku 5.5); cache write คิด 2× เสมอ (ราคา TTL 1 ชั่วโมง เพราะ usage ไม่บอก TTL) แหล่งที่มาอยู่ในหัวไฟล์ ราคาเปลี่ยนต้องแก้ที่นี่
- **วงเงิน (PR 2, `budget.ts` + `ledger.ts`):** `monthSpendMicroUsd(db, userId, now)` = ผลรวมของเดือนปฏิทินในเขตเวลาของ profile (เขตเดียวกับที่ใช้หา "วันนี้" ของผู้เรียน, `src/lib/progress/dates.ts`; ไม่มี profile = Asia/Bangkok) `checkBudget(config, spend)` = `cap_reached` เมื่อยอด ≥ วงเงิน ไม่ตั้งวงเงิน = `ok` เสมอและไม่อ่าน DB `meteredComplete(db, port, {userId, feature, config, request, now})` เทียบวงเงิน → เรียก port → บันทึกทุกผลลัพธ์ (รวม `ai_cap_reached` และ port ที่ throw = `ai_unavailable`) แล้วคืนผลของ port ตามเดิม error ที่มี `usage` คิดราคาจาก usage นั้น ไม่มี = 0
- **การเรียกพร้อมกัน (PR 2 ตัดสินแทนข้อเสนอ "จองค่าใช้จ่ายภายใต้ lock" เดิม):** ไม่ถือ lock ระหว่างเรียก API (นานถึง 20 วินาที) การรับประกันคือ การเรียกถูกปฏิเสธเมื่อยอดที่บันทึกแล้วถึงวงเงิน ณ ตอนตรวจ การเรียกที่ยังไม่จบไม่ถูกนับ จึงเกินวงเงินได้ไม่เกินค่าของการเรียกที่เริ่มพร้อมกัน (แต่ละครั้งจำกัดด้วย `maxTokens`) rate limit 1 คำขอพร้อมกันของ PR 5 ทำให้เหลือหนึ่งครั้ง เทสต์: `src/lib/ai/ledger.int.test.ts`
- **เขียน ledger ไม่สำเร็จ (PR 2):** ผู้เรียนยังได้คำตอบ (เงินจ่ายไปแล้ว ซ่อนคำตอบมีแต่ทำให้จ่ายซ้ำ) และ `console.error` หนึ่งบรรทัด `ai ledger write failed` พร้อม feature, model, outcome, cost และ code ของ error ไม่มีข้อความของคำขอหรือคำตอบ ยอดเดือนจะขาดการเรียกนั้น
- `ai_results` (`callId`, `result` jsonb) เก็บผลตรวจและบทสนทนา (D7) และใช้ตอบคำขอซ้ำโดยไม่เรียก API อีก
- **ถ้าตั้ง `AI_MONTHLY_CAP_USD`:** ก่อนเรียก เทียบยอดเดือนนี้กับวงเงิน (ดูข้อ "การเรียกพร้อมกัน" ด้านบน) **ถ้าไม่ตั้ง:** ไม่เทียบ แต่ยังบันทึกทุกครั้งเพื่อแสดงยอดในหน้าตั้งค่า (PR 9)
- rate limit: 1 คำขอพร้อมกัน และ 20 ครั้งต่อชั่วโมง

### 3.8 ความเป็นส่วนตัวและ log
- ส่งให้ Claude เฉพาะข้อความของผู้เรียน + โจทย์ ระดับ คำเป้าหมาย ไม่มีชื่อ user id IP หรือประวัติ
- log มีแค่ feature, model, status, token, latency handler จับ error ของ SDK เอง `runJsonRoute` จึงไม่ print body ของคำขอ
- service worker ไม่ต้องแก้: `/api/*` เป็น `"none"` อยู่แล้ว และ POST ไม่ถูก cache การเรียก AI ไม่ผ่าน `http-sink`

## 4. การตรวจสอบ

### 4.1 โดยไม่เสียเงิน (ทุก PR, อยู่ใน `make check`)
- **เทสต์ไม่เรียก API จริงเด็ดขาด (PR 3):** `vitest.network-guard.ts` เป็น setup file ของทั้ง project `unit` และ `integration`: fetch ไปโดเมน `anthropic.com` ทุกโดเมนย่อย throw และลบ `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` ออกจาก env ของเทสต์ (`docker compose run app` โหลด `.env` ซึ่งอาจมีคีย์จริง) `src/lib/ai/network-guard.test.ts` พิสูจน์ผ่าน adapter จริงและ fetch ของ SDK; CI ไม่มีคีย์
- unit: การอ่าน config (PR 1: `src/lib/ai/config.test.ts`), prompt builder, ตรวจ schema, ราคา, คณิตของวงเงิน
- contract test ของคำขอที่สร้างต่อโมเดล (PR 3, `src/lib/ai/client.test.ts`): model id, มี effort, ไม่มี `temperature`/`top_p`/`top_k`/`thinking`, ไม่จบด้วย assistant, ช่อง fallback เฉพาะ Sonnet/Opus, `max_tokens`, system, format ใน `output_config`; การแปลง error ทุก class และทุก stop reason; ข้อความผู้เรียนอยู่ในฟิลด์ JSON เท่านั้น (PR 5) `src/lib/ai/sdk-boundary.test.ts` บังคับว่ามีแค่ `client.ts` ที่โหลด SDK ตอนรัน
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
| 2 | บันทึกการใช้, ราคา, วงเงินที่เลือกได้ **ทำแล้ว (branch `feat/ai-ledger`)** | `src/db/schema.ts` + migration 0012, `pricing.ts`, `budget.ts`, `ledger.ts` | unit (`pricing`, `budget`, `ledger`), integration (`ledger.int`) | ไม่มี |
| 3 | Claude port, adapter จริง, fake, การแปลง error (รวม `ai_billing`) **ทำแล้ว (branch `feat/ai-client`)** | `port.ts`, `client.ts`, `fake-client.ts`, `vitest.network-guard.ts`, `package.json` (SDK 1.19.0) | contract, network guard, sdk boundary | ไม่มี |
| 4 | eval harness และชุดข้อมูล | `scripts/ai-eval.ts`, `evals/`, `Makefile` | scorer unit กับ fake | ประมาณค่าใช้จ่าย แล้วถูกถามว่าอนุมัติไหม |
| 5 | API ตรวจงานเขียน | `src/lib/writing-feedback/*`, handler, route | integration | ไม่มี |
| 6 | หน้าจอตรวจงานเขียน | `FreeWrite.tsx`, `UseInSentence.tsx`, `ui/AiFeedback.tsx` | component, e2e | ภาพหน้าจอ 360px |
| 7 | API บทสนทนา | `src/lib/conversation/*`, handler, route | integration | ไม่มี |
| 8 | หน้าจอบทสนทนา | `Roleplay.tsx`, `AiChat.tsx` | component, e2e | ภาพหน้าจอ |
| 9 | ยอดใช้เดือนนี้, เอกสารเปิดใช้, ติ๊ก `PLAN.md`, `FEATURE_MAP.md` | หน้าตั้งค่า, docs | integration | ยอดใช้เดือนนี้ |

## 6. ความเสี่ยงและคำถามที่ยังเปิด
- **Haiku อาจแก้เกินหรือเขียนไทยไม่ดี** eval ตัดสิน ถ้ามีแค่ Sonnet ผ่าน ค่าตรวจต่อครั้งสูงขึ้นราว 20 เท่า (ยังหลักเซนต์ต่อเดือน)
- **ไม่มีวงเงินของแอปโดยค่าเริ่มต้น (D6):** ถ้าบัญชีของเจ้าของไม่ได้ตั้งวงเงิน การใช้ผิดปกติ (บั๊กวนเรียก, อุปกรณ์ที่ไม่ควรเข้าถึง) จำกัดได้แค่ด้วย rate limit ของแอป แนะนำให้เจ้าของตั้ง spend limit ในบัญชี
- **รูปแบบ error เรื่องเครดิตหมด/ถึงวงเงิน** ตรวจกับเอกสารและ SDK แล้วใน PR 3 (หัวข้อ 3.6) เหลือสองเรื่องที่ยังไม่รู้: เครดิตหมดเป็น 402 จริงไหม และ spend limit ที่เจ้าของตั้งเองมี code ไหม ยังไม่ได้ตรวจกับ API จริง (ไม่ทำให้บัญชีหมดเครดิตจริง)
- **structured output อาจไม่รองรับข้อจำกัดความยาว** จึงมี zod ตรวจซ้ำ (PR 3: `output_config.format` มีใน type ของ beta endpoint ด้วย แต่การทำงานคู่กับ fallback ยังไม่ได้ลองกับ API จริง: fallback model ต้องรับคำขอเดิมได้ทั้งหมด)
- **Haiku ปฏิเสธแล้วไม่มี fallback ฝั่ง server** ผู้เรียนเห็น "ตรวจข้อนี้ไม่ได้ ลองใหม่"
- **iOS PWA อาจพักคำขอเมื่ออยู่เบื้องหลัง** `id` ทำให้ลองใหม่ได้ปลอดภัยและไม่เสียเงินซ้ำเมื่อเก็บผลไว้ (D7)
- **ใครเขียนและติดป้ายชุดข้อมูล eval** (ต้องเขียนเองตามกฎของ repo) ยังไม่ได้ถาม
- **ราคาใน `pricing.ts`** ต้องปรับเมื่อราคาเปลี่ยน ยอดที่แสดงเป็นค่าประมาณจาก `usage` คูณราคา ไม่ใช่ใบแจ้งหนี้จริง
- **e2e กับ fake client** (หัวข้อ 1 ข้อ 9) ตัดสินใน PR 6
