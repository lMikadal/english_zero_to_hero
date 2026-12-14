# แผน: เข้าสู่ระบบด้วยชื่อและรหัสผ่าน และผู้เรียนคนที่สอง

สถานะ: แผนของ architect (2026-12-14) ยังไม่มีโค้ด เจ้าของเปิดงาน login ใหม่วันที่ 2026-12-14 (เดิมตัดสินไม่ทำเมื่อ 2026-12-08, `docs/PLAN.md` Milestone 2) อ่านคู่กับ `docs/ARCHITECTURE.md` (3.0.1 ตัวกรอง IP, 3.2 PWA และ service worker, 5.1 กติกาของคิว offline), `docs/DEPLOYMENT.md` (4.3.1 `ALLOWED_IPS`), `docs/plans/ai-plan.md` (วงเงิน AI) และ `docs/TESTING.md`

## สรุปสำหรับเจ้าของ (ภาษาง่าย)

**อะไรจะเปลี่ยน**
- แอปจะถามชื่อและรหัสผ่านก่อนใช้ ครั้งแรกบนแต่ละเครื่อง หลังจากนั้นเครื่องนั้นจำไว้นาน (แนะนำ: 1 ปีนับจากวันที่ใช้ล่าสุด) ไม่ต้องพิมพ์ทุกวัน
- iPhone: แอปที่ติดตั้งลงหน้าจอโฮม กับ Safari ถือเป็นคนละเครื่อง ต้องเข้าสู่ระบบในแต่ละที่หนึ่งครั้ง
- แฟนของคุณมีบัญชีของตัวเอง เริ่มวันที่ 1 ของตัวเอง ข้อมูลไม่ปนกับของคุณ ใช้ AI ได้ วงเงิน AI ต่อเดือนใช้ร่วมกันทั้งบ้าน หน้าตั้งค่าของคุณเห็นยอดรวมและยอดของแต่ละคน แฟนเห็นเฉพาะของตัวเอง

**คุณต้องทำอะไร (บนเครื่องที่รันแอป)**
1. หลังอัปเดตตามปกติ (`make prod-update`) พิมพ์ `make prod-user-owner` แล้วตั้งชื่อและรหัสผ่านของคุณเอง (พิมพ์รหัสในหน้าต่าง terminal ตัวอักษรจะไม่แสดงบนจอ) บัญชีนี้คือบัญชีเดิม ข้อมูลทั้งหมดของคุณอยู่ครบ ไม่มีการย้ายข้อมูล
2. เมื่อระบบพร้อม (PR สุดท้ายในตารางข้อ L) พิมพ์ `make prod-user-add` เพื่อสร้างบัญชีของแฟน แล้วตั้งรหัสให้เขา (บอกเขาเอง)
3. ให้มือถือของแฟนเข้า Tailscale ของคุณได้ และเพิ่มเลขเครื่องของเขาในบรรทัด `ALLOWED_IPS=` ของ `.env.prod` (ข้อ J มีขั้นตอนทีละขั้น ผู้ช่วยไม่แตะไฟล์นี้)
4. ลืมรหัส: `make prod-user-password` ตั้งใหม่ได้ทันที (ไม่มีอีเมล ไม่มีหน้า "ลืมรหัส")

**อะไรเหมือนเดิม**
- ข้อมูลเรียนทั้งหมดของคุณ (บทเรียน, คำศัพท์, สตรีค, แต้ม, จิ๊กซอว์, การใช้ AI) อยู่ครบ
- ยังใช้ได้เฉพาะผ่าน Tailscale และตัวกรองเครื่อง (`ALLOWED_IPS`) ยังทำงานเหมือนเดิม login เป็นชั้นที่สอง
- ใช้ออฟไลน์ได้เหมือนเดิม คำตอบที่ทำตอนออฟไลน์ไม่หาย และจะไม่ถูกบันทึกเป็นของอีกคน
- ไม่มีหน้าสมัครสมาชิก ไม่มีอีเมล บัญชีสร้างได้จากคำสั่งบนเครื่องคุณเท่านั้น

## 0. การตัดสินใจ

| # | เรื่อง | การตัดสินใจ | สถานะ |
|---|---|---|---|
| L1 | วิธีเข้าสู่ระบบ | ชื่อ + รหัสผ่าน ไม่มีหน้าสมัคร ไม่มีอีเมล เครื่องจำการเข้าสู่ระบบไว้นาน | เจ้าของตัดสินแล้ว 2026-12-14 |
| L2 | ใครสร้างบัญชี | เจ้าของสร้างด้วยคำสั่งบนเครื่อง และพิมพ์รหัสใน terminal เอง รหัสไม่เคยเป็น argument, env หรือไฟล์ที่ผู้ช่วยอ่าน | เจ้าของตัดสินแล้ว 2026-12-14 |
| L3 | ข้อมูลเดิม | ผู้ใช้ `local` เป็นบัญชีของเจ้าของ ไม่มีข้อมูลหาย | เจ้าของตัดสินแล้ว 2026-12-14 |
| L4 | AI ของผู้เรียนคนที่สอง | ใช้ได้ วงเงิน `AI_MONTHLY_CAP_USD` ใช้ร่วมกันทั้งบ้าน ขีดจำกัดรายชั่วโมงแยกต่อคน หน้าตั้งค่าของเจ้าของเห็นยอดรวม + ต่อคน ผู้เรียนเห็นของตัวเอง | เจ้าของตัดสินแล้ว 2026-12-14 |
| L5 | library | เขียนเอง (`node:crypto` scrypt, ตาราง `sessions`, cookie httpOnly) ไม่ใช้ Better Auth (ข้อ A) | ข้อเสนอของ architect |
| L6 | id ของเจ้าของ | คงเป็น `local` เพิ่มชื่อ/รหัส/บทบาทให้แถวเดิม ไม่ย้ายข้อมูลแม้แต่แถวเดียว (ข้อ B) | ข้อเสนอของ architect |
| L7 | จุดบังคับ | `src/proxy.ts` ที่เดียว (ต่อจากตัวกรอง IP) ตรวจ session จากฐานข้อมูลและส่ง id ผู้เรียนต่อเป็น header ที่ client ปลอมไม่ได้ (ข้อ E) | ข้อเสนอของ architect |
| L8 | คิวออฟไลน์ | ทุกรายการผูกกับผู้เรียนที่สร้าง server ปฏิเสธรายการที่ไม่ใช่ของ session ด้วยรหัสที่คิว "พักไว้" ไม่ทิ้ง (ข้อ F) | ข้อเสนอของ architect |
| M1–M4 | คำถามที่ยังเปิด | ข้อ M | รอเจ้าของ |

## 1. ข้อเท็จจริงใน repo ที่บังคับการออกแบบ

1. **ทุกที่ถามผู้ใช้จากฟังก์ชันเดียว:** `getCurrentUserId()` (`src/lib/server/current-user.ts:29-31`) คืน `"local"` และสร้างแถว `user` + `profiles` เองตอนเรียกครั้งแรก (`ensureLocalUser`, บรรทัด 15-27) ผู้เรียก 16 ไฟล์ + wrapper ของ API: หน้า `(main)/page.tsx:75`, `(main)/practice/page.tsx:38`, `(main)/progress/page.tsx:216`, `(main)/settings/page.tsx:27`, `(learn)/access.ts:14,38` (ใช้โดย `/day/[day]`, `/today`, layout ของ `(learn)`), `(learn)/bonus/page.tsx:19`, `(learn)/checkpoint/[n]/page.tsx:61`, `(learn)/practice/set/page.tsx:31`, `(learn)/progress/summary/page.tsx:30`, `(learn)/review/page.tsx:16`, `(learn)/rewards/page.tsx:35`, `(learn)/weak-points/page.tsx:16`, `(learn)/weak-points/session-page.tsx:36`, `(learn)/words/page.tsx:20`, `(learn)/words/[id]/page.tsx:19`; API ทุกตัวผ่าน `runJsonRoute` (`src/lib/server/route.ts:21,64`); เทสต์ใช้ `ensureLocalUser` ผ่าน `seedLocal` (`src/lib/server/test-helpers.ts:10,31`) ทุกตารางมี `user_id` FK `ON DELETE CASCADE` อยู่แล้ว (`src/db/schema.ts:27-30`)
2. **หน้าจับ error ทุกตัวแล้วแสดงหน้าฐานข้อมูลล่ม:** เช่น `(main)/settings/page.tsx:25-30`, `today/page.tsx` (`try { getGate() } catch → DbErrorScreen`) `redirect()` ของ Next ทำงานด้วยการ throw จึง**ถูก catch เหล่านี้กลืน** ถ้าให้ `getCurrentUserId()` เรียก `redirect("/login")` ผู้ใช้ที่ออกจากระบบจะเห็น "เชื่อมต่อฐานข้อมูลไม่ได้" แทนหน้า login ดังนั้นการตัดสินว่า "ยังไม่ได้เข้าสู่ระบบ" ต้องเกิด**ก่อน**หน้า: ใน `proxy.ts`
3. **จุดบังคับเดียวมีอยู่แล้ว:** `src/proxy.ts:8-16` ไม่มี `matcher` จึงรันกับทุกคำขอ (หน้า, API, `/_next/*`, ไอคอน, 404) `src/proxy.test.ts:15-22` ล้มถ้ามีใครเพิ่ม matcher หรือ `middleware.ts` และ proxy ของ Next 16 รันบน Node.js runtime (`docs/ARCHITECTURE.md:140`) จึงเรียก Postgres ได้
4. **ตัวกรอง IP ยอม "เครื่อง host เอง" เสมอ** (`src/lib/access/guard.ts:36`, `client-ip.ts:22`) และหน้า 403 แสดง IP ที่เห็น (`guard.ts:44-46`) ใช้หาเลขเครื่องของผู้เรียนคนที่สองได้ (ข้อ J)
5. **API ทั้ง 13 ตัวผ่าน `runJsonRoute`** (ไฟล์ `src/app/api/**/route.ts` ทุกตัวยกเว้น `health`) ซึ่งบังคับ `Content-Type: application/json` (`route.ts:52-53`, กัน POST ข้ามเว็บแบบ simple request) และ `GET /api/health` ไม่แตะฐานข้อมูล (`src/app/api/health/route.ts`) ใช้โดย Docker healthcheck (`Dockerfile:62-63`), `smoke.sh:10-15`, `access-check.sh:43-44`
6. **คิวออฟไลน์พัก (ไม่ทิ้ง) เมื่อได้ 401/403 อยู่แล้ว:** `src/lib/offline/http-sink.ts:32` (กติกา), `:557` (คำขอจบ), `:610` (batch attempt/review) แต่ 4xx อื่นของ attempt ถูกทิ้งทั้ง batch (`:623-624`) และ 409 ของคำขอจบ = `rejected` (`:569`) รายการในคิวไม่มีข้อมูลว่าเป็นของใคร (`QueueRecord = { id, at, seq, entry }`, `src/lib/offline/queue-store.ts:27`) และ "ทิ้งรายการที่ค้าง" ล้างทั้งที่เก็บ (`queue-store.ts:35`, `PendingQueueCard.tsx:56`)
7. **cache ของ service worker เก็บหน้าโดยใช้ URL อย่างเดียวเป็น key** (`src/lib/sw/worker.ts:39-41` ชื่อ cache `ezh-<version>-pages|rsc|offline`, `:133-151`) ตอนออฟไลน์จะส่งสำเนาของ URL นั้นให้ใครก็ได้ที่ถือเครื่อง เก็บเฉพาะ 200 ที่ไม่ใช่ redirect (`worker.ts:44`) หน้าเว็บล้าง cache `ezh-*` เองได้ (มีโค้ดแบบนี้แล้วใน `ServiceWorkerRegister.tsx:23`)
8. **วงเงิน AI คิดต่อผู้เรียนวันนี้:** `monthSpendMicroUsd(db, userId, now)` กรอง `ai_calls.user_id` (`src/lib/ai/budget.ts:35-43`) และใช้เขตเวลาใน profile ของคนนั้น; `meteredComplete` เรียกด้วย userId ของผู้เรียก (`ledger.ts:142`) ขีดจำกัดรายชั่วโมงก็ต่อผู้เรียน (`rate-limit.ts:54-60`) eval บันทึกในชื่อ `LOCAL_USER_ID` (`scripts/ai-eval.ts:38-55`)
9. **ตาราง `user` มีรูปตาม Better Auth แต่ไม่มี Better Auth:** `email` NOT NULL + unique (`src/db/auth-schema.ts:11,17`), แถว `local` ใช้ `local@local.invalid` (`current-user.ts:19`) ไม่มี session/account (`auth-schema.ts:1-2`) และ `node_modules` ไม่มี `better-auth`
10. **image ของ production ไม่มี pnpm/tsx:** มีแค่ standalone server + `migrate.mjs` ที่ bundle ด้วย esbuild (`Dockerfile:43-57`) คำสั่งจัดการบัญชีใน prod จึงต้อง bundle แบบเดียวกัน
11. **ตัวช่วยของ Makefile ใน dev ใช้ `exec -T` เมื่อแอปเปิดอยู่** (`Makefile:17`) `-T` ปิด TTY ทำให้ซ่อนรหัสขณะพิมพ์ไม่ได้ และ `scripts/prod/tty.test.ts:1-9` บันทึกบั๊กจริงที่เกิดจาก stdin/TTY ของ `docker compose` มาแล้ว
12. **e2e รันบน production build ที่ `http://127.0.0.1:3196`** ผู้เรียนคนเดียวร่วมกันทุก spec (`playwright.config.ts:17`) และ `e2e/helpers/due.ts:35` อัปเดต `srs_cards` ของทุกผู้ใช้

## A. เลือก library

| | Better Auth + username plugin (แผนเดิม) | เขียนเอง (`node:crypto` scrypt + ตาราง `sessions` + cookie httpOnly) |
|---|---|---|
| dependency ใหม่ | `better-auth` 1.7.30: 2.1 MB unpacked, 17 dependency ตรง (`@better-auth/core` 1.4 MB, `kysely` 1.75 MB, `@noble/hashes` 0.9 MB, `@noble/ciphers` 0.7 MB, `better-call` 0.5 MB, `jose`, `@better-auth/telemetry`, adapter ของ mongo/prisma/kysely/memory ...) รวมราว 8–9 MB (npm registry, 2026-12-14) ต้องติดตามความปลอดภัยของแพ็กเกจเหล่านี้ตลอดไป | ไม่มี (`crypto.scrypt`, `randomBytes`, `timingSafeEqual`, `createHash` อยู่ใน Node 26) โค้ดราว 300–400 บรรทัดพร้อมเทสต์ |
| เข้ากับ `proxy.ts` | วิธีที่ Better Auth แนะนำสำหรับ middleware คือดูว่ามี cookie หรือไม่ (ไม่ตรวจจริง) แล้วไปตรวจที่หน้า ซึ่งชนกับข้อ 1.2 (หน้ากลืน redirect) หรือตรวจจริงด้วย `auth.api.getSession` ซึ่งก็เป็นการเรียก DB เหมือนกัน | ตรวจจริงใน proxy: hash token → `SELECT` ตามคีย์หลักหนึ่งครั้ง เฉพาะหน้าและ API (ไฟล์ static ข้ามด้วยรายการ path) แล้วส่ง id ต่อ |
| route | handler แบบ catch-all `/api/auth/[...all]` ของ library ไม่ผ่าน `runJsonRoute` มี endpoint ที่เราไม่ใช้ (sign-up, เปลี่ยนอีเมล, ฯลฯ) ต้องปิดทีละอันและพิสูจน์ว่าปิด | 2 route (`/api/auth/login`, `/api/auth/logout`) ผ่าน wrapper เดิม |
| schema | ต้องการ `user.email` (ใช้อีเมลปลอม), ตาราง `account` เก็บรหัส, `verification`, คอลัมน์ `username`/`displayUsername`; schema มาจาก CLI ของ library ซึ่งต้องแปลงเป็น migration ของ Drizzle ด้วยมือทุกครั้งที่ library เปลี่ยน | ตารางของเราเอง 2 ตาราง ผ่าน `make db-generate` ตามกฎของ repo |
| ออฟไลน์ | ไม่ช่วยอะไร: การผูกคิวกับผู้เรียนและการล้าง cache ต้องเขียนเองทั้งสองทาง | เหมือนกัน |
| เทสต์ | ต้อง mock/สร้าง instance ของ library ใน integration test; พฤติกรรมเปลี่ยนตามเวอร์ชัน | ฟังก์ชันล้วน (hash, ตรวจชื่อ, throttle) + integration กับ Postgres จริงแบบเดียวกับ handler อื่น |
| อะไรพังได้ | อัปเกรดที่เปลี่ยนชื่อ cookie/รูป session = ทุกเครื่องหลุด; endpoint ที่ลืมปิด; rate limit ในหน่วยความจำของ library ไม่รู้จักครัวเรือน | เขียน crypto ผิด (ลดด้วยการใช้แค่ primitive มาตรฐาน: scrypt, random 32 byte, SHA-256 ของ token, `timingSafeEqual` และมีเทสต์ของแต่ละข้อ) |

**ข้อเสนอ: เขียนเอง** เหตุผลที่ตัดสิน: ส่วนที่ยากของงานนี้ (ผูกคิวออฟไลน์กับผู้เรียน, ล้าง cache ของ worker, บังคับที่ proxy ก่อนหน้าจะกลืน redirect) Better Auth ไม่ได้ทำให้ ส่วนที่มันทำให้ (hash รหัส, ตาราง session, cookie) เป็นโค้ดสั้นจาก primitive ของ Node ขณะที่มันนำมาด้วยแพ็กเกจราว 20 ตัว, endpoint สมัครสมาชิกที่ต้องปิด และ schema ที่ขึ้นกับอีเมล repo นี้เลือกทางเดียวกันกับ service worker ด้วยเหตุผลเดียวกัน (`docs/ARCHITECTURE.md:169`) ถ้าวันหนึ่งต้องมี OAuth หรือผู้ใช้จำนวนมาก ค่อยพิจารณาใหม่ (นอกขอบเขต ข้อ N)

รายละเอียด crypto (เขียนเป็นค่าคงที่ใน `src/lib/auth/password.ts` เทสต์ทุกค่า):
- รหัส: `scrypt` N=2^15, r=8, p=1, salt 16 byte สุ่ม, ผล 32 byte, `maxmem` 64 MiB (ค่าเริ่มต้น 32 MiB ของ Node ไม่พอสำหรับ N=2^15 r=8) เก็บเป็นข้อความ `scrypt$15$8$1$<salt b64>$<hash b64>` เพื่อเพิ่มค่าได้ภายหลังโดยไม่ต้อง migrate; เทียบด้วย `timingSafeEqual`; ก่อน hash ทำ NFC (ข้อ C)
- token ของ session: `randomBytes(32)` base64url อยู่ใน cookie เท่านั้น ฐานข้อมูลเก็บ `sha256(token)` (backup หลุด = ใช้ token ไม่ได้)

## B. Data model และ migration

```
user (มีอยู่)     + login_name text NULL       -- ชื่อที่แสดง ตามที่เจ้าของพิมพ์ (NFC, ตัดช่องว่างหัวท้าย)
                  + login_key  text NULL UNIQUE -- ชื่อสำหรับเทียบ (ข้างล่าง); NULL = ยังเข้าสู่ระบบไม่ได้
                  + role text NOT NULL DEFAULT 'learner' CHECK (role IN ('owner','learner'))
                  + UNIQUE INDEX ... ON (role) WHERE role = 'owner'   -- เจ้าของมีได้คนเดียว
                  email: DROP NOT NULL (ไม่ใช้อีเมลแล้ว; แถวเดิมคงค่าเดิม, unique index เดิมคงไว้)
user_password     user_id text PK FK→user ON DELETE CASCADE, hash text NOT NULL, changed_at timestamptz NOT NULL
sessions          id text PK (= sha256 ของ token, hex), user_id FK→user ON DELETE CASCADE,
                  created_at, last_seen_at, expires_at timestamptz NOT NULL, device text NULL (ป้ายสั้นจาก User-Agent: "iPhone · Safari")
                  INDEX(user_id), INDEX(expires_at)
```

- **ทำไมแยกรหัสออกจาก `user`:** แถว `user` ถูกอ่านหลายที่ (ชื่อบนหน้าจอ) ตารางรหัสถูกอ่านที่ login และคำสั่งเท่านั้น ตัวตรวจแบบเดียวกับ `checkpoint-imports.test.ts` (ESLint `no-restricted-imports`) จำกัดว่าเฉพาะ `src/lib/auth/**` และ `scripts/users.ts` import `userPassword` ได้
- **ชื่อ:** `login_name` = NFC + trim + ช่องว่างหลายตัวเหลือตัวเดียว ยาว 1–40 ตัวอักษร (code point) ห้ามอักขระควบคุม; `login_key` = `NFKC(login_name).toLowerCase()` NFKC เพราะแป้นไทยบางแบบพิมพ์สระอำเป็น "ํ"+"า" (U+0E4D U+0E32) แทน "ำ" (U+0E33) ซึ่ง NFC ไม่รวมให้ แต่ NFKC รวม; `toLowerCase` ไม่มีผลกับอักษรไทย ทำให้ "Ploy", "ploy", " ploy " เป็นชื่อเดียวกัน ฟังก์ชันเดียว (`src/lib/auth/name.ts`) ใช้ทั้งคำสั่งและหน้า login เทสต์ด้วยชื่อไทยที่พิมพ์สระอำสองแบบ ชื่อที่มีวรรณยุกต์ซ้อน และชื่ออังกฤษตัวใหญ่/เล็ก **ยังไม่ได้ตรวจ:** แป้นไทยของ iOS ส่ง code point ลำดับไหนจริง (ข้อ K)
- **บทบาท:** `owner` = เห็นยอด AI รวมของบ้าน (ข้อ G) และลบไม่ได้; `learner` = ทุกอย่างของตัวเองเท่านั้น ไม่มีสิทธิ์อื่นที่ต่างกัน (ไม่มีหน้า admin)

**migration (หนึ่งไฟล์, ไม่ทำลายข้อมูล, ไม่ย้ายแถวใดเลย):** `ALTER TABLE "user" ADD COLUMN ...` ทั้งหมดเป็น nullable หรือมีค่าเริ่มต้น, `ALTER COLUMN email DROP NOT NULL`, `CREATE TABLE user_password`, `CREATE TABLE sessions`, แล้ว `UPDATE "user" SET role = 'owner' WHERE id = 'local'`
- **ฐานข้อมูลใหม่ (CI, e2e, เทสต์):** ไม่มีแถว `local` UPDATE ไม่โดนอะไร ไม่มีเจ้าของจนกว่าจะรัน `user-owner` (ซึ่งสร้างแถว `local` + profile ด้วย `ensureLocalUser` เดิม)
- **dev DB และฐานข้อมูลจริง:** แถว `local` ได้ `role = 'owner'` ทุกตารางที่อ้าง `user_id = 'local'` ไม่ถูกแตะ id ไม่เปลี่ยน FK ไม่เปลี่ยน; `make prod-update` backup ก่อน migrate อยู่แล้ว (`Makefile:191-196`, `pre-update.sh`); เทสต์ใน `migrate.int.test.ts` แบบเดียวกับ `jigsaw-migration.int.test.ts`: สร้างฐานข้อมูลถึง migration ก่อนหน้า ใส่ข้อมูลของ `local` ในทุกตาราง migrate แล้วเทียบจำนวนแถวและ checksum ทุกตารางว่าเท่าเดิม; `migration-safety.test.ts` ต้องยอมรับ `DROP NOT NULL` (ถ้าตัวตรวจไม่ยอม ให้เพิ่มเป็นข้อยกเว้นที่มีเหตุผลในไฟล์นั้น)

**ช่วงระหว่าง deploy กับการสร้างบัญชีแรก (ห้ามล็อกเจ้าของ ห้ามให้ผู้เรียนคนที่สองเข้าข้อมูลเจ้าของ):**
1. ลำดับ PR (ข้อ L): คำสั่ง `user-owner` ถูก deploy **ก่อน** PR ที่เริ่มบังคับ login หลายวัน เจ้าของตั้งรหัสได้ตั้งแต่ตอนที่แอปยังเปิดเหมือนเดิม
2. ถ้า PR บังคับ login ถึงเครื่องก่อนที่เจ้าของจะตั้งรหัส: proxy ปิดทุกอย่าง (fail closed) และ `/login` แสดงหน้า "ยังไม่มีบัญชี" พร้อมคำสั่งที่ต้องพิมพ์ (ข้อ I) ทางเข้ามีเสมอ: คำสั่งบนเครื่อง ไม่มีข้อมูลผู้เรียนรั่ว ไม่มีโหมด "ยังไม่มีรหัสก็เปิดไปก่อน" เพราะถ้า `ALLOWED_IPS` ว่าง ทุกเครื่องใน tailnet จะเห็นข้อมูลของเจ้าของ (`docs/DEPLOYMENT.md:21`)
3. **ผู้เรียนคนที่สองเข้าข้อมูลเจ้าของไม่ได้โดยโครงสร้าง:** บัญชีใหม่ได้ id ใหม่ (`randomUUID`) เสมอ; ข้อมูลเดิมผูกกับ `local` ซึ่งเป็นของเจ้าของเท่านั้น; `user-add` ปฏิเสธเมื่อยังไม่มีเจ้าของที่มีรหัส (กันการพิมพ์ `user-add` ให้แฟนก่อนแล้วกลายเป็นเจ้าของข้อมูลเดิม); และคำสั่ง `user-add`/`user-remove` มาใน PR สุดท้าย หลังจากคิวออฟไลน์และ cache แยกผู้เรียนแล้ว (ข้อ L)

## C. คำสั่งจัดการบัญชี

`scripts/users.ts` (โค้ดจริงใช้ `src/lib/auth/*`) bundle ด้วย esbuild เป็น `users.mjs` ใน image ของ production แบบเดียวกับ `migrate.mjs` (`Dockerfile:43-57`) dev รันด้วย `tsx`

| คำสั่ง | ทำอะไร |
|---|---|
| `make user-owner` / `make prod-user-owner` | ตั้งชื่อ + รหัสของเจ้าของ (แถว `local`; สร้างถ้ายังไม่มี) รันซ้ำ = เปลี่ยนชื่อ/รหัสของเจ้าของ ถามชื่อ (แสดงชื่อเดิมเป็นค่าเริ่มต้น) แล้วรหัสสองครั้ง |
| `make user-add` / `make prod-user-add` | สร้างผู้เรียน (`role = learner`) ถามชื่อและรหัสสองครั้ง สร้าง profile วันที่ 1 (ข้อ M2) ปฏิเสธถ้ายังไม่มีเจ้าของ หรือชื่อซ้ำ (เทียบ `login_key`) |
| `make user-password` / `make prod-user-password` | ถามชื่อ (หรือเลือกจากรายการ) แล้วรหัสใหม่สองครั้ง ออกจากระบบทุกเครื่องของคนนั้น ล้างตัวนับการพิมพ์ผิด |
| `make user-list` / `make prod-user-list` | ชื่อ, บทบาท, วันที่สร้าง, วันที่ใช้ล่าสุด, จำนวนเครื่องที่เข้าสู่ระบบอยู่ ไม่แสดง hash |
| `make user-remove` / `make prod-user-remove` | **ลบผู้เรียนและข้อมูลทั้งหมดของเขา ย้อนกลับไม่ได้** ถามชื่อ แสดงสิ่งที่จะหาย (จำนวนบทที่จบ, คำตอบ, การทบทวน) แล้วให้พิมพ์ชื่อนั้นซ้ำทั้งชื่อเพื่อยืนยัน; ปฏิเสธบทบาท `owner` เสมอ; `prod-user-remove` ทำ `prod-backup` ก่อนลบ (เหมือน `prod-restore` ที่ทำ safety backup) |
| `make user-signout` / `make prod-user-signout` | ออกจากระบบทุกเครื่องของคนหนึ่งคน (เช่น มือถือหาย) |

**TTY และการพิมพ์รหัสแบบซ่อน (ตรวจจากโค้ด):**
- prod: `$(PROD) run --rm migrate node users.mjs <คำสั่ง>` (service `migrate` มี `DATABASE_URL` อยู่แล้วและไม่เปิด port, `docker-compose.prod.yml:39-46`) **ไม่ใส่ `-T`**: `docker compose run` จัด TTY ให้เองเมื่อ stdin เป็น terminal; ไม่ใช้ `RUN` ของ dev (`Makefile:17`) เพราะเป็น `exec -T` เมื่อแอปเปิดอยู่ dev: `$(COMPOSE) run --rm --no-deps app pnpm tsx scripts/users.ts <คำสั่ง>` (ต้อง `postgres-up` ก่อน)
- โปรแกรมอ่านรหัสด้วย `readline` บน `process.stdin` ที่เป็น TTY โดยปิดการแสดงผล (raw mode ไม่ echo) ไม่แสดงดอกจัน
- **ไม่มี terminal** (CI, e2e): อ่านรหัสหนึ่งบรรทัดจาก stdin (pipe) พร้อมพิมพ์คำเตือนว่าโหมดนี้สำหรับเทสต์ ไม่มีทางรับรหัสจาก argument หรือ env เลย (เทสต์ตรวจว่าโปรแกรมไม่อ่าน `process.argv` เกินชื่อคำสั่ง และไม่อ่าน env ชื่อที่มีคำว่า PASS)
- **ไม่รั่ว:** รหัสไม่อยู่ใน argv (`ps` ไม่เห็น) ไม่อยู่ใน history ของ shell (พิมพ์ในโปรแกรม ไม่ใช่ในบรรทัดคำสั่ง) ไม่ถูกพิมพ์ลง log (โปรแกรมพิมพ์เฉพาะชื่อและผล) error ของ Postgres ที่อาจมีค่าพารามิเตอร์ถูกแปลงเป็นข้อความสั้นก่อนพิมพ์
- **ขยาย `scripts/prod/tty.test.ts`:** รันคำสั่งใต้ pseudo-terminal (`script -qec`) กับ `docker compose` ปลอม: ตรวจว่า make target ไม่ส่ง `-T`, ไม่ติดใน background process group, และ pipe ใช้ได้เมื่อไม่มี terminal; CI job `prod-image` รัน `make ci-user-owner` จริงด้วย pipe แล้ว login ด้วย curl (ข้อ K)

**กติการหัส (เหมาะกับครัวเรือน):** อย่างน้อย 8 ตัวอักษร (นับ code point หลัง NFC, ภาษาไทยได้) ไม่เกิน 200 ไม่มีกฎ "ต้องมีตัวเลข/ตัวใหญ่" ห้ามเหมือนชื่อ ห้ามอยู่ในรายการสั้นของรหัสที่พบบ่อยที่สุด (เช่น `12345678`, `password`, `qwertyui`) ต้องพิมพ์ตรงกันสองครั้ง ข้อความผิดเป็นไทยสั้นๆ

## D. Session

- **cookie:** ชื่อ `ezh_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` = อายุ session; `Secure` เมื่อคำขอมาผ่าน `tailscale serve` (HTTPS) คือเมื่อ `resolveClient` (`client-ip.ts`) ตัดสินว่าไม่ใช่ "เครื่อง host เอง" และไม่ใส่ `Secure` เมื่อเป็นคำขอตรงที่ไม่มี proxy header (dev `http://localhost:3000`, e2e `http://127.0.0.1:3196`, เบราว์เซอร์บนเครื่อง host `http://127.0.0.1:3100`) ใช้ตัวตัดสินเดิมจึงไม่มีค่า env ใหม่ ผลข้างเคียง: ทางสำรอง HTTP ธรรมดาผ่าน Tailscale (`DEPLOYMENT.md` 4.4) จะเข้าสู่ระบบไม่ได้ เพราะ cookie Secure ไม่ถูกส่งผ่าน http (ทางนั้นใช้กับ `ALLOWED_IPS` ไม่ได้อยู่แล้ว, `DEPLOYMENT.md:171`) เขียนกำกับไว้ใน DEPLOYMENT
- **อายุและต่ออายุ:** แนะนำ 365 วันนับจากการใช้ล่าสุด (ข้อ M1) proxy ต่ออายุเมื่อ `last_seen_at` เก่ากว่า 1 วัน: `UPDATE sessions SET last_seen_at, expires_at` + `Set-Cookie` ใหม่ (เขียนวันละครั้งต่อเครื่อง ไม่ใช่ทุกคำขอ) Chrome จำกัด `Max-Age` ที่ 400 วัน จึงไม่เกิน 365 แถวที่หมดอายุถูกลบตอน login (ครั้งละไม่เกิน 100 แถว) ไม่มี cron
- **iOS:** (1) แอปที่ติดตั้งลงหน้าจอโฮมมีที่เก็บ cookie แยกจาก Safari ต้องเข้าสู่ระบบในแต่ละที่ (2) ITP จำกัดอายุ cookie ที่ **script เขียน** (`document.cookie`) ไว้ 7 วัน ซึ่งเกิดกับ cookie ธีม/ความเร็วเสียงของแอปนี้อยู่แล้ว (`src/lib/theme/theme.ts:10-16`, `src/lib/audio/speed.ts:16`) ส่วน cookie ที่ server ตั้งด้วย `Set-Cookie` แบบ HttpOnly จาก origin เดียวกันไม่อยู่ในข้อจำกัดนั้น (เท่าที่ทราบจากเอกสารของ WebKit; ข้อยกเว้นที่ทราบคือ server ที่ IP ต่างจากเว็บหลัก ซึ่งไม่ใช่กรณีนี้) (3) Safari ที่ไม่ได้ติดตั้งลบที่เก็บของเว็บ (IndexedDB, cache) หลังไม่ใช้ ~7 วัน (`ARCHITECTURE.md:447`) **ทุกข้อของ iOS ต้องตรวจบน iPhone จริง** (ข้อ K): เข้าสู่ระบบแล้วไม่เปิด 8 วัน ยังเข้าอยู่ไหม, ติดตั้งลงหน้าจอโฮมหลังเข้าสู่ระบบใน Safari ต้องเข้าใหม่ไหม
- **ออกจากระบบ:** "ออกจากระบบเครื่องนี้" = ลบแถว session นี้ + cookie หมดอายุ + ล้าง cache หน้าของ worker (ข้อ F); "ออกจากระบบทุกเครื่อง" = ลบทุก session ของคนนี้ (ปุ่มยืนยันสองขั้นแบบเดียวกับ `PendingQueueCard`) เครื่องอื่นจะถูกส่งไป `/login` ในคำขอถัดไป
- **เปลี่ยนรหัส** (คำสั่งเท่านั้นในรุ่นแรก, ข้อ M3): ลบทุก session ของคนนั้นในธุรกรรมเดียวกับการเขียน hash ใหม่
- **CSRF (ที่มีอยู่แล้ว):** API รับเฉพาะ `application/json` (`route.ts:52-53`) ซึ่งฟอร์มข้ามเว็บส่งไม่ได้โดยไม่มี CORS preflight และไม่มี Server Action ใน repo **เพิ่ม:** `SameSite=Lax` (ไม่ส่ง cookie ไปกับ POST ข้ามเว็บ) และใน proxy คำขอที่ไม่ใช่ GET/HEAD ต้องมี `Sec-Fetch-Site: same-origin` หรือ (เมื่อเบราว์เซอร์ไม่ส่ง header นี้) `Origin` ที่ตรงกับ `Host` ไม่ตรง = 403 JSON **ต้องตรวจจริง:** `tailscale serve` ส่ง `Host` ของชื่อ `*.ts.net` ต่อมาหรือไม่ (ถ้าไม่ ให้ใช้ `Sec-Fetch-Site` อย่างเดียว ซึ่ง Safari รองรับตั้งแต่ 16.4) e2e ตรวจทาง localhost, ทาง Tailscale ตรวจบน iPhone
- **จำกัดการเดารหัส (ไม่ล็อกคนในบ้าน):** ในหน่วยความจำของ process (แอปมี process เดียว; รีสตาร์ท = ล้าง ยอมรับได้เพราะทุกคำขอต้องผ่าน Tailscale และตัวกรอง IP ก่อน) ต่อคู่ (ชื่อ, IP): ผิด 5 ครั้งใน 15 นาที → ต้องรอ 1 นาที แล้วเพิ่มเป็น 2, 4, ... สูงสุด 15 นาที; ต่อ IP: ผิดรวม 30 ครั้งต่อชั่วโมง → รอ; ไม่มีการล็อกบัญชีถาวร และการรอของชื่อหนึ่งบนเครื่องหนึ่งไม่กระทบคนอื่นหรือเครื่องอื่น เจ้าของล้างได้ทันทีด้วย `user-password` คำตอบเป็น 429 พร้อม `Retry-After` และหน้าแสดงเวลาที่ต้องรอ
- **เวลาและการเดาชื่อ:** ชื่อที่ไม่มีอยู่ก็ยังรัน scrypt กับ hash หลอกที่สร้างตอนเริ่ม (เวลาตอบเท่ากัน) ข้อความเดียวทุกกรณี "ชื่อหรือรหัสผ่านไม่ถูกต้อง" ตัวนับผิดนับชื่อที่ไม่มีอยู่ด้วย

## E. จุดบังคับ

ลำดับใน `src/proxy.ts` (ไฟล์เดียว ไม่มี matcher เหมือนเดิม):
1. ตัวกรอง IP เดิม (`checkAccess`) ไม่ผ่าน = 403 HTML เดิม (ไม่ต้องรู้ว่าใคร)
2. ลบ header `x-ezh-learner-id` / `x-ezh-learner-role` ที่ client ส่งมาเสมอ (แบบเดียวกับ `peer-stamp.ts` ที่เขียนทับ header ของ client)
3. **path สาธารณะ** (รายการเดียวใน `src/lib/auth/public-paths.ts`, ฟังก์ชันล้วน): `/login`, `/api/auth/login`, `/api/health`, `/sw.js`, `/~offline`, `/manifest.webmanifest`, `/icon`, `/apple-icon`, `/icons/*`, `/_next/static/*`, `/favicon.ico` ผ่านเลย **ไม่เรียกฐานข้อมูล** ไฟล์ static จึงไม่มีค่าใช้จ่ายเพิ่ม (`/sw.js` ต้องสาธารณะ: เบราว์เซอร์ตรวจเวอร์ชันใหม่โดยไม่สนใจ session; `/~offline` ไม่มีข้อมูลผู้เรียน `src/app/~offline/page.tsx:7-10`; `/api/health` ใช้โดย healthcheck/smoke)
4. ทุกอย่างอื่น: อ่าน cookie → `SELECT user_id, role, expires_at, last_seen_at FROM sessions JOIN user` ด้วยคีย์หลัก หนึ่งครั้งต่อคำขอหน้า/API ไม่มี session หรือหมดอายุ:
   - `/api/*` → 401 JSON `{ "error": "signed_out" }` + `Cache-Control: no-store` (คิวพัก ไม่ทิ้ง: `http-sink.ts:557,610`)
   - อื่นๆ (หน้า, payload RSC) → 307 ไป `/login?next=<path ภายใน>` (`next` ยอมเฉพาะ path ที่ขึ้นต้นด้วย `/` ตัวเดียว กัน open redirect) worker ไม่เก็บ redirect (`worker.ts:44`)
   - ยังไม่มีเจ้าของที่มีรหัส: เหมือนกัน (หน้า `/login` แสดงหน้า "ยังไม่มีบัญชี")
5. มี session: `NextResponse.next({ request: { headers } })` พร้อม `x-ezh-learner-id` และ `x-ezh-learner-role` (+ `Set-Cookie` เมื่อต่ออายุ) **ต้องพิสูจน์ในเทสต์แรกของ PR:** Next 16.4.6 ส่ง header ที่ proxy แก้ต่อไปถึง `headers()` ของหน้าและ route จริง (production build ใน e2e)

`getCurrentUserId()` เปลี่ยนเป็นอ่าน `headers().get("x-ezh-learner-id")` ไม่มี = throw `NotSignedInError` (เกิดได้เฉพาะเมื่อ proxy ไม่ได้รัน ซึ่งเทสต์กันไว้) ไม่สร้างผู้ใช้เองอีกต่อไป (`ensureLocalUser` ย้ายไปใช้ใน `user-owner` และเทสต์) ผู้เรียก 16 ไฟล์ไม่ต้องแก้ `runJsonRoute` ได้ 401 เมื่อ `NotSignedInError` (แทน 500) ด้วย

**ตัวตรวจของเครื่อง (ไม่พึ่ง review):** `src/proxy.auth.test.ts` หา `page.tsx` และ `route.ts` ทุกไฟล์ใต้ `src/app` แปลงเป็น URL ตัวอย่าง (`[day]` → `1`, `[n]` → `30`, `[id]` → `v-cat`, `[file]` → ชื่อไฟล์จริง) แล้วเรียก `proxy()` โดยไม่มี cookie: ทุก URL ต้องได้ 307 (หน้า) หรือ 401 (API) **ยกเว้น** รายการสาธารณะที่เขียนไว้ในไฟล์เทสต์เอง ถ้ารายการใน `public-paths.ts` ต่างจากในเทสต์ = ล้ม เพิ่มหน้าใหม่แล้วลืม = ไม่มีอะไรต้องลืม (proxy ครอบทุก path); เพิ่ม path สาธารณะ = ต้องแก้สองที่และเทสต์อธิบายเหตุ เทสต์เดิม `proxy.test.ts:15-22` (ห้าม matcher/`middleware.ts`) คงอยู่ และเพิ่ม: header `x-ezh-learner-*` ที่ client ส่งมาถูกลบเสมอ, path ที่หน้าตาคล้ายสาธารณะ (`/loginx`, `/api/healthz`, `/_next/static/../api/attempts` หลัง normalize) ไม่ผ่าน, คำขอ POST ข้ามเว็บได้ 403

**สิ่งที่ต้องแก้ตาม:** `scripts/prod/smoke.sh:16-21` (คาดว่า `/`, `/day/1`, `/practice` ได้ 200: หลังบังคับจะได้ 307) เปลี่ยนเป็นตรวจ `/` → 307 `/login`, `/login` 200 มีชื่อแอป, `POST /api/attempts` → 401, `/api/health` 200 และเมื่อมี `SMOKE_LOGIN=1` (CI เท่านั้น) login ด้วยบัญชีทดสอบที่ CI สร้างแล้วตรวจหน้าเดิม; `access-check.sh` ใช้ `/api/health` กับ `/` ที่คาดหวัง 403 จากตัวกรอง IP ซึ่งทำงานก่อน login จึงไม่ต้องแก้ (ปรับข้อความบรรทัด 7 "the owner can never lock himself out" ว่าหมายถึงตัวกรอง IP)

## F. ออฟไลน์และตัวเครื่อง (ส่วนที่ยากที่สุด)

### F.1 ทุกที่ที่เครื่องเก็บข้อมูล

| ที่เก็บ | อะไร | ของใคร |
|---|---|---|
| IndexedDB `ezh-offline-queue` / `queue` (`idb-store.ts`, `ARCHITECTURE.md:436-437`) | คำตอบ, การทบทวน, คำขอจบ, เช็คอิน, ชิ้นจิ๊กซอว์ ที่ยังไม่ส่ง | ผู้เรียนที่ทำ (วันนี้ไม่ได้บันทึก) |
| Cache `ezh-<v>-pages` (สูงสุด 50 หน้า) และ `ezh-<v>-rsc` (100) (`worker.ts:39-40`) | HTML/RSC ของหน้าที่เคยเปิด + บทเรียนวันนี้ที่หน้าแรกเก็บล่วงหน้า (`WarmLesson.tsx`) | ผู้เรียนที่เปิด (ตัวเลข สตรีค คำที่เรียน) |
| Cache `ezh-<v>-offline`, `ezh-<v>-static` | หน้า `/~offline`, JS/CSS/ฟอนต์/ไอคอน | ไม่มีข้อมูลผู้เรียน |
| localStorage `checkpoint-skipped:<afterDay>:<sessionId>` (`src/components/checkpoint/skipped-store.ts:5`) | ข้อที่ข้ามในรอบสอบที่ยังไม่จบ | ผู้เรียนที่สอบ (key มี sessionId สุ่ม คนอื่นไม่เคยอ่าน) |
| sessionStorage คำค้นล่าสุดของ `/words` (`src/components/words/last-query.ts:6`) | ข้อความค้นหา | ผู้ใช้แท็บนั้น |
| cookie `theme`, ความเร็วเสียง (`theme.ts`, `speed.ts`) | ค่าของเครื่อง | เครื่อง (ไม่ใช่ข้อมูลผู้เรียน) |
| หน่วยความจำของแท็บ (sink, หน้าที่เปิดอยู่, bfcache) | สถานะการเล่น | ผู้ที่เปิด |

### F.2 ผูกคิวกับผู้เรียน

- **รูป record ใหม่:** `QueueRecord = { id, at, seq, learner: { id, name }, entry }` record เดิมที่ไม่มี `learner` (เข้าคิวก่อนมี login) ถือเป็นของเจ้าของ `{ id: "local" }`: ถูกต้องเพราะก่อนมี login มีผู้เรียนคนเดียวและเครื่องของคนที่สองเข้าแอปไม่ได้ (ไม่อยู่ใน `ALLOWED_IPS`) นี่คือเหตุผลหนึ่งที่คง id `local` ไว้
- **รู้ได้อย่างไรว่าใครอยู่ในหน้า:** root layout (`src/app/layout.tsx:36-44`) อ่าน `x-ezh-learner-id` และชื่อ แล้วส่งให้ `<OfflineQueue learner={...} />` (หน้า `/login` ไม่มีผู้เรียน: sink ไม่ส่งอะไร) หน้าที่ worker เก็บไว้จึงมี id ของคนที่เปิดมันฝังอยู่
- **sink ของผู้เรียน A** อ่านกลับและส่งเฉพาะ record ที่ `learner.id === A` record ของคนอื่นไม่ถูกส่ง ไม่ถูกลบ ไม่ถูกนับใน "รอส่ง" ของ A
- **server ตรวจซ้ำ (ไม่เชื่อ client):** ทุก POST จากหน้า (sink `http-sink.ts:491`, `route-client.ts:27` ของ AI, `AccentPicker.tsx:25`) ส่ง header `x-ezh-learner: <id>` ผ่าน helper เดียว `runJsonRoute` เทียบกับ id จาก proxy: ไม่มี header หรือไม่ตรง = **401** `{ "error": "wrong_learner" }` ไม่ใช่ 409/400 เพราะ build เก่าที่ยังเปิดค้างจะทิ้ง batch เมื่อได้ 4xx อื่น (`http-sink.ts:623-624`) แต่พักเมื่อได้ 401 (`:610`) ทั้ง build เก่าและใหม่จึงไม่ทิ้ง; ตัวตรวจในเทสต์: ห้ามมี `fetch("/api` นอก helper นั้น (สแกนแบบ `client-safe.test.ts`)
- **id กันซ้ำของคนอื่น:** `attempts` ชนกันที่ `id` ทั้งตาราง (`src/db/queries/attempts.ts:21`) การผูกข้างบนทำให้ id ของ A ไม่เคยถูกส่งใต้ session ของ B; ถ้าเกิดก็ได้ `duplicate` โดยไม่บันทึกและไม่เปิดเผยข้อมูล (เหมือน rewards ที่ตอบ 409 `id_conflict` เมื่อ id เป็นของผู้ใช้อื่น `ARCHITECTURE.md:298`)

### F.3 เหตุการณ์และสิ่งที่ผู้เรียนเห็น

| เหตุการณ์ | คิว (IndexedDB) | cache หน้า | localStorage/sessionStorage | ผู้เรียนเห็น |
|---|---|---|---|---|
| เข้าสู่ระบบ (คนเดิมของเครื่อง) | sink ของคนนี้เริ่มส่ง record ของตัวเองที่ค้าง | ล้าง `ezh-*-pages`/`rsc` ก่อนไปหน้าถัดไป (หน้าเว็บล้างเอง แบบ `ServiceWorkerRegister.tsx:23`) | ไม่แตะ | หน้าที่ขอ (`next`) |
| เข้าสู่ระบบ (คนอื่น B บนเครื่องที่มีของ A ค้าง) | record ของ A อยู่ต่อ ไม่ส่ง ไม่ลบ | ล้าง | sessionStorage ล้าง | `/settings` ของ B: "มีคำตอบของ <ชื่อ A> N รายการรอส่งในเครื่องนี้ จะส่งเมื่อ <ชื่อ A> เข้าสู่ระบบในเครื่องนี้" (ไม่มีปุ่มทิ้งของคนอื่น) |
| ออกจากระบบ (ออนไลน์) | ถ้ามีรายการของตัวเองค้าง: ถามก่อน "มี N รายการยังไม่ได้ส่ง จะส่งเมื่อคุณเข้าสู่ระบบอีกครั้งในเครื่องนี้" แล้วเก็บไว้ ไม่ลบ | ล้าง | ล้าง sessionStorage; `checkpoint-skipped:*` คงไว้ (ใช้ต่อเมื่อกลับมาสอบรอบเดิม) | `/login`; `location.replace` ไม่ทิ้งหน้าเก่าไว้ใน history |
| ออกจากระบบตอนออฟไลน์ | ปุ่มปิด: "ออกจากระบบต้องต่ออินเทอร์เน็ต" (ลบ session ที่ server ไม่ได้ และการลบ cookie ฝั่งเดียวทำให้ server ยังถือว่าเข้าอยู่) | ไม่แตะ | ไม่แตะ | ข้อความนั้น |
| session หมดอายุ/ถูกลบ ขณะออฟไลน์ | ยังเข้าคิวได้ตามปกติ (ผูกกับ id ที่ฝังในหน้า) | หน้าที่เก็บไว้ (ของคนนี้เอง) ยังเปิดได้ | ไม่แตะ | เรียนต่อได้เหมือนออฟไลน์ทุกวันนี้; บทเรียนวันนี้ (ถ้าเก็บล่วงหน้า) และหน้าที่เคยเปิดใช้ได้; หน้าที่ไม่เคยเปิด = `/~offline` |
| กลับมาออนไลน์แล้ว session หมด | คำขอแรกได้ 401 → sink พัก (เดิม) ไม่ทิ้ง | การเปิดหน้าได้ 307 → `/login` (ไม่เก็บ) | | แถบใน `UnsavedNote`: "เข้าสู่ระบบอีกครั้งเพื่อส่งคำตอบ N รายการ" + ลิงก์ `/login?next=<หน้านี้>`; หลังเข้าสู่ระบบคนเดิม คิวส่งต่อ |
| ผู้เรียนถูกลบ (`user-remove`) ขณะเครื่องมีของค้าง | record ของเขาไม่มีวันส่งได้ | | | ผู้ที่เข้าสู่ระบบในเครื่องนั้นเห็น "มีคำตอบของ <ชื่อ> ที่ไม่มีบัญชีแล้ว N รายการ" พร้อมปุ่มทิ้งสองขั้น (คนเดียวที่ทิ้งของคนอื่นได้ เพราะส่งไม่ได้แล้วจริง) |
| ทิ้งรายการที่ค้าง (`/settings`) | ทิ้งเฉพาะของผู้เรียนที่เข้าสู่ระบบ: `QueueStore.clear()` (`queue-store.ts:35`) เปลี่ยนเป็น `clearLearner(id)` | | | ข้อความเดิม จำนวนนับเฉพาะของตัวเอง |
| เปิดหน้าที่เก็บไว้ของ A ขณะ B เข้าสู่ระบบ (การล้าง cache ล้มเหลว เช่น quota) | | ชั้นที่สอง: หน้าฝัง id ของผู้เปิด `OfflineQueue` เทียบกับ id ผู้เข้าสู่ระบบล่าสุดของเครื่อง (localStorage `ezh-learner`, ตั้งตอน login/logout) ไม่ตรง = ซ่อนเนื้อหาทันทีแล้วแสดง "หน้านี้ถูกเก็บไว้ของผู้ใช้อื่น ต่ออินเทอร์เน็ตแล้วเปิดใหม่" และล้าง cache อีกครั้ง | | ข้อความนั้น ไม่เห็นข้อมูลของ A (ยกเว้นเสี้ยววินาทีก่อน hydrate: ยอมรับเพราะเป็นชั้นสำรอง) |

**กรณีที่ยากที่สุดและคำตอบ:** A ตอบบทเรียนตอนออฟไลน์ คิวค้าง แล้วส่งมือถือให้ B เข้าสู่ระบบ คำตอบของแผน: record ทุกตัวมี `learner.id` ของ A; sink ของ B ไม่โหลดมัน; ถ้ามีโค้ดเก่าหรือแท็บค้างส่งไปใต้ session ของ B, server ตอบ 401 `wrong_learner` ซึ่งทุก build พักไว้ ไม่บันทึกและไม่ทิ้ง; B เห็นว่ามีของ A ค้างอยู่; เมื่อ A เข้าสู่ระบบในเครื่องนั้นอีกครั้ง คำตอบของ A ถูกส่งตามลำดับเดิมและนับวันตาม `createdAt` เดิม (กติกาเดิม `ARCHITECTURE.md:422`)

**ยอมรับ (เขียนไว้ใน ARCHITECTURE):** ออกจากระบบทุกเครื่องจากที่อื่น ไม่ลบสิ่งที่เครื่องที่หายเก็บไว้แล้ว (หน้าที่เก็บไว้ยังเปิดได้ตอนออฟไลน์บนเครื่องนั้น) จนกว่าเครื่องนั้นจะต่อเน็ตแล้วได้ 307; bfcache ของ Safari หลังออกจากระบบต้องตรวจบน iPhone (ปุ่มย้อนกลับต้องไม่แสดงหน้าเก่า)

## G. AI

- **ยืนยันจากโค้ด:** วงเงินวันนี้คิดต่อผู้เรียน (`budget.ts:35-43` กรอง `user_id`, เดือนตามเขตเวลาของ profile คนนั้น) ถ้าไม่แก้ วงเงิน `AI_MONTHLY_CAP_USD` จะกลายเป็น "คนละเท่า" (บ้านใช้ได้สองเท่า) ซึ่งขัดกับ L4
- **แก้:** `monthSpendMicroUsd(db, now)` รวมทุกแถวของ `ai_calls` ในเดือน (ไม่กรองผู้ใช้) เดือนตามเขตเวลาของ profile เจ้าของ (ทั้งสองคน Asia/Bangkok อยู่แล้ว แต่ต้องมีที่เดียวที่ตัดสิน) `meteredComplete` (`ledger.ts:142`) เรียกแบบรวม; `recentCalls`/ขีดจำกัดรายชั่วโมง (`rate-limit.ts:54-60`) **คงกรองต่อผู้เรียน** แก้ข้อความรับประกันใน `ledger.ts:5-8`: สองคนเรียกพร้อมกันได้ จึงเกินวงเงินได้ไม่เกินค่าสูงสุดของสองคำขอ (เดิมหนึ่ง)
- **ลบผู้เรียนแล้วยอดเดือนนี้ต้องไม่หาย:** `ai_calls.user_id` เปลี่ยนเป็น nullable + `ON DELETE SET NULL` (migration ไม่ทำลายข้อมูล) ยอดรวมยังนับแถวเหล่านั้น หน้าตั้งค่าแสดงเป็น "ผู้ใช้ที่ลบแล้ว"
- **หน้าตั้งค่า** (ต่อจาก `spend-summary.ts` ของ branch `feat/ai-spend-view` ซึ่งวันนี้รับ userId เดียว): เจ้าของ = ยอดรวมของบ้านเทียบวงเงิน + แถวต่อคน (ชื่อ, ยอด, จำนวนครั้ง) + แถว "ทดสอบโมเดล (eval)"; ผู้เรียน = "คุณใช้ไป $x เดือนนี้" และ "วงเงินของบ้านเหลือ $y" (หรือ "ถึงวงเงินของบ้านแล้ว") ไม่เห็นยอดของคนอื่น ตัดสินที่ server จาก `x-ezh-learner-role`; เทสต์ว่าหน้าของผู้เรียนไม่มีชื่อหรือตัวเลขของอีกคนใน HTML/RSC
- **eval:** `scripts/ai-eval.ts:38-55` บันทึกด้วย `LOCAL_USER_ID` = เจ้าของ ไม่ต้องแก้ (เปลี่ยนชื่อค่าคงที่เป็น `OWNER_USER_ID` ใน PR ที่ย้ายมัน) นับในยอดรวมของบ้านเหมือนเดิม (`budget.ts:5`)
- ข้อความ "ถึงวงเงิน" ของผู้เรียน (ai-plan 3.6) เปลี่ยนจาก "วงเงินของคุณ" เป็น "วงเงินของบ้าน" ถ้ามีคำนั้น

## H. ที่อื่นที่สมมติว่ามีผู้เรียนคนเดียว

| ที่ | ไฟล์:บรรทัด | ต้องเปลี่ยน |
|---|---|---|
| ผู้ใช้ปัจจุบัน + สร้างเอง | `src/lib/server/current-user.ts:1-31` | อ่าน header จาก proxy; `ensureLocalUser` ใช้เฉพาะ `user-owner`/เทสต์; คงค่าคงที่ `"local"` ในชื่อ `OWNER_USER_ID` |
| wrapper ของ API | `src/lib/server/route.ts:21,64` | 401 เมื่อไม่ได้เข้าสู่ระบบ; ตรวจ `x-ezh-learner`; ตัวเลือก `public: true` สำหรับ `/api/auth/login` (ไม่อ่าน userId) |
| fixture ของเทสต์ | `src/lib/server/test-helpers.ts:10,31` | เพิ่ม `seedLearner(db, name)` สำหรับเทสต์สองคน (ทุก handler ได้ userId ผ่าน deps อยู่แล้ว) และเทสต์แยกข้อมูล: B อ่าน/เขียนของ A ไม่ได้ในทุก handler |
| วงเงิน AI | `src/lib/ai/budget.ts:2-4,35-43`, `ledger.ts:5-8,142` | ข้อ G |
| สรุปยอด AI | `src/lib/ai/spend-summary.ts` (branch `feat/ai-spend-view`) | ข้อ G |
| eval | `scripts/ai-eval.ts:38-55` | ไม่ต้องแก้ (เจ้าของ) |
| เขตเวลา/วันเริ่ม | `current-user.ts:23` (`DEFAULT_TIME_ZONE`, `start_date` = วันที่สร้าง) | `user-add` สร้าง profile ด้วยค่าเดียวกัน; วันเริ่มของผู้เรียนใหม่ตามข้อ M2 |
| งานเบื้องหลัง | ไม่มี cron/job (สตรีค แต้ม จุดอ่อน คำนวณต่อคำขอต่อ `user_id`) | ไม่มี |
| การยอม "เช็คอินย้อนหลัง 30 วัน" เพราะมีคนเดียว | `ARCHITECTURE.md:298` | ยังยอมรับได้: แต่ละคนแตะได้เฉพาะข้อมูลตัวเอง แก้ถ้อยคำเหตุผล |
| ข้อที่ "ไม่ทำเพราะประโยชน์น้อยสำหรับผู้ใช้คนเดียว" | `docs/PLAN.md:104,106,117` | ไม่เปลี่ยนในแผนนี้ ผลกระทบเป็นต่อคนเหมือนเดิม |
| backup | `scripts/prod/backup.sh` (`pg_dump` ทั้งฐานข้อมูล) | ไม่ต้องแก้: ตารางใหม่ติดไปเอง; hash รหัสอยู่ใน backup (scrypt) token ไม่อยู่ (เก็บแค่ SHA-256) เขียนใน DEPLOYMENT ว่าไฟล์ backup ต้องเก็บแบบข้อมูลส่วนตัว |
| restore | `scripts/prod/restore.sh:91-97` (DROP + สร้างใหม่ทั้ง schema) | หลัง restore ลบทุกแถว `sessions` (ทุกเครื่องเข้าสู่ระบบใหม่ ไม่ให้ session จากอดีตกลับมาใช้ได้); restore ไฟล์ก่อนมี login = ไม่มีรหัส → หน้า "ยังไม่มีบัญชี" + `prod-user-owner` |
| smoke | `scripts/prod/smoke.sh:16-21` | ข้อ E |
| access-check | `scripts/prod/access-check.sh:7` | ข้อความเท่านั้น |
| e2e | `playwright.config.ts:17`, `e2e/helpers/due.ts:35` | `globalSetup` สร้างเจ้าของทดสอบ (`users.mjs owner` ผ่าน pipe ใน `make e2e`) + login + `storageState`; `due.ts` กรอง `user_id`; spec ใหม่ `login.spec.ts`, `two-learners.spec.ts` (ข้อ K) |
| dev และแผนที่ฟีเจอร์ | `docs/FEATURE_MAP.md:5` ("ผู้เรียนมีคนเดียว (id `local`) ถูกสร้างเมื่อเปิดหน้า") | `make user-owner` หนึ่งครั้งต่อฐานข้อมูล dev แล้ว login; เพิ่มแถว `/login`, ออกจากระบบ, API auth |
| เอกสาร | `CLAUDE.md:14`, `docs/DEPLOYMENT.md:3,20-22,122,363`, `docs/ARCHITECTURE.md:18,136,234-238,306,412` | "ผู้ใช้คนเดียว"/"ไม่มีรหัสผ่าน"/"Better Auth" → ระบบใหม่ |
| ตาราง user | `src/db/auth-schema.ts:1-2,11` | คอมเมนต์ Better Auth ออก, email nullable (ข้อ B) |

## I. หน้าจอ (ข้อความเท่านั้น, mobile-first 360px, กติกา ui-v3 ที่ `src/lib/theme/ui-scan.test.ts` บังคับ: ตัวอักษร ≥ 14px, มุม 12/20px/เต็ม, บรรทัด ≥ 1.4, เป้าแตะ 44px)

**`/login`** (ไม่มีแถบเมนู, ฟอร์มเดียวกลางจอ)
- h1 "เข้าสู่ระบบ", บรรทัดเล็ก "English Zero to Hero"
- ช่อง "ชื่อ" (`autocomplete="username"`, `autocapitalize="off"`, `autocorrect="off"`) ช่อง "รหัสผ่าน" (`type=password`, `autocomplete="current-password"`) ปุ่มเปิด/ปิดการแสดงรหัส "แสดงรหัส"/"ซ่อนรหัส"
- ปุ่มสีเน้นปุ่มเดียว "เข้าสู่ระบบ" (ระหว่างส่ง: "กำลังเข้าสู่ระบบ…")
- ผิด: `role=alert` "ชื่อหรือรหัสผ่านไม่ถูกต้อง" (ช่องรหัสถูกล้าง ชื่อคงไว้)
- พิมพ์ผิดหลายครั้ง: "พิมพ์ผิดหลายครั้ง ลองใหม่ได้ในอีก N นาที" (ปุ่มปิดจนถึงเวลา)
- ออฟไลน์: ปุ่มปิด + "เข้าสู่ระบบต้องต่ออินเทอร์เน็ต" (และถ้ามีหน้าที่เก็บไว้: ไม่มีทางลัดไปหน้านั้น เพราะไม่รู้ว่าใครถือเครื่อง)
- ใต้ฟอร์ม ตัวอักษรเงียบ: "ลืมรหัสผ่าน: ขอให้เจ้าของเครื่องตั้งรหัสใหม่"
- มีคำตอบค้างของใครในเครื่อง: "มีคำตอบที่ยังไม่ได้ส่งของ <ชื่อ> N รายการ จะส่งเมื่อ <ชื่อ> เข้าสู่ระบบ"

**หน้า "ยังไม่มีบัญชี"** (ที่ `/login` เมื่อยังไม่มีเจ้าของที่มีรหัส)
- h1 "ยังไม่ได้ตั้งบัญชี"
- "เจ้าของแอปพิมพ์คำสั่งนี้บนเครื่องที่รันแอป แล้วตั้งชื่อและรหัสผ่าน:" + กล่องโค้ด `make prod-user-owner` (dev: `make user-owner`) + "ข้อมูลเดิมทั้งหมดอยู่ในบัญชีนี้"
- ไม่มีฟอร์ม ไม่มีข้อมูลผู้เรียน

**`/settings`** (บนสุด ก่อนธีม)
- การ์ด "บัญชี": "เข้าสู่ระบบในชื่อ <ชื่อ>" (+ ป้าย "เจ้าของ" สำหรับเจ้าของ)
- ปุ่มรอง "ออกจากระบบ" → ถ้ามีรายการรอส่ง: "มี N รายการยังไม่ได้ส่ง จะส่งเมื่อคุณเข้าสู่ระบบอีกครั้งในเครื่องนี้" ปุ่ม "ออกจากระบบ" / "ยกเลิก"
- ลิงก์เงียบ "ออกจากระบบทุกเครื่อง" → ยืนยัน "ยืนยัน ออกจากระบบทุกเครื่อง (รวมเครื่องนี้)"
- ออฟไลน์: "ออกจากระบบต้องต่ออินเทอร์เน็ต"
- การ์ด AI: ข้อ G
- การ์ดรายการรอส่งของคนอื่น: ข้อ F.3

**ข้อความจาก 401 ระหว่างใช้งาน** (แถบ `UnsavedNote`): "หลุดจากระบบ เข้าสู่ระบบอีกครั้งเพื่อส่งคำตอบ N รายการ" + ลิงก์ "เข้าสู่ระบบ"

ทุกข้อความเป็นไทยล้วน (ไม่ต้องมีคู่ `{ en, th }` เพราะไม่ใช่เนื้อหาบทเรียน) ไม่มี mockup ที่เจ้าของเห็นชอบ: หน้าตาเปลี่ยนได้หลังเจ้าของเห็น (แบบเดียวกับ PR อื่นที่ไม่มี mockup)

## J. Tailscale (คำแนะนำสำหรับเจ้าของ ผู้ช่วยไม่แก้ไฟล์ env)

1. **ให้มือถือของแฟนเข้าเครื่องคุณได้** เลือกหนึ่งทาง: (ก) แฟนติดตั้งแอป Tailscale แล้ว **login ด้วยบัญชี Tailscale ของคุณ** (ง่ายสุด แต่มือถือเขาจะเห็นทุกเครื่องใน tailnet ของคุณ) หรือ (ข) **แชร์เฉพาะเครื่องที่รันแอป** ให้บัญชี Tailscale ของแฟน (หน้า admin ของ Tailscale → เครื่องนั้น → Share) เขาเห็นแค่เครื่องนี้ แนะนำ (ข) **ยังไม่ได้ตรวจ:** ชื่อเมนูจริงและว่าเครื่องที่ถูกแชร์ใช้ที่อยู่ `https://<ชื่อเครื่อง>.<tailnet>.ts.net` เดิมได้หรือไม่ (ผู้ช่วยไม่มี Tailscale ให้ลอง) ดูเอกสารของ Tailscale เรื่อง sharing
2. **หาเลขเครื่องของแฟน:** ให้แฟนเปิดที่อยู่ของแอปบนมือถือ ถ้าคุณตั้ง `ALLOWED_IPS` ไว้ เขาจะเห็นหน้า "อุปกรณ์นี้ไม่ได้รับอนุญาตให้ใช้แอป" พร้อมเลข (`guard.ts:44-46`) หรือดู `tailscale status` บนเครื่องคุณ (ทาง (ข) เลขอาจไม่ขึ้นในรายการ ใช้เลขจากหน้านั้น)
3. **แก้บรรทัดเดียวใน `.env.prod`:** เพิ่มเลขของแฟนต่อท้ายบรรทัดเดิม คั่นด้วยจุลภาค เช่น จาก `ALLOWED_IPS=100.101.102.103` เป็น `ALLOWED_IPS=100.101.102.103, 100.88.5.7` (ถ้าหน้าปฏิเสธแสดงเลขที่ขึ้นต้น `fd7a:` ให้เพิ่มเลขนั้นด้วย, `DEPLOYMENT.md:126`) แล้ว `make prod-up` (ข้อมูลไม่หาย, `DEPLOYMENT.md:133`) ตัวแปรนี้ส่งถึงแอปจาก `docker-compose.prod.yml` (`ALLOWED_IPS: ${ALLOWED_IPS:-}`) และ `make prod-status` ตรวจว่าตัวกรองทำงาน
4. ถ้า `ALLOWED_IPS` ของคุณว่าง: ไม่ต้องแก้ แต่ทุกเครื่องใน tailnet ถึงหน้า login ได้ (login กันข้อมูลไว้แล้ว) แนะนำให้ตั้งตามข้อ 3
5. ให้แฟนเปิดแอปใน Safari → เข้าสู่ระบบ → แชร์ → เพิ่มไปยังหน้าจอโฮม → เปิดจากหน้าจอโฮม → **เข้าสู่ระบบอีกครั้ง** (ข้อ D) **ยังไม่ได้ตรวจ:** `tailscale serve` ส่ง `X-Forwarded-For` เป็นเลขของเครื่องที่ถูกแชร์จาก tailnet อื่นถูกต้องหรือไม่ (ข้อ 2 พิสูจน์ได้ทันที: เลขบนหน้าปฏิเสธต้องเป็นของมือถือแฟน)

## K. แผนการทดสอบ

**unit (ไม่มี DB, `make test-unit`)**: hash/verify, รูปแบบที่เก็บ, รหัสผิด/ยาวเกิน, `timingSafeEqual`; ตรวจและ normalize ชื่อ (ไทยสระอำสองแบบ, ตัวใหญ่, ช่องว่าง, อักขระควบคุม); กติการหัส; throttle (เวลาปลอม: 5 ครั้ง, เพิ่มเป็นขั้น, ไม่กระทบชื่ออื่น/IP อื่น); `public-paths` และ `proxy()` ทุกกิ่ง (ข้อ E รวมตัวตรวจทุก page/route); cookie attributes ต่อชนิดคำขอ (host เอง vs ผ่าน proxy); `next` ที่ปลอดภัย; คิว: record มี learner, record เก่าเป็นของ `local`, sink กรองตามผู้เรียน, 401 `wrong_learner` พัก, `clearLearner`; การล้าง cache ตอน login/logout; ห้าม `fetch("/api` นอก helper; หน้าตั้งค่าของผู้เรียนไม่มีข้อมูลของคนอื่น

**integration (Postgres จริง, `*.int.test.ts`)**: migration บนฐานข้อมูลใหม่และบนฐานข้อมูลที่มีข้อมูล `local` ทุกตาราง (จำนวนแถว/checksum ไม่เปลี่ยน); login/logout/ต่ออายุ/หมดอายุ/ลบทุกเครื่อง/เปลี่ยนรหัสแล้ว session เดิมใช้ไม่ได้; คำสั่งบัญชีทุกตัว (stdin ปลอม) รวม `user-remove` ลบครบทุกตารางและปฏิเสธเจ้าของ, `user-add` ก่อนมีเจ้าของถูกปฏิเสธ; **แยกข้อมูล:** ทุก handler (attempts, reviews, complete ×4, bonus, rewards ×3, accent, AI ×2) ด้วยผู้เรียนสองคน: ของ B ไม่เปลี่ยนเมื่อ A เขียน; วงเงินรวม/ขีดจำกัดต่อคน; `ai_calls` หลังลบผู้เรียน

**prod scripts**: `tty.test.ts` (ข้อ C), `prod-scripts.test.ts` สำหรับ target ใหม่, CI job `prod-image`: `make ci-user-owner` ด้วย pipe แล้ว `smoke.sh` แบบ `SMOKE_LOGIN=1`

**e2e (Playwright บน production build, 360px)**: `globalSetup` login แล้วเก็บ `storageState` ให้ spec เดิมทุกตัว; `login.spec.ts`: ไม่มี cookie → `/` ไป `/login`, รหัสผิด, ถูก → หน้าแรก, ออกจากระบบ → `/login` และปุ่มย้อนกลับไม่แสดงหน้าเดิม, POST API ไม่มี cookie = 401; `two-learners.spec.ts`: สร้างผู้เรียนที่สองด้วยคำสั่ง (pipe), A จบวันที่ 1, B เห็นวันที่ 1 ของตัวเอง (ผู้เรียนใหม่), B ไม่เห็นสตรีค/แต้มของ A; `offline.spec.ts` เพิ่ม: A ตอบตอนออฟไลน์ → ออกจากระบบ (หลังกลับออนไลน์) → B เข้าสู่ระบบ → คำตอบของ A ไม่ถูกบันทึกให้ B และ B เห็นข้อความรายการของ A → A เข้าสู่ระบบ → ถูกบันทึกให้ A; cache: หน้าที่ A เปิดไว้ ไม่ถูกแสดงให้ B ตอนออฟไลน์

**ตรวจได้บน iPhone จริงเท่านั้น (เช็คลิสต์ใน DEPLOYMENT สำหรับเจ้าของ):** เข้าสู่ระบบใน Safari และในแอปที่ติดตั้ง (ต้องเข้าแยกไหม); ยังเข้าอยู่หลัง 8 วันที่ไม่ได้เปิด และหลังรีสตาร์ทมือถือ; cookie `Secure` ผ่าน `tailscale serve`; Origin/`Sec-Fetch-Site` ของ POST ผ่าน Tailscale (ส่งคำตอบได้จริง); แป้นไทยพิมพ์ชื่อไทยแล้วเข้าได้; การเติมรหัสอัตโนมัติของ iOS (Keychain) ทำงานกับฟอร์ม; ออกจากระบบแล้วปุ่มย้อนกลับ/สลับแอปไม่แสดงหน้าเก่า; ออฟไลน์ → ตอบ → ออนไลน์ → ส่งครบ; มือถือของแฟนผ่านทาง Tailscale ที่เลือก (ข้อ J)

## L. ลำดับ PR (เล็ก ทำเรื่องเดียว ไม่มี PR ไหนทำให้เจ้าของถูกล็อกหรือข้อมูลรั่ว)

| PR | ขอบเขต | ไฟล์หลัก | เทสต์ | เจ้าของเห็นอะไรหลัง merge |
|---|---|---|---|---|
| 0 | แผนนี้ + บรรทัดใน PLAN | `docs/plans/login-plan.md`, `docs/PLAN.md` | – | ไม่มี |
| 1 | schema + migration (ข้อ B) ยังไม่มีพฤติกรรมใหม่ | `src/db/auth-schema.ts`, `schema.ts`, `migrations/0014_*`, `ARCHITECTURE.md` §4 | migration int test (ฐานข้อมูลใหม่ + มีข้อมูล), `migration-safety` | ไม่มีอะไรเปลี่ยน (`prod-update` ใช้ได้ตามเดิม) |
| 2 | แกน auth ที่ยังไม่มีใครเรียก: password, name, session store, throttle | `src/lib/auth/*`, `src/db/queries/auth.ts`, ESLint rule ของ `userPassword` | unit + int | ไม่มี |
| 3 | คำสั่ง `user-owner`, `user-password`, `user-list`, `user-signout` (ไม่มี add/remove) | `scripts/users.ts`, `Makefile`, `Dockerfile` (bundle `users.mjs`), `DEPLOYMENT.md` | int (stdin ปลอม), `tty.test.ts`, `prod-scripts.test.ts` | ตั้งชื่อ/รหัสของตัวเองได้แล้ว (`make prod-user-owner`) แอปยังเปิดเหมือนเดิม |
| 4 | `/login`, `/api/auth/login`, `/api/auth/logout`, หน้า "ยังไม่มีบัญชี" ยังไม่บังคับ | `src/app/login/*`, `src/app/api/auth/*`, `route.ts` (ตัวเลือก `public`) | unit/component, int, e2e `login.spec.ts` (ส่วนที่ไม่ต้องบังคับ) | เปิด `/login` ลองเข้าสู่ระบบได้ (ยังไม่จำเป็น) |
| 5 | **ผูกคิวและ cache กับผู้เรียน** (ข้อ F) ยังมีผู้เรียนคนเดียว จึงไม่มีผลที่เห็น | `queue-store.ts`, `idb-store.ts`, `http-sink.ts`, `OfflineQueue.tsx`, `PendingQueueCard.tsx`, `route-client.ts`, `AccentPicker.tsx`, `src/app/layout.tsx` | unit ของคิวทั้งหมด, `http-sink.persist.test.ts`, ตัวตรวจ `fetch("/api` | ไม่มี |
| 6 | **บังคับ login** ใน proxy + header ผู้เรียน + 401/`wrong_learner` + CSRF + ตัวตรวจทุก route/page + smoke/e2e setup + ชื่อและปุ่มออกจากระบบใน `/settings` | `src/proxy.ts`, `src/lib/auth/public-paths.ts`, `current-user.ts`, `route.ts`, `smoke.sh`, `playwright.config.ts`, `e2e/*`, `Makefile` (e2e/ci สร้างบัญชีทดสอบ), settings, `FEATURE_MAP.md`, `ARCHITECTURE.md` | `proxy.auth.test.ts`, int, e2e ทั้งชุด, CI `prod-image` | **ต้องเข้าสู่ระบบ** ทุกเครื่อง (ถ้ายังไม่ได้ทำ PR 3: หน้าบอกคำสั่ง) ข้อมูลเดิมอยู่ครบ |
| 7 | วงเงิน AI ของบ้าน + ยอดต่อคน + `ai_calls` SET NULL (หลัง `feat/ai-spend-view` merge) | `budget.ts`, `ledger.ts`, `spend-summary.ts`, `AiSpendBlock.tsx`, settings, migration `0015_*`, `ai-plan.md` | int (สองคน, ลบผู้เรียน), component | ยอด AI ต่อคน (ตอนนี้มีคนเดียว) |
| 8 | `user-add`, `user-remove` + e2e สองคน + `restore.sh` ลบ sessions + DEPLOYMENT ส่วนเพิ่มผู้เรียน/Tailscale (ข้อ J) | `scripts/users.ts`, `Makefile`, `restore.sh`, `e2e/two-learners.spec.ts`, `offline.spec.ts`, `due.ts`, `DEPLOYMENT.md`, `PLAN.md` | int, e2e, `prod-scripts.test.ts` | สร้างบัญชีของแฟนได้ |

กติกาความปลอดภัยของลำดับ: บังคับ login (6) มาหลังคำสั่งตั้งรหัส (3) และหลังคิวแยกผู้เรียน (5); สร้างผู้เรียนคนที่สอง (8) มาหลังทุกอย่างที่แยกข้อมูล (5, 6, 7) จึงไม่มีช่วงที่มีสองคนแต่คิว/cache/วงเงินยังเป็นของคนเดียว PR 6 ถ้ามีปัญหา revert ได้ทั้ง PR (กลับไปเป็นแอปไม่มี login ข้อมูลไม่เปลี่ยน เพราะ migration ของ PR 1 ไม่ขึ้นกับมัน)

**ไฟล์ที่ซ้อนกัน (ห้ามทำคู่ขนาน):** 1 และ 7 (schema/migration); 3 และ 8 (`scripts/users.ts`, `Makefile`); 3, 6, 8 (`Makefile`); 4 และ 6 (`route.ts`); 5 และ 6 (`src/app/layout.tsx`, settings); 6 และ 7 (settings page); 6 และ 8 (`e2e/*`, `DEPLOYMENT.md`) ทำคู่ขนานได้: 2 กับ 1 (ถ้า 2 ไม่ import schema ใหม่จนกว่า 1 merge: ในทางปฏิบัติทำ 1 ก่อน), 4 กับ 5 (ไม่มีไฟล์ร่วม) ทั้งหมดนี้ส่วนใหญ่เป็นงานทีละ PR

## M. คำถามถึงเจ้าของ (เรื่องของผลิตภัณฑ์เท่านั้น)

| # | คำถาม | ข้อเสนอ |
|---|---|---|
| M1 | เครื่องจำการเข้าสู่ระบบนานแค่ไหน | **365 วันนับจากวันที่ใช้ล่าสุด** (ใช้ทุกวัน = ไม่ต้องพิมพ์อีกเลย; ไม่ได้เปิดเกินปี = เข้าใหม่) |
| M2 | แฟนเริ่มวันที่ 1 เมื่อไร (มีผลกับ "ทันแผน/ช้ากว่าแผน" และวันคาดว่าจบ) | **นับวันเริ่มเป็นวันที่เข้าสู่ระบบครั้งแรก** (ไม่ใช่วันที่คุณสร้างบัญชี) จะได้ไม่ "ช้ากว่าแผน" ตั้งแต่ยังไม่เริ่ม |
| M3 | ผู้เรียนเปลี่ยนรหัสเองในแอปได้ไหม | **ยังไม่ทำในรุ่นแรก** เปลี่ยนด้วยคำสั่งของคุณ (บ้านมีสองคน หน้าจอน้อยลง) เพิ่มทีหลังได้ |
| M4 | คุณดูพัฒนาการของแฟนในแอปได้ไหม | **ไม่ได้** แต่ละคนเห็นของตัวเองเท่านั้น ยกเว้นยอด AI ที่ตกลงแล้ว (L4) |

## N. ความเสี่ยง (เรียงจากมากไปน้อย) และนอกขอบเขต

1. **คำตอบของคนหนึ่งถูกบันทึกให้อีกคน หรือหาย** (ข้อ F) ลดด้วย: record ผูกผู้เรียน, server ตรวจ `x-ezh-learner`, รหัส 401 ที่ทุก build พักไว้, e2e สลับผู้ใช้ออฟไลน์ ความเสี่ยงที่เหลือ: แท็บของ build ก่อน PR 5 ที่ค้างเปิดอยู่ข้าม deploy แล้วมีคนที่สองเข้าสู่ระบบในเครื่องนั้นและตอบในแท็บเก่า (record ไม่มีผู้เรียน = ถือเป็นของเจ้าของ) โอกาสต่ำมากเพราะผู้เรียนคนที่สองมาหลัง PR 8 หลายวัน และ deploy ทุกครั้งเปลี่ยน worker
2. **เจ้าของถูกล็อก:** ลดด้วยลำดับ PR (3 ก่อน 6), หน้า "ยังไม่มีบัญชี" บอกคำสั่ง, `user-password` ตั้งใหม่ได้เสมอ, throttle ไม่ล็อกถาวร
3. **iOS ทำตัวต่างจากที่คาด** (cookie หลุดเร็ว, ต้องเข้าสองที่, bfcache) ตรวจได้บน iPhone เท่านั้น (ข้อ K)
4. **หน้าที่เก็บไว้ของคนหนึ่งแสดงให้อีกคน** ลดด้วยการล้าง cache ตอน login/logout + การเทียบ id ในหน้า
5. **`tailscale serve` กับ Host/Origin/อุปกรณ์ที่ถูกแชร์** ยังไม่ได้ตรวจ ถ้าการตรวจ Origin ไม่ผ่านจริง POST ทั้งหมดได้ 403 (คิวพัก ไม่ทิ้ง) แก้ด้วยการพึ่ง `Sec-Fetch-Site` อย่างเดียว
6. **proxy เรียก DB ทุกหน้า/API:** ฐานข้อมูลล่ม = proxy ตอบ 503 แทนหน้า "เชื่อมต่อฐานข้อมูลไม่ได้" ของแต่ละหน้า (ต้องให้ proxy ตอบหน้าไทยแบบเดียวกันพร้อม "ลองใหม่" และ API ตอบ 503 JSON ซึ่งคิวส่งซ้ำ) ความเร็ว: SELECT ด้วยคีย์หลักบนเครื่องเดียวกัน วัดใน PR 6
7. **เขียน crypto เอง** ลดด้วย primitive มาตรฐานเท่านั้นและเทสต์ทุกค่า ผู้ตรวจของ PR 2 แยกจากผู้เขียน

**นอกขอบเขต:** อีเมล, ลืมรหัสทางอีเมล, OAuth/Sign in with Apple, passkey, ผู้ใช้มากกว่าไม่กี่คน, หน้า admin ในแอป, สมัครเอง, สิทธิ์ละเอียด (นอกจาก owner/learner), เจ้าของดูข้อมูลผู้เรียนอื่น (M4), ย้ายข้อมูลระหว่างบัญชี, 2FA
