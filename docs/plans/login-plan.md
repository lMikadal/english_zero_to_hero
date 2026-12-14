# แผน: เข้าสู่ระบบด้วยชื่อและรหัสผ่าน และผู้เรียนคนที่สอง

สถานะ: **โค้ดของแผนครบแล้ว (L.7) เหลือการตรวจของเจ้าของบน iPhone และ Tailscale** แผนของ architect (2026-12-14) แก้ตามการตรวจอิสระรอบแรกวันเดียวกัน **PR 5 (วงเงิน AI ของบ้าน) ทำแล้วใน branch `feat/login-ai-household`: ข้อ L.5** **PR 1 ทำแล้ว (merge แล้ว): spike ได้กิ่ง 1 (ข้อ E), ผลและสิ่งที่ตัดสินระหว่างทำอยู่ที่ข้อ L.1 PR 3 ทำแล้วใน branch `feat/login-offline` (2026-12-14, ยังไม่ push): ข้อ L.2** เจ้าของเปิดงาน login ใหม่วันที่ 2026-12-14 (เดิมตัดสินไม่ทำเมื่อ 2026-12-08, `docs/PLAN.md` Milestone 2) และรับข้อเสนอ M1–M4 ตามที่แนะนำ อ่านคู่กับ `docs/ARCHITECTURE.md` (3.0.1 ตัวกรอง IP, 3.2 PWA และ service worker, 5.1 กติกาของคิว offline), `docs/DEPLOYMENT.md` (4.3.1 `ALLOWED_IPS`), `docs/plans/ai-plan.md` (วงเงิน AI) และ `docs/TESTING.md`

## สรุปสำหรับเจ้าของ (ภาษาง่าย)

**อะไรจะเปลี่ยน**
- แอปจะถามชื่อและรหัสผ่านก่อนใช้ ครั้งแรกบนแต่ละเครื่อง หลังจากนั้นเครื่องนั้นจำไว้ 1 ปีนับจากวันที่ใช้ล่าสุด (ใช้ทุกวัน = ไม่ต้องพิมพ์อีก)
- iPhone: แอปที่ติดตั้งลงหน้าจอโฮม กับ Safari อาจถือเป็นคนละที่ ต้องเข้าสู่ระบบในแต่ละที่หนึ่งครั้ง (ยังไม่ได้ตรวจบน iPhone จริง)
- แฟนของคุณมีบัญชีของตัวเอง เริ่มวันที่ 1 ในวันที่เขาเข้าสู่ระบบครั้งแรก ข้อมูลไม่ปนกับของคุณ คุณไม่เห็นพัฒนาการของเขา และเขาไม่เห็นของคุณ
- AI: แฟนใช้ได้ วงเงินต่อเดือนใช้ร่วมกันทั้งบ้าน หน้าตั้งค่าของคุณเห็นยอดรวมและยอดของแต่ละคน แฟนเห็นเฉพาะของตัวเอง

**คุณต้องทำอะไร (บนเครื่องที่รันแอป)**
1. หลังอัปเดตตามปกติ (`make prod-update`) ที่มีคำสั่งบัญชีแล้ว พิมพ์ `make prod-user-owner` ตั้งชื่อและรหัสผ่านของคุณ (ตัวอักษรของรหัสไม่แสดงบนจอ) บัญชีนี้คือบัญชีเดิม ข้อมูลของคุณอยู่ครบ ไม่มีการย้ายข้อมูล ถ้าลืมทำ แอปจะบอกคำสั่งนี้แทนการเปิดหน้าใดๆ
2. เมื่อถึง PR สุดท้าย พิมพ์ `make prod-user-add` สร้างบัญชีของแฟนและตั้งรหัสแรกให้เขา **คุณจะรู้รหัสนี้** และรุ่นแรกแฟนเปลี่ยนรหัสเองในแอปไม่ได้ (ถ้าเขาอยากเปลี่ยน ให้เขาพิมพ์รหัสใหม่เองที่ `make prod-user-password` บนเครื่องคุณ)
3. ลืมรหัส: `make prod-user-password` ตั้งใหม่ได้ทันที และทุกเครื่องของคนนั้นต้องเข้าสู่ระบบใหม่ (ไม่มีอีเมล ไม่มีหน้า "ลืมรหัส")
4. **ลบบัญชีของผู้เรียน (`make prod-user-remove`) = ลบข้อมูลเรียนทั้งหมดของเขาถาวร** คำสั่งจะให้พิมพ์ชื่อยืนยันและทำ backup ก่อนลบ (กู้คืนได้จาก backup ทั้งฐานข้อมูลเท่านั้น ซึ่งย้อนข้อมูลของทุกคน) บัญชีของคุณลบไม่ได้
5. **Tailscale (เลือกทางเดียว แนะนำ ข):**
   - **(ก) แฟน login แอป Tailscale ด้วยบัญชีของคุณ:** มือถือของเขาเข้าถึงได้ทุกเครื่องในบัญชี Tailscale ของคุณ (คอม, มือถือของคุณ และบริการอื่นที่เปิดไว้) ไม่ใช่แค่แอปนี้
   - **(ข) แชร์เฉพาะเครื่องที่รันแอปให้บัญชี Tailscale ของแฟนเอง (แนะนำ):** มือถือของเขาเห็นเฉพาะเครื่องนั้น **ยังไม่ได้ตรวจ:** ชื่อเมนูจริง, ที่อยู่ `https://<ชื่อเครื่อง>.<tailnet>.ts.net` ใช้ได้จากบัญชีของเขาหรือไม่ และเลขที่แอปเห็น (ข้อ J มีขั้นตอนและวิธีพิสูจน์)
   - ทั้งสองทาง ต้องเพิ่มเลขเครื่องของแฟนในบรรทัด `ALLOWED_IPS=` ของ `.env.prod` (ข้อ J) ผู้ช่วยไม่แตะไฟล์นี้

**ข้อจำกัดที่ต้องรู้**
- **ตอนไม่มีเน็ต** คนที่ถือมือถือของอีกคนเปิดหน้าที่มือถือเก็บไว้แล้วของเจ้าของมือถือได้ (บทเรียนวันนี้ หน้าที่เคยเปิด ตัวเลขสตรีค) เพราะแอปตรวจรหัสไม่ได้โดยไม่มีเน็ต ออกจากระบบบนเครื่องนั้นแล้วจึงจะล้าง ถ้ากังวลให้ล็อกมือถือด้วยรหัสของ iPhone
- หลังมีบัญชีของแฟนแล้ว ถ้าระบบ login มีปัญหา ทางแก้คือแก้ต่อไปข้างหน้า หรือกู้ backup ก่อนอัปเดต **ไม่ใช่ถอยโค้ดกลับ** (ข้อ L)

**อะไรเหมือนเดิม**
- ข้อมูลเรียนทั้งหมดของคุณ (บทเรียน, คำศัพท์, สตรีค, แต้ม, จิ๊กซอว์, การใช้ AI) อยู่ครบ
- ยังใช้ได้เฉพาะผ่าน Tailscale และตัวกรองเครื่อง (`ALLOWED_IPS`) ทำงานเหมือนเดิม login เป็นชั้นที่สอง
- ใช้ออฟไลน์ได้เหมือนเดิม คำตอบที่ทำตอนออฟไลน์ไม่หาย และไม่ถูกบันทึกเป็นของอีกคน
- ไม่มีหน้าสมัครสมาชิก ไม่มีอีเมล บัญชีสร้างได้จากคำสั่งบนเครื่องคุณเท่านั้น

## 0. การตัดสินใจ

| # | เรื่อง | การตัดสินใจ | สถานะ |
|---|---|---|---|
| L1 | วิธีเข้าสู่ระบบ | ชื่อ + รหัสผ่าน ไม่มีหน้าสมัคร ไม่มีอีเมล เครื่องจำการเข้าสู่ระบบไว้นาน | เจ้าของตัดสินแล้ว 2026-12-14 |
| L2 | ใครสร้างบัญชี | เจ้าของสร้างด้วยคำสั่งบนเครื่อง พิมพ์รหัสใน terminal เอง รหัสไม่เคยเป็น argument, env หรือไฟล์ที่ผู้ช่วยอ่าน | เจ้าของตัดสินแล้ว 2026-12-14 |
| L3 | ข้อมูลเดิม | ผู้ใช้ `local` เป็นบัญชีของเจ้าของ ไม่มีข้อมูลหาย | เจ้าของตัดสินแล้ว 2026-12-14 |
| L4 | AI ของผู้เรียนคนที่สอง | ใช้ได้ วงเงิน `AI_MONTHLY_CAP_USD` ใช้ร่วมทั้งบ้าน ขีดจำกัดรายชั่วโมงต่อคน เจ้าของเห็นยอดรวม + ต่อคน ผู้เรียนเห็นของตัวเอง | เจ้าของตัดสินแล้ว 2026-12-14 |
| M1 | อายุ session | 365 วันนับจากการใช้ล่าสุด (ต่ออายุเอง) | เจ้าของรับข้อเสนอ 2026-12-14 |
| M2 | วันที่ 1 ของแฟน | วันที่เข้าสู่ระบบครั้งแรก | เจ้าของรับข้อเสนอ 2026-12-14 |
| M3 | เปลี่ยนรหัสในแอป | ไม่มีในรุ่นแรก (คำสั่งเท่านั้น) | เจ้าของรับข้อเสนอ 2026-12-14 |
| M4 | เจ้าของดูพัฒนาการของแฟน | ไม่ได้ เห็นเฉพาะยอด AI | เจ้าของรับข้อเสนอ 2026-12-14 |
| L5 | library | เขียนเอง (`node:crypto` scrypt, ตาราง `sessions`, cookie httpOnly) ไม่ใช้ Better Auth (ข้อ A) | ข้อเสนอของ architect |
| L6 | id ของเจ้าของ | คงเป็น `local` เพิ่มชื่อ/รหัส/ธง `is_owner` ให้แถวเดิมด้วยคำสั่ง ไม่ย้ายข้อมูล (ข้อ B) | ข้อเสนอของ architect |
| L7 | ใครคือผู้ใช้ปัจจุบัน | `getCurrentUserId()` อ่าน cookie แล้วตรวจกับฐานข้อมูลเอง (ไม่เชื่อ header ใดๆ) `proxy.ts` เป็นด่านเดียวที่ redirect/401 ทุก path ที่ไม่สาธารณะ (ข้อ E) | ข้อเสนอของ architect |
| L8 | คิวออฟไลน์ | ทุกรายการผูกกับผู้เรียนที่สร้าง server ปฏิเสธรายการที่ไม่ใช่ของ session ด้วย 401 ที่คิวพักไว้ ไม่ทิ้ง (ข้อ F) | ข้อเสนอของ architect |

## 1. ข้อเท็จจริงใน repo ที่บังคับการออกแบบ

1. **ทุกที่ถามผู้ใช้จากฟังก์ชันเดียว:** `getCurrentUserId()` (`src/lib/server/current-user.ts:29-31`) คืน `"local"` และสร้างแถว `user` + `profiles` เองตอนเรียกครั้งแรก (`ensureLocalUser`, บรรทัด 15-27: `start_date` = วันนี้ตาม Asia/Bangkok, `current_day` 1) ผู้เรียก 16 ไฟล์ + wrapper ของ API: `(main)/page.tsx:75`, `(main)/practice/page.tsx:38`, `(main)/progress/page.tsx:216`, `(main)/settings/page.tsx:27`, `(learn)/access.ts:14,38` (ใช้โดย `/day/[day]`, `/today`, layout ของ `(learn)`), `(learn)/bonus/page.tsx:19`, `(learn)/checkpoint/[n]/page.tsx:61`, `(learn)/practice/set/page.tsx:31`, `(learn)/progress/summary/page.tsx:30`, `(learn)/review/page.tsx:16`, `(learn)/rewards/page.tsx:35`, `(learn)/weak-points/page.tsx:16`, `(learn)/weak-points/session-page.tsx:36`, `(learn)/words/page.tsx:20`, `(learn)/words/[id]/page.tsx:19`; API ทุกตัวผ่าน `runJsonRoute` (`src/lib/server/route.ts:21,64`); เทสต์ใช้ `seedLocal` (`src/lib/server/test-helpers.ts:10,31`) ทุกตารางมี `user_id` FK `ON DELETE CASCADE` (`src/db/schema.ts:27-30`) และ `getProfile` throw เมื่อไม่มีแถว profile (`src/db/queries/progress.ts:12-16`)
2. **หน้าจับ error แล้วแสดง "เชื่อมต่อฐานข้อมูลไม่ได้":** เช่น `(main)/settings/page.tsx:25-30`, `today/page.tsx` (`try { getGate() } catch → DbErrorScreen`), `(learn)/layout.tsx` (catch แล้วใช้สำเนียง `us`) `redirect()` ของ Next ทำงานด้วยการ throw จึงถูก catch เหล่านี้กลืน ถ้า session หายแล้ว error ถูกกลืน ผู้ใช้จะเห็นหน้าฐานข้อมูลล่มแทนหน้า login
3. **ด่านเดียวมีอยู่แล้ว:** `src/proxy.ts:8-16` ไม่มี `matcher` จึงรันกับทุกคำขอ `src/proxy.test.ts:15-22` ล้มถ้ามีใครเพิ่ม matcher หรือ `middleware.ts` `docs/ARCHITECTURE.md:140` บอกว่ารันบน Node.js runtime แต่ยังไม่เคยมีใครเรียกฐานข้อมูลจาก proxy ใน standalone build (ข้อ E spike)
4. **header `x-ezh-*` ถูกประทับก่อน Next เห็นคำขอ** ใน `src/lib/access/peer-stamp.ts:15-31` (ติดตั้งทุกครั้งที่ server เริ่ม `src/instrumentation.ts:7-8`) แต่เขียนทับเฉพาะสามชื่อ (`x-ezh-peer`, `x-ezh-xff`, `x-ezh-proxy`) ชื่อ `x-ezh-*` อื่นที่ client ส่งมายังผ่านไปได้
5. **ตัวกรอง IP ยอม "เครื่อง host เอง" เสมอ** (`src/lib/access/guard.ts:36`, `client-ip.ts:22`) และหน้า 403 แสดง IP ที่เห็น (`guard.ts:44-46`)
6. **API 13 ตัวผ่าน `runJsonRoute`** ซึ่งบังคับ `Content-Type: application/json` (`route.ts:52-53`) `GET /api/health` ไม่แตะฐานข้อมูล ใช้โดย Docker healthcheck (`Dockerfile:62-63`), `smoke.sh:10-15`, `access-check.sh:43-44` ไม่มี Server Action ใน repo
7. **คิวออฟไลน์พัก (ไม่ทิ้ง) เมื่อได้ 401/403** (`src/lib/offline/http-sink.ts:32`, `:557` คำขอจบ, `:610` batch) และเริ่มส่งใหม่เมื่อมี `online` หรือรายการใหม่เข้าคิวเท่านั้น (`:32`) 4xx อื่นของ attempt ทิ้งทั้ง batch (`:623-624`) 409 ของคำขอจบ = `rejected` (`:569`) record ไม่มีข้อมูลว่าเป็นของใคร (`queue-store.ts:27`) และ "ทิ้งรายการที่ค้าง" ล้างทั้งที่เก็บ (`queue-store.ts:35`, `PendingQueueCard.tsx:56`)
8. **cache ของ service worker ใช้ URL อย่างเดียวเป็น key** (`src/lib/sw/worker.ts:39-41`, `:133-151`) เก็บคำตอบที่มาช้าด้วย `waitUntil` หลังส่งสำเนาเก่าไปแล้ว (`worker.ts:66-75`, `ARCHITECTURE.md:178`) เก็บเฉพาะ 200 ที่ไม่ใช่ redirect (`worker.ts:44`)
9. **วงเงิน AI คิดต่อผู้เรียน:** `monthSpendMicroUsd(db, userId, now)` (`src/lib/ai/budget.ts:35-43`), `meteredComplete` (`ledger.ts:142`), ขีดจำกัดรายชั่วโมงต่อผู้เรียน (`rate-limit.ts:54-60`), eval บันทึกด้วย `LOCAL_USER_ID` (`scripts/ai-eval.ts:38-55`)
10. **ตาราง `user` มีรูปตาม Better Auth แต่ไม่มี Better Auth:** `email` NOT NULL + unique (`src/db/auth-schema.ts:11,17`), ไม่มี session/account
11. **migration ถูกตรวจ:** `src/db/migration-safety.ts:6-14` ปฏิเสธ `DROP TABLE/SCHEMA/COLUMN` และคำสั่งที่ขึ้นต้นด้วย `UPDATE ... SET` เว้นแต่มี `-- destructive: reviewed` (`:3`); `DROP NOT NULL`, `DROP CONSTRAINT`, `DROP DEFAULT` ผ่านได้ (`:10`)
12. **image ของ production ไม่มี pnpm/tsx:** มีแค่ standalone server + `migrate.mjs` ที่ bundle ด้วย esbuild (`Dockerfile:43-57`)
13. **`RUN` ของ Makefile ใน dev เป็น `exec -T` เมื่อแอปเปิดอยู่** (`Makefile:17`) ซึ่งปิด TTY และ `scripts/prod/tty.test.ts:1-9` บันทึกบั๊กจริงจาก stdin/TTY ของ `docker compose`
14. **e2e บน production build ที่ `http://127.0.0.1:3196`** ผู้เรียนคนเดียวร่วมกันทุก spec (`playwright.config.ts:17`) และ `e2e/helpers/due.ts:35` อัปเดต `srs_cards` ของทุกผู้ใช้
15. **`public/` ว่าง** (มีแค่ `.gitkeep`) ไฟล์ที่เบราว์เซอร์โหลดนอกหน้า: `/_next/static/*`, `/manifest.webmanifest`, `/icon`, `/apple-icon`, `/icons/[file]` (`src/app/icons/[file]/route.ts`), `/sw.js` (`src/app/sw.js/route.ts`)

## A. เลือก library

| | Better Auth + username plugin (แผนเดิม) | เขียนเอง (`node:crypto` scrypt + ตาราง `sessions` + cookie httpOnly) |
|---|---|---|
| dependency ใหม่ | `better-auth` 1.7.30: 2.1 MB unpacked, 17 dependency ตรง (`@better-auth/core` 1.4 MB, `kysely` 1.75 MB, `@noble/hashes` 0.9 MB, `@noble/ciphers` 0.7 MB, `better-call` 0.5 MB, `jose`, `@better-auth/telemetry`, adapter ของ mongo/prisma/kysely/memory ...) รวมราว 8–9 MB (npm registry, 2026-12-14) | ไม่มี (`scrypt`, `randomBytes`, `timingSafeEqual`, `createHash` อยู่ใน Node 26) โค้ดราว 300 บรรทัดพร้อมเทสต์ |
| เข้ากับ proxy | แนะนำให้ middleware ดูแค่ว่ามี cookie แล้วตรวจจริงที่หน้า ซึ่งต้องแก้ปัญหาหน้ากลืน error (ข้อ 1.2) อยู่ดี | เหมือนกัน: ด่านใน proxy + การตรวจจริงใน `getCurrentUserId()` (ข้อ E) |
| route | catch-all `/api/auth/[...all]` ไม่ผ่าน `runJsonRoute` มี endpoint ที่ไม่ใช้ (sign-up ฯลฯ) ต้องปิดและพิสูจน์ว่าปิด | 2 route (`login`, `logout`) ผ่าน wrapper เดิม |
| schema | ต้องมี `user.email` (อีเมลปลอม), `account`, `verification`, `username`; schema จาก CLI ของ library ต้องแปลงเป็น migration ของ Drizzle เองทุกครั้งที่เปลี่ยน | ตารางของเราเอง 2 ตาราง ผ่าน `make db-generate` |
| ออฟไลน์ | ไม่ช่วย: ผูกคิวและล้าง cache ต้องเขียนเองทั้งสองทาง | เหมือนกัน |
| เทสต์ | ต้องสร้าง instance ของ library ใน integration test พฤติกรรมเปลี่ยนตามเวอร์ชัน | ฟังก์ชันล้วน + integration กับ Postgres จริงแบบ handler อื่น |
| อะไรพังได้ | อัปเกรดเปลี่ยนชื่อ cookie/รูป session = ทุกเครื่องหลุด; endpoint ที่ลืมปิด | crypto ผิด (ลดด้วย primitive มาตรฐานเท่านั้น และเทสต์ทุกค่า) |

**ข้อเสนอ: เขียนเอง** เหตุผลที่ตัดสิน: ส่วนที่ยากของงานนี้ (ผูกคิวออฟไลน์กับผู้เรียน, cache ของ worker, ไม่ให้หน้ากลืนการหลุดจากระบบ) Better Auth ไม่ได้ทำให้ ส่วนที่ทำให้เป็นโค้ดสั้นจาก primitive ของ Node ขณะที่มันนำแพ็กเกจราว 20 ตัว, endpoint สมัครสมาชิก และ schema ที่ขึ้นกับอีเมลมาด้วย repo นี้เลือกทางเดียวกันกับ service worker ด้วยเหตุผลเดียวกัน (`docs/ARCHITECTURE.md:169`)

**crypto** (`src/lib/auth/password.ts`, ค่าคงที่ทุกค่ามีเทสต์):
- รหัส: NFKC ก่อน แล้ว `scrypt` N=2^15, r=8, p=1, salt 16 byte, ผล 32 byte, `maxmem` 64 MiB (ค่าเริ่มต้น 32 MiB ของ Node ไม่พอ) เก็บเป็น `scrypt$15$8$1$<salt b64>$<hash b64>` เทียบด้วย `timingSafeEqual`
- **scrypt ทำทีละครั้ง:** คิวเล็กในหน่วยความจำ (ทำพร้อมกัน 1, รอได้ไม่เกิน 8 คำขอ เกินนั้นตอบ 503 + `Retry-After: 2`) เพื่อไม่ให้การเดารหัสพร้อมกันกินหน่วยความจำ 64 MiB ต่อคำขอ
- token ของ session: `randomBytes(32)` base64url อยู่ใน cookie เท่านั้น ฐานข้อมูลเก็บ `sha256(token)` hex

## B. Data model และ migration

```
user (มีอยู่)     + login_name text NULL         -- ชื่อที่แสดง (NFC, ตัดช่องว่างหัวท้าย, ช่องว่างหลายตัวเหลือหนึ่ง)
                  + login_key  text NULL UNIQUE   -- ชื่อสำหรับเทียบ (ข้างล่าง); NULL = ยังเข้าสู่ระบบไม่ได้
                  + is_owner boolean NOT NULL DEFAULT false
                  + UNIQUE INDEX user_one_owner ON "user" (is_owner) WHERE is_owner   -- เจ้าของได้คนเดียว
                  email: DROP NOT NULL (แถวเดิมคงค่าเดิม, unique index เดิมคงไว้)
user_password     user_id text PK FK→user ON DELETE CASCADE, hash text NOT NULL, changed_at timestamptz NOT NULL
sessions          id text PK (= sha256 ของ token, hex), user_id FK→user ON DELETE CASCADE,
                  created_at, last_seen_at, expires_at timestamptz NOT NULL, INDEX(user_id)
```

- **ไม่มีระบบบทบาท:** ธง `is_owner` อย่างเดียว ใช้สองที่: หน้าตั้งค่าแสดงยอด AI ของบ้าน (ข้อ G) และ `user-remove` ปฏิเสธ
- **ไม่มีคำสั่งแก้ข้อมูลใน migration:** migration มีแค่ `ADD COLUMN` (nullable หรือมีค่าเริ่มต้น), `ALTER COLUMN email DROP NOT NULL`, `CREATE TABLE`, `CREATE INDEX` ไม่มี `UPDATE` จึงผ่าน `migration-safety.ts` โดยไม่ต้องใช้ marker แถว `local` ได้ `is_owner = false` จากค่าเริ่มต้น และ**กลายเป็นเจ้าของเมื่อเจ้าของรัน `user-owner`** (ตั้ง `is_owner`, ชื่อ, รหัส ในธุรกรรมเดียว) ซึ่งเป็นเส้นทางเดียวกับฐานข้อมูลใหม่ (คำสั่งสร้างแถว `local` + profile ด้วย `ensureLocalUser` เดิมเมื่อยังไม่มี) จึงมีเส้นทางเดียวที่ต้องทดสอบ
- **ฐานข้อมูลจริงและ dev:** ทุกตารางที่อ้าง `user_id = 'local'` ไม่ถูกแตะ; `make prod-update` backup ก่อน migrate อยู่แล้ว (`Makefile:191-196`); เทสต์ใน `migrate.int.test.ts` แบบ `jigsaw-migration.int.test.ts`: สร้างฐานข้อมูลถึง migration ก่อนหน้า ใส่ข้อมูลของ `local` ทุกตาราง migrate แล้วเทียบจำนวนแถวและ checksum ทุกตาราง
- **ชื่อ:** `login_name` 1–40 code point ไม่มีอักขระควบคุม; `login_key` = NFKC → `toLowerCase()` → NFKC อีกครั้ง (ประมาณ NFKC_Casefold; JavaScript ไม่มี case fold ตรงๆ) → trim → ช่องว่างหลายตัวเหลือหนึ่ง เหตุผลของ NFKC: สระอำ U+0E33 มี compatibility decomposition เป็น นิคหิต + สระอา (U+0E4D U+0E32) NFKC จึงแปลง "ำ" ที่พิมพ์เป็นตัวเดียวให้เป็นสองตัว ชื่อที่พิมพ์สระอำทั้งสองแบบได้ key เดียวกัน (NFC ไม่แยก U+0E33 จึงไม่ช่วย) ตัวพิมพ์ใหญ่/เล็กของอังกฤษไม่มีผลกับอักษรไทย **ชื่อที่ key ชนกับชื่อที่มีอยู่ถูกปฏิเสธ** ทั้งตอนสร้างและตอนเปลี่ยนชื่อ (ข้อความ "มีชื่อนี้แล้ว (ไม่สนตัวพิมพ์ใหญ่เล็กและช่องว่าง)") และ unique index กันซ้ำอีกชั้น ฟังก์ชันเดียว (`src/lib/auth/name.ts`) ใช้ทั้งคำสั่งและ route login
- **รหัสของ user_password แยกจาก `user`:** ESLint `no-restricted-imports` (แบบ `checkpoint-imports.test.ts`) ให้เฉพาะ `src/lib/auth/**` และ `scripts/users.ts` import ตารางนี้
- **วันที่ 1 ของแฟน (M2):** `user-add` สร้างแถว `user` + รหัส **ไม่สร้าง profile**; route login สร้าง profile ด้วย `INSERT ... ON CONFLICT DO NOTHING` ในธุรกรรมเดียวกับ session (แบบเดียวกับ `ensureLocalUser`, `current-user.ts:21-24`: `start_date` = วันนี้ตาม Asia/Bangkok, `current_day` 1) จึง `start_date` = วันที่เข้าสู่ระบบครั้งแรก และอยู่ที่ `profiles.start_date` เหมือนเจ้าของ ไม่มีช่วงที่หน้าอ่าน profile ไม่เจอ เพราะไม่มี session ก่อน login (`getProfile` throw เมื่อไม่มี, `progress.ts:15`) เจ้าของมี profile อยู่แล้ว (ไม่เปลี่ยน)

**ช่วงระหว่าง deploy กับการสร้างบัญชีแรก:**
1. ลำดับ PR (ข้อ L): คำสั่ง `user-owner` deploy **ก่อน** PR ที่เริ่มบังคับ login เจ้าของตั้งรหัสได้ตอนที่แอปยังเปิดเหมือนเดิม
2. ถ้า PR บังคับถึงเครื่องก่อน: proxy ปิดทุก path ที่ไม่สาธารณะ (fail closed) และ `/login` แสดงหน้า "ยังไม่ได้ตั้งบัญชี" พร้อมคำสั่ง (ข้อ I) ทางเข้ามีเสมอคือคำสั่งบนเครื่อง ไม่มีโหมด "ยังไม่มีรหัสก็เปิดไปก่อน" เพราะถ้า `ALLOWED_IPS` ว่าง ทุกเครื่องใน tailnet จะเห็นข้อมูลของเจ้าของ (`docs/DEPLOYMENT.md:21`)
3. **ผู้เรียนคนที่สองเข้าข้อมูลเจ้าของไม่ได้โดยโครงสร้าง:** บัญชีใหม่ได้ `randomUUID` เสมอ ข้อมูลเดิมผูกกับ `local` เท่านั้น `user-add` ปฏิเสธเมื่อยังไม่มีเจ้าของ (กันการพิมพ์ `user-add` ให้แฟนก่อน) และ `user-add` มาใน PR สุดท้าย หลังทุกอย่างที่แยกข้อมูล

## C. คำสั่งจัดการบัญชี

`scripts/users.ts` (ใช้ `src/lib/auth/*`) bundle ด้วย esbuild เป็น `users.mjs` ใน image ของ production แบบ `migrate.mjs` (`Dockerfile:43-57`) dev รันด้วย `tsx`

| คำสั่ง | ทำอะไร |
|---|---|
| `make user-owner` / `make prod-user-owner` | ตั้งชื่อ + รหัสของเจ้าของ: แถว `local` (สร้างพร้อม profile ถ้ายังไม่มี) ตั้ง `is_owner`; รันซ้ำ = เปลี่ยนชื่อ/รหัสของเจ้าของ (ลบทุก session ของเจ้าของ) |
| `make user-add` / `make prod-user-add` | สร้างผู้เรียน ถามชื่อและรหัสสองครั้ง ปฏิเสธถ้ายังไม่มีเจ้าของหรือชื่อชน |
| `make user-password` / `make prod-user-password` | ถามชื่อ (เลือกจากรายการได้) แล้วรหัสใหม่สองครั้ง **ลบทุก session ของคนนั้น** (= ออกจากระบบทุกเครื่อง; ใช้กรณีมือถือหายด้วย) ตัวนับการพิมพ์ผิดอยู่ในหน่วยความจำของแอป คำสั่งล้างไม่ได้ จึงบอกว่า "ถ้าเพิ่งพิมพ์ผิดหลายครั้ง รออีกไม่เกิน 15 นาที" |
| `make user-list` / `make prod-user-list` | ชื่อ, เจ้าของหรือไม่, วันที่สร้าง, วันที่ใช้ล่าสุด, จำนวน session ที่ยังไม่หมดอายุ ไม่แสดง hash |
| `make user-remove` / `make prod-user-remove` | **ลบผู้เรียนและข้อมูลทั้งหมด ย้อนกลับไม่ได้** แสดงสิ่งที่จะหาย (บทที่จบ, คำตอบ, การทบทวน) แล้วให้พิมพ์ชื่อซ้ำทั้งชื่อเพื่อยืนยัน; ปฏิเสธเจ้าของเสมอ; `prod-user-remove` ทำ `prod-backup` ก่อนลบ |

**TTY และการพิมพ์รหัสแบบซ่อน:**
- prod: `$(PROD) run --rm migrate node users.mjs <คำสั่ง>` (service `migrate` มี `DATABASE_URL` และไม่เปิด port, `docker-compose.prod.yml:39-46`) **ไม่ใส่ `-T`**: `docker compose run` จัด TTY เองเมื่อ stdin เป็น terminal; ไม่ใช้ `RUN` ของ dev (`Makefile:17`) dev: `$(COMPOSE) run --rm --no-deps app pnpm tsx scripts/users.ts <คำสั่ง>` หลัง `postgres-up`
- อ่านรหัสด้วย raw mode บน TTY ไม่ echo ไม่แสดงดอกจัน
- **ไม่มี terminal** (CI, e2e): อ่านรหัสหนึ่งบรรทัดจาก stdin (pipe) พร้อมคำเตือนว่าโหมดนี้สำหรับเทสต์ ไม่มีทางรับรหัสจาก argument หรือ env (เทสต์ตรวจว่าโปรแกรมไม่อ่าน `process.argv` เกินชื่อคำสั่ง)
- **ไม่รั่ว:** ไม่อยู่ใน argv (`ps`), ไม่อยู่ใน history ของ shell, ไม่ถูกพิมพ์ลง log (พิมพ์เฉพาะชื่อและผล; error ของ Postgres แปลงเป็นข้อความสั้นก่อนพิมพ์)
- **ขยาย `scripts/prod/tty.test.ts`:** ใต้ pseudo-terminal (`script -qec`) กับ `docker compose` ปลอม: target ไม่ส่ง `-T`, ไม่ติด background process group, pipe ใช้ได้เมื่อไม่มี terminal

**กติการหัส:** NFKC แล้วอย่างน้อย 8 code point ไม่เกิน 200 ไม่มีกฎองค์ประกอบ ห้ามเท่ากับชื่อ (เทียบ key) ห้ามอยู่ในรายการสั้นของรหัสที่พบบ่อยที่สุด (`12345678`, `password`, `qwertyui` ...) พิมพ์ตรงกันสองครั้ง

## D. Session

- **cookie:** `ezh_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 365 วัน; `Secure` เมื่อคำขอมาผ่าน `tailscale serve` คือเมื่อ `resolveClient` (`client-ip.ts`) ไม่ได้ตัดสินว่าเป็น "เครื่อง host เอง"; ไม่ใส่ `Secure` สำหรับคำขอตรง (dev `localhost:3000`, e2e `127.0.0.1:3196`, เบราว์เซอร์บน host `127.0.0.1:3100`) ไม่มี env ใหม่ ผลข้างเคียง: ทางสำรอง HTTP ธรรมดาผ่าน Tailscale (`DEPLOYMENT.md` 4.4) เข้าสู่ระบบไม่ได้ (ทางนั้นใช้กับ `ALLOWED_IPS` ไม่ได้อยู่แล้ว, `DEPLOYMENT.md:171`) เขียนกำกับใน DEPLOYMENT
- **อายุ (M1):** 365 วันนับจากการใช้ล่าสุด ต่ออายุเมื่อ `last_seen_at` เก่ากว่า 1 วัน: `UPDATE sessions` + `Set-Cookie` ใหม่ (วันละครั้งต่อเครื่อง) ตำแหน่งที่ต่ออายุขึ้นกับผล spike (ข้อ E) Chrome จำกัด `Max-Age` ที่ 400 วัน แถวหมดอายุถูกลบตอน login (ครั้งละ ≤ 100) ไม่มี cron
- **iOS:** (1) แอปที่ติดตั้งลงหน้าจอโฮมน่าจะมีที่เก็บ cookie แยกจาก Safari (2) ITP จำกัดอายุ cookie ที่ **script เขียน** (`document.cookie`) ไว้ 7 วัน ซึ่งเกิดกับ cookie ธีม/ความเร็วเสียงอยู่แล้ว (`src/lib/theme/theme.ts:10-16`, `src/lib/audio/speed.ts:16`) cookie ที่ server ตั้งแบบ HttpOnly จาก origin เดียวกันไม่อยู่ในข้อจำกัดนั้นเท่าที่ทราบจากเอกสารของ WebKit (3) Safari ที่ไม่ได้ติดตั้งลบที่เก็บของเว็บหลังไม่ใช้ ~7 วัน (`ARCHITECTURE.md:447`) **ทุกข้อต้องตรวจบน iPhone จริง** (ข้อ K)
- **ออกจากระบบ:** ปุ่มเดียว "ออกจากระบบ" (เครื่องนี้) = ลบแถว session + cookie หมดอายุ + ล้าง cache หน้า (ข้อ F) ไม่มีปุ่ม "ทุกเครื่อง": `user-password` ลบทุก session ของคนนั้นอยู่แล้ว
- **CSRF:** `SameSite=Lax` (ไม่ส่ง cookie ไปกับ POST ข้ามเว็บ) + `runJsonRoute` รับเฉพาะ `application/json` (`route.ts:52-53`, ฟอร์มข้ามเว็บส่งไม่ได้โดยไม่ผ่าน CORS preflight ซึ่ง server ไม่อนุญาต) route login/logout ผ่าน wrapper เดียวกัน ไม่ตรวจ Origin/`Sec-Fetch-Site` (พฤติกรรมหลัง `tailscale serve` ยังไม่ได้ตรวจ และจะทำให้ `curl` ของ smoke กับคิวที่ส่งซ้ำล้ม)
- **จำกัดการเดารหัส (กฎเดียว, ใน route login ก่อน scrypt):** ต่อคู่ (IP ที่ `resolveClient` ให้, `login_key`): ผิดครบ 5 ครั้งภายใน 15 นาที → ตอบ 429 + `Retry-After` จนกว่าครั้งผิดแรกในหน้าต่างจะพ้น 15 นาที ตรวจ**ก่อน**เข้าคิว scrypt จึงไม่เสีย CPU กับคำขอที่ถูกปฏิเสธ ในหน่วยความจำ (process เดียว; รีสตาร์ท = ล้าง; ทุกคำขอผ่าน Tailscale + ตัวกรอง IP มาก่อน) ไม่ล็อกบัญชี และตัวนับของคู่หนึ่งไม่กระทบชื่ออื่นหรือเครื่องอื่น (คำสั่งใน container อื่นล้างตัวนับไม่ได้ ข้อ C) **สิ่งที่ยังเกิดได้:** คิว scrypt มีที่ 1 + 8 แต่ละเครื่องได้ไม่เกิน 2 (PR 1, ข้อ L.1) เครื่องที่อยู่ใน `ALLOWED_IPS` (หรือทุกเครื่องใน tailnet ถ้า `ALLOWED_IPS` ว่าง) ตั้งแต่ 5 เครื่องขึ้นไปที่ส่งพร้อมกันยังทำให้คิวเต็มได้ คนอื่นที่เข้าสู่ระบบตอนนั้นได้ 503 "ลองใหม่อีกครั้ง" ไม่กี่วินาที (ไม่ใช่การล็อก: หายเองเมื่อหยุดส่ง)
- **เวลาและการเดาชื่อ:** ชื่อที่ไม่มีอยู่ก็รัน scrypt กับ hash หลอก ข้อความเดียว "ชื่อหรือรหัสผ่านไม่ถูกต้อง" ตัวนับนับชื่อที่ไม่มีอยู่ด้วย

## E. ด่านและผู้ใช้ปัจจุบัน

**แหล่งความจริงคือ cookie + ฐานข้อมูล ไม่ใช่ header:**
- `getCurrentUserId()` อ่าน `cookies().get("ezh_session")` hash แล้ว `SELECT user_id FROM sessions WHERE id = $1 AND expires_at > now()` ไม่มี cookie/ไม่เจอ/หมดอายุ = throw `NotSignedInError` (class เดียวใน `src/lib/auth/errors.ts`) ห่อด้วย React `cache()` ให้ query ครั้งเดียวต่อการ render หนึ่งหน้า ไม่สร้างผู้ใช้เองอีก (`ensureLocalUser` ใช้เฉพาะ `user-owner` และเทสต์) ผู้เรียก 16 ไฟล์ไม่ต้องแก้
- `getSignedInLearner()` แบบคืน `null` แทน throw สำหรับ root layout (ซึ่ง render `/login` ด้วย) คืน `{ id, name, isOwner }`
- `runJsonRoute`: `NotSignedInError` → 401 `{ "error": "signed_out" }` (ก่อน catch ทั่วไปที่ตอบ 500/503, `route.ts:67-69`)
- **หน้าต้องไม่กลืน:** helper เดียว `src/lib/server/page-errors.ts`: `rethrowIfSignedOut(e)` (เป็น `NotSignedInError` → `redirect("/login?next=…")` ซึ่ง throw ออกจาก catch block จึงไม่ถูกกลืน) และ `loadErrorScreen(e, retryHref)` (เรียก `rethrowIfSignedOut` ก่อน แล้ว log + คืน `<DbErrorScreen>`) ทุก `catch` ในหน้า/layout ใช้หนึ่งในสองตัวนี้ **ตัวตรวจ:** `src/app/page-errors.test.ts` สแกนทุกไฟล์ `.tsx` ใต้ `src/app`: ทุก `catch (` ต้องเรียก `rethrowIfSignedOut(` หรือ `loadErrorScreen(` ใน block นั้น และ `<DbErrorScreen` ปรากฏได้เฉพาะใน helper ไม่งั้นล้ม; component test: หน้าที่ getCurrentUserId throw `NotSignedInError` ได้ redirect ไม่ใช่หน้าฐานข้อมูลล่ม (settings, today, layout ของ `(learn)` เป็นตัวแทน)

**ด่าน `src/proxy.ts`** (ไฟล์เดียว ไม่มี matcher เหมือนเดิม) ลำดับ:
1. ตัวกรอง IP เดิม (`checkAccess`) ไม่ผ่าน = 403 HTML เดิม
2. path สาธารณะ (ตารางข้างล่าง, ฟังก์ชันล้วน `src/lib/auth/public-paths.ts`) ผ่านเลย ไม่เรียกฐานข้อมูล
3. ทุกอย่างอื่นต้องผ่านการตรวจ session (แบบไหนขึ้นกับ spike) ไม่ผ่าน: `/api/*` → 401 JSON `{ "error": "signed_out" }` + `no-store` (คิวพัก, `http-sink.ts:557,610`); อื่นๆ (หน้า, payload RSC) → 307 ไป `/login?next=<path>` (`next` ยอมเฉพาะ path ที่ขึ้นต้นด้วย `/` ตัวเดียว ไม่ใช่ `//`) worker ไม่เก็บ redirect (`worker.ts:44`)

**ลบ header `x-ezh-*` ที่ client ส่งมาทุกคำขอ:** ที่ `peer-stamp.ts:18-26` ซึ่งรันกับทุกคำขอก่อน Next (รวม path สาธารณะและไฟล์ static) เพิ่มการลบทุก header ที่ขึ้นต้นด้วย `x-ezh-` ก่อนประทับสามตัวเดิม (วันนี้เขียนทับเฉพาะสามชื่อ, ข้อ 1.4) เทสต์ใน `peer-stamp.test.ts`; แผนนี้ไม่ส่งข้อมูลตัวตนผ่าน header ภายในเลย การลบนี้กันไม่ให้ใครเพิ่มทีหลังแล้วเชื่อค่าจาก client

**path สาธารณะและที่ป้องกัน:**

| path | สาธารณะ? | หลักฐาน |
|---|---|---|
| `/login`, `POST /api/auth/login` | ใช่ | ต้องเข้าได้ก่อนเข้าสู่ระบบ |
| `GET /api/health` | ใช่ | ไม่แตะ DB (`src/app/api/health/route.ts`), healthcheck `Dockerfile:62-63`, `smoke.sh:10-15`, `access-check.sh:43-44` |
| `/sw.js` | ใช่ | เบราว์เซอร์ตรวจเวอร์ชันใหม่ของ worker เองโดยไม่สนใจ session (`src/app/sw.js/route.ts`, `ServiceWorkerRegister.tsx:16`) ไม่มีข้อมูลผู้เรียน |
| `/~offline` | ใช่ | precache ตอนติดตั้ง worker (`worker.ts:79-83`), ไม่มี DB (`src/app/~offline/page.tsx:7-10`) |
| `/_next/static/*`, `/manifest.webmanifest`, `/icon`, `/apple-icon`, `/icons/*` | ใช่ | ไฟล์ build/ไอคอน (`strategy.ts:16-17`) หน้า `/login` ต้องใช้ JS/CSS; ไอคอนต้องโหลดได้ตอนติดตั้งลงหน้าจอโฮม |
| `public/*` | ไม่มีไฟล์ | `public/` มีแค่ `.gitkeep`; ถ้าเพิ่มไฟล์ทีหลังจะถูกป้องกันโดยค่าเริ่มต้น (ปลอดภัยกว่า) |
| `/install` | ไม่ (ป้องกัน) | ไม่มีข้อมูลผู้เรียน (`src/app/install/page.tsx` ไม่ import DB) แต่ไม่จำเป็นต้องเปิด รายการสาธารณะสั้นที่สุดเท่าที่ทำได้ |
| `/`, `/today`, `/day/*`, `/practice`, `/review`, `/settings` และทุกหน้าอื่น | ไม่ | ข้อมูลผู้เรียน; `smoke.sh:16-21` ใช้ `/`, `/day/1`, `/practice`, `/review`, `/settings` จึงต้องแก้ smoke |
| `/api/*` อื่นทั้งหมด, `POST /api/auth/logout` | ไม่ | |

**ตัวตรวจของเครื่อง:** `src/proxy.auth.test.ts` หา `page.tsx` และ `route.ts` ทุกไฟล์ใต้ `src/app` แปลงเป็น URL ตัวอย่าง (`[day]` → `1`, `[n]` → `30`, `[id]` → `v-cat`, `[file]` → ชื่อจริงจาก `generateStaticParams`) เรียก `proxy()` โดยไม่มี cookie: ต้องได้ 307 (หน้า) หรือ 401 (API) ยกเว้นรายการสาธารณะที่เขียนไว้ในไฟล์เทสต์เอง (ต่างจาก `public-paths.ts` = ล้ม) path ที่หน้าตาคล้าย (`/loginx`, `/api/healthz`, `/_next/static/../api/attempts`) ต้องไม่ผ่าน `proxy.test.ts:15-22` คงอยู่

**Spike ตอนเริ่ม PR 1 (ทำใน production image, `make stage-up` หรือ `make e2e` stack, บันทึกผลในแผนนี้):**
- (a) proxy ใน standalone build เรียก Postgres ได้จริงด้วย `getDb()` (Node runtime, bundle ของ proxy มี `postgres` และอ่าน `DATABASE_URL` ได้)
- (b) `NextResponse.next({ request: { headers } })` ส่ง header ที่แก้ถึง `headers()` ของหน้าและ route (บันทึกผลไว้เท่านั้น: **แผนนี้ไม่ใช้ header เป็นตัวตน** ในทั้งสองกิ่ง)
- (c) proxy กับหน้าใช้ pool เดียวกัน (`getDb()` เก็บบน `globalThis`, `src/db/client.ts`) หรือถ้า Next bundle proxy แยกแล้วได้ pool ที่สอง: จำนวน connection รวมยังต่ำกว่า `max_connections` ของ postgres โดยมีระยะห่างพอ และ `make prod-down` ปิดได้สะอาด
- **กิ่ง 1 (a และ c ผ่าน):** proxy ตรวจ session จริงในฐานข้อมูล (SELECT ด้วยคีย์หลัก) session หมด/ถูกลบ = redirect/401 ก่อนหน้าเริ่ม และ proxy เป็นที่ต่ออายุ (`UPDATE` + `Set-Cookie` บน response ของ proxy) `getCurrentUserId()` ยังตรวจซ้ำ (ชั้นที่สอง, query ครั้งเดียวต่อหน้าด้วย `cache()`) ฐานข้อมูลล่ม: proxy ตอบหน้าไทย "เชื่อมต่อฐานข้อมูลไม่ได้" + "ลองใหม่" สำหรับหน้า และ 503 JSON สำหรับ API (คิวส่งซ้ำ)
- **กิ่ง 2 (a หรือ c ไม่ผ่าน):** proxy ตรวจแค่ว่ามี cookie `ezh_session` ที่รูปถูก (43 ตัว base64url) ไม่มี = redirect/401 เหมือนกิ่ง 1; การตรวจจริงอยู่ที่ `getCurrentUserId()` เท่านั้น (cookie ปลอม/หมดอายุ → `NotSignedInError` → helper ของหน้า redirect, `runJsonRoute` 401) ต่ออายุทำได้เฉพาะใน route handler (server component ตั้ง cookie ไม่ได้): `runJsonRoute` และ route login แนบ `Set-Cookie` เมื่อถึงรอบต่ออายุ (ผู้เรียนส่งคำตอบทุกวันที่ใช้ จึงต่ออายุได้ทัน) ไม่มี DB ใน proxy เลย
- ทั้งสองกิ่ง: เทสต์ตัวตรวจ route/page, helper ของหน้า, และ e2e เหมือนกัน

**ผล spike (2026-12-14, PR 1) — ใช้กิ่ง 1**

วิธี: แก้ชั่วคราวใน branch แล้ว revert (ไม่อยู่ใน diff สุดท้าย): `src/proxy.ts` เมื่อ path เป็น `/api/spike` เรียก `getDb()` + `select pg_backend_pid()` เก็บ object ของ db ไว้บน `globalThis` ใส่ request header `spike-proxy-mark` ด้วย `NextResponse.next({ request: { headers } })` และ response header `x-spike-proxy-runtime`; route ชั่วคราว `src/app/api/spike/route.ts` ตอบว่า pool มีอยู่ก่อน route เรียก `getDb()` หรือไม่, object เดียวกับของ proxy หรือไม่, header ที่ได้, pid ของ connection และจำนวน connection ของฐานข้อมูล build แบบ job `prod-image` ของ CI (`target: prod`):

```
docker build --target prod -t ezh-spike-app:latest .        # log: "ƒ Proxy (Middleware)"
docker network create ezh-spike-net
docker run -d --name ezh-spike-pg --network ezh-spike-net -e POSTGRES_USER=ezh -e POSTGRES_PASSWORD=<สุ่ม> -e POSTGRES_DB=ezh_spike postgres:17-alpine
docker run --rm --network ezh-spike-net -e DATABASE_URL=... ezh-spike-app:latest node migrate.mjs      # applied 14 migration(s)
docker run -d --name ezh-spike-app --network ezh-spike-net -e DATABASE_URL=... -p 127.0.0.1:3198:3000 ezh-spike-app:latest
curl -s -D - http://127.0.0.1:3198/api/spike        (3 ครั้ง ผลเหมือนกัน)
```

ผลที่เห็น (ครั้งแรก):

```
x-spike-proxy-runtime: nodejs
x-spike-proxy-node: 26.13.1
x-spike-proxy-pid: 89
{"routeRuntime":"nodejs","routeMark":"5b8ba83c-…","poolExistedBeforeRouteCall":true,"sameDbObjectAsProxy":true,
 "headerFromProxy":"5b8ba83c-…","proxyPidHeader":"89","routePid":89,"clientConnectionsSeenByRoute":1}
```

- **(a) ผ่าน:** proxy ใน standalone build รันบน Node (`NEXT_RUNTIME=nodejs`; `.next/server/functions-config-manifest.json` ใน image: `"/_middleware": { "runtime": "nodejs", matcher "^.*$" }`) และ query Postgres ด้วย `getDb()` ได้ (อ่าน `DATABASE_URL` ได้, `postgres` อยู่ใน bundle)
- **(b) ผ่าน (บันทึกเท่านั้น):** header ที่ proxy ใส่ถึง `headers()` ของ route (`headerFromProxy` = ค่าของ proxy)
- **(c) ผ่าน:** proxy กับ route ใช้ `globalThis` และ pool เดียวกัน (`sameDbObjectAsProxy: true`, pool มีอยู่ก่อน route เรียก, route ได้ connection เดียวกับ proxy pid 89, มี 1 connection) หลังเปิด `/settings` และ `/` แล้ว connection ของแอปรวม 10 = `max` ของ pool เดียว (`max_connections` ของ postgres 100) `docker stop` ของแอปจบใน 0.2 วินาที (exit 143 = SIGTERM เหมือนวันนี้)
- ลบทุกอย่างที่เริ่มแล้ว (container, network, image `ezh-spike-app`) และ revert การแก้ชั่วคราว ไม่ได้ใช้ project `ezh_prod`, `.env.prod` หรือฐานข้อมูล `english_zero_to_hero`
- **ยังไม่ได้ตรวจใน spike:** proxy ตอนฐานข้อมูลล่ม (กิ่ง 1 ต้องตอบหน้าไทย/503 เอง: ทำและเทสต์ใน PR 4), พฤติกรรมเมื่อคำขอพร้อมกันมากจน pool เต็ม (proxy กับหน้าแย่ง 10 connection เดียวกัน; ตรวจใน PR 4 ด้วย e2e)

## F. ออฟไลน์และตัวเครื่อง

### F.1 ทุกที่ที่เครื่องเก็บข้อมูล

| ที่เก็บ | อะไร | ของใคร |
|---|---|---|
| IndexedDB `ezh-offline-queue` / `queue` (`idb-store.ts`, `ARCHITECTURE.md:436-437`) | คำตอบ, ทบทวน, คำขอจบ, เช็คอิน, ชิ้นจิ๊กซอว์ ที่ยังไม่ส่ง | ผู้เรียนที่ทำ (วันนี้ไม่ได้บันทึก) |
| Cache `ezh-<v>-pages` (≤ 50) และ `ezh-<v>-rsc` (≤ 100) (`worker.ts:39-40`) | HTML/RSC ของหน้าที่เคยเปิด + บทเรียนวันนี้ที่เก็บล่วงหน้า (`WarmLesson.tsx`) | ผู้เรียนที่เปิด |
| Cache `ezh-<v>-offline`, `ezh-<v>-static` | `/~offline`, JS/CSS/ฟอนต์/ไอคอน | ไม่มีข้อมูลผู้เรียน |
| localStorage `checkpoint-skipped:<afterDay>:<sessionId>` (`skipped-store.ts:5`) | ข้อที่ข้ามในรอบสอบที่ยังไม่จบ | ผู้สอบ (key มี sessionId สุ่ม) |
| sessionStorage คำค้นของ `/words` (`last-query.ts:6`) | ข้อความค้นหา | แท็บนั้น |
| cookie ธีม, ความเร็วเสียง | ค่าของเครื่อง | เครื่อง |

### F.2 ผูกคิวกับผู้เรียน

- **record:** `QueueRecord = { id, at, seq, learner: { id, name }, entry }` record ที่ไม่มี `learner` (เข้าคิวก่อนมีการผูก) ถือเป็นของ `local` ถูกต้องเพราะก่อนนั้นมีผู้เรียนคนเดียวและเครื่องของคนที่สองเข้าแอปไม่ได้ (ไม่อยู่ใน `ALLOWED_IPS`)
- **ใครอยู่ในหน้า:** root layout (`src/app/layout.tsx:36-44`) เรียก `getSignedInLearner()` แล้วส่ง `<OfflineQueue learner={...} />` (`null` บน `/login` = sink ไม่ส่งอะไร) ก่อนบังคับ login (PR 3) ค่านี้คือ `local` เสมอ
- **sink ของ A** อ่านและส่งเฉพาะ record ที่ `learner.id === A` ของคนอื่นไม่ส่ง ไม่ลบ ไม่นับ; "ทิ้งรายการที่ค้าง" ทิ้งเฉพาะของ A (`QueueStore.clear()` → `clearLearner(id)`)
- **server ตรวจซ้ำ:** ทุก POST จากหน้า (sink `http-sink.ts:491`, AI `route-client.ts:27`, `AccentPicker.tsx:25`) ส่ง header `learner-claim: <id>` (ไม่ใช้ชื่อ `x-ezh-*` เพราะ peer-stamp ลบทิ้ง) ผ่าน helper เดียว `runJsonRoute` เทียบกับ `getCurrentUserId()`: ไม่มีหรือไม่ตรง = **401** `{ "error": "wrong_learner" }` ไม่ใช่ 409/400 เพราะ sink ทุก build พักเมื่อได้ 401 (`:610`) แต่ทิ้งเมื่อได้ 4xx อื่น (`:623-624`) **ตัวตรวจ:** ห้ามมี `fetch("/api` หรือ `fetch(API_` นอก helper (สแกนแบบ `client-safe.test.ts`)
- **id ซ้ำข้ามคน:** `attempts` กันซ้ำที่ `id` ทั้งตาราง (`src/db/queries/attempts.ts:21`) การผูกข้างบนทำให้ id ของ A ไม่ถูกส่งใต้ session ของ B; ถ้าเกิดได้ `duplicate` ไม่บันทึกและไม่เปิดเผยข้อมูล (rewards ตอบ 409 `id_conflict`, `ARCHITECTURE.md:298`)
- **คิวที่พักเพราะ 401 กลับมาส่งหลังเข้าสู่ระบบ:** sink ไม่เริ่มเองหลัง 401 (รอ `online` หรือรายการใหม่, `http-sink.ts:32`) จึงกำหนดว่า**หลัง login สำเร็จหน้า login ทำ full page load** (`location.replace(next)`) ไม่ใช่ `router.push`: root layout สร้าง sink ใหม่ของผู้เรียนที่เข้าสู่ระบบ อ่าน IndexedDB แล้วส่ง (กติกาเดิม "ส่งตอนเปิดแอปครั้งถัดไป", `ARCHITECTURE.md:194`) เทสต์: component test ว่า login เรียก `location.replace`, e2e ข้อ K (ตอบออฟไลน์ → session ถูกลบ → ออนไลน์ได้ 401 → เข้าสู่ระบบ → แถวถูกบันทึกโดยไม่ต้องทำอะไรเพิ่ม)

### F.3 cache ของ worker: กลไกเดียวคือ "generation"

- worker เก็บตัวเลข `generation` ไว้ใน cache ชื่อ `ezh-<v>-meta` (อยู่รอดเมื่อ worker ถูกปิดแล้วเปิดใหม่) และใส่ไว้ในชื่อ cache ของหน้า: `ezh-<v>-pages-<g>`, `ezh-<v>-rsc-<g>`
- ทุก fetch ที่ worker จับ จำ `g` ตอนเริ่ม; ตอนจะเก็บ (รวมคำตอบที่มาช้าใน `waitUntil` และ `warm`) ถ้า `g` ไม่ใช่ generation ปัจจุบัน = ไม่เก็บ คำตอบที่มาช้าของผู้เรียนเดิมจึงไม่มีทางลง cache ของรุ่นใหม่
- หน้า login (หลังสำเร็จ) และปุ่มออกจากระบบ ส่ง `postMessage({ type: "ezh-purge" })` ผ่าน `MessageChannel` แล้วรอคำตอบ: worker เพิ่ม `generation`, ลบ cache `pages-*`/`rsc-*` ทุกตัวของเวอร์ชันนี้ แล้วตอบ `done` จากนั้นหน้าจึงไปต่อ (ไม่มี worker = ไม่มี cache ให้ล้าง; รอเกิน 3 วินาที = ไปต่อ และ log) การอ่านสำเนาใช้ชื่อ cache ของ generation ปัจจุบันเท่านั้น
- เทสต์ใน `script.test.ts` ด้วย worker ปลอม: คำตอบช้าที่มาหลัง purge ไม่ถูกเก็บ; purge ระหว่าง `warm`; generation รอดการเริ่ม worker ใหม่; activate ยังลบ cache ของเวอร์ชันอื่นตามเดิม

### F.4 เหตุการณ์และสิ่งที่ผู้เรียนเห็น

| เหตุการณ์ | คิว | cache หน้า | ผู้เรียนเห็น |
|---|---|---|---|
| เข้าสู่ระบบ (ใครก็ได้) | sink ใหม่ส่ง record ของคนนี้ | purge (F.3) แล้ว full page load | หน้าที่ขอ (`next`) |
| เข้าสู่ระบบ B บนเครื่องที่มีของ A ค้าง | record ของ A อยู่ต่อ ไม่ส่ง ไม่ลบ | purge | `/settings` ของ B: "มีคำตอบของ <ชื่อ A> N รายการรอส่งในเครื่องนี้ จะส่งเมื่อ <ชื่อ A> เข้าสู่ระบบในเครื่องนี้" (ไม่มีปุ่มทิ้งของคนอื่น) |
| ออกจากระบบ (ออนไลน์) | มีของตัวเองค้าง: "มี N รายการยังไม่ได้ส่ง จะส่งเมื่อคุณเข้าสู่ระบบอีกครั้งในเครื่องนี้" แล้วเก็บไว้ | purge; ล้าง sessionStorage; `checkpoint-skipped:*` คงไว้ | `/login` ด้วย `location.replace` |
| ออกจากระบบตอนออฟไลน์ | ปุ่มปิด "ออกจากระบบต้องต่ออินเทอร์เน็ต" | ไม่แตะ | ข้อความนั้น |
| session หมด/ถูกลบ ขณะออฟไลน์ | เข้าคิวตามปกติ (ผูกกับ id ในหน้า) | หน้าที่เก็บไว้ของคนนี้ยังเปิดได้ | เรียนต่อเหมือนออฟไลน์ทุกวันนี้ |
| กลับมาออนไลน์แล้ว session หมด | 401 → พัก ไม่ทิ้ง | เปิดหน้า = 307 ไป `/login` | แถบ `UnsavedNote`: "หลุดจากระบบ เข้าสู่ระบบอีกครั้งเพื่อส่งคำตอบ N รายการ" + ลิงก์; หลัง login (full load) ส่งต่อ |
| ผู้เรียนถูกลบขณะเครื่องมีของค้าง | record ส่งไม่ได้อีก (ไม่มีใครเข้าสู่ระบบเป็นคนนั้นได้) | | ข้อความรอส่งของคนนั้นยังแสดงตามแถวบน; **เจ้าของ** (เฉพาะ `is_owner`) มีปุ่ม "ทิ้งรายการของ <ชื่อ>" สองขั้น บนการ์ดนั้น (ทางเดียวที่ทิ้งของคนอื่นได้; เจ้าของเป็นคนลบบัญชีจึงรู้ว่าส่งไม่ได้แล้ว) ไม่มี API ตรวจว่าบัญชียังอยู่ |

**กรณีที่ยากที่สุด:** A ตอบตอนออฟไลน์ คิวค้าง แล้วส่งมือถือให้ B เข้าสู่ระบบ: record มี `learner.id` ของ A; sink ของ B ไม่โหลด; แท็บค้างที่ส่งใต้ session ของ B ได้ 401 `wrong_learner` ซึ่งทุก build พักไว้; B เห็นว่ามีของ A ค้าง; เมื่อ A เข้าสู่ระบบในเครื่องนั้น คำตอบของ A ถูกส่งตามลำดับเดิมและนับวันตาม `createdAt` เดิม (`ARCHITECTURE.md:422`)

**ข้อจำกัดที่ยอมรับ (บอกเจ้าของแล้วในสรุป):** ไม่มีเน็ต = แอปตรวจ session ไม่ได้ ใครถือมือถือก็เปิดหน้าที่เก็บไว้ของผู้ที่เข้าสู่ระบบอยู่ได้ และการลบ session จากที่อื่น (`user-password`) ไม่ลบสิ่งที่เครื่องนั้นเก็บไว้จนกว่าเครื่องจะต่อเน็ต bfcache ของ Safari หลังออกจากระบบต้องตรวจบน iPhone

## G. AI

- **ยืนยันจากโค้ด:** วงเงินคิดต่อผู้เรียน (`budget.ts:35-43`) ถ้าไม่แก้ บ้านใช้ได้สองเท่าของ `AI_MONTHLY_CAP_USD` ขัดกับ L4
- **แก้:** `monthSpendMicroUsd(db, now)` รวมทุกแถว `ai_calls` ในเดือน เดือนตามเขตเวลาของ profile เจ้าของ (`is_owner`; ไม่มีเจ้าของ = Asia/Bangkok) `meteredComplete` (`ledger.ts:142`) เรียกแบบรวม; ขีดจำกัดรายชั่วโมง (`rate-limit.ts:54-60`) **คงต่อผู้เรียน** แก้ข้อความรับประกันใน `ledger.ts:5-8`: สองคนเรียกพร้อมกันได้ จึงเกินวงเงินได้ไม่เกินค่าสูงสุดของสองคำขอ (เดิมหนึ่ง)
- **ลบผู้เรียนแล้วยอดเดือนนี้ไม่หาย:** `ai_calls.user_id` เป็น nullable + `ON DELETE SET NULL` (migration: `DROP NOT NULL`, `DROP CONSTRAINT` + `ADD CONSTRAINT` ซึ่งผ่าน `migration-safety.ts:10`) ยอดรวมนับแถวเหล่านั้น แสดงเป็น "ผู้ใช้ที่ลบแล้ว"
- **หน้าตั้งค่า** (ต่อจาก `spend-summary.ts` ของ branch `feat/ai-spend-view` ซึ่งวันนี้รับ userId เดียว): เจ้าของ = ยอดรวมเทียบวงเงิน + แถวต่อคน + แถว "ทดสอบโมเดล (eval)"; ผู้เรียน = "คุณใช้ไป $x เดือนนี้" และ "วงเงินของบ้านเหลือ $y" / "ถึงวงเงินของบ้านแล้ว" ไม่เห็นยอดของคนอื่น ตัดสินที่ server จาก `is_owner`; เทสต์ว่า HTML/RSC ของหน้าผู้เรียนไม่มีชื่อหรือตัวเลขของอีกคน
- **eval:** `scripts/ai-eval.ts:38-55` บันทึกด้วย `LOCAL_USER_ID` = เจ้าของ ไม่ต้องแก้ (เปลี่ยนชื่อค่าคงที่เป็น `OWNER_USER_ID` เมื่อย้าย)

## H. ที่อื่นที่สมมติว่ามีผู้เรียนคนเดียว

| ที่ | ไฟล์:บรรทัด | ต้องเปลี่ยน |
|---|---|---|
| ผู้ใช้ปัจจุบัน + สร้างเอง | `src/lib/server/current-user.ts:1-31` | ข้อ E; คงค่าคงที่ `"local"` ในชื่อ `OWNER_USER_ID` |
| wrapper ของ API | `src/lib/server/route.ts:21,64-69` | 401 `signed_out`, ตรวจ `learner-claim`, ตัวเลือก `public: true` สำหรับ login |
| หน้าที่ catch error | ทุก `catch` ใน `src/app/**/*.tsx` (เช่น `settings/page.tsx:25-30`) | helper + ตัวตรวจ (ข้อ E) |
| header ภายใน | `src/lib/access/peer-stamp.ts:18-26` | ลบทุก `x-ezh-*` ที่ client ส่งมา |
| fixture ของเทสต์ | `src/lib/server/test-helpers.ts:10,31` | `seedLearner(db, name)` + เทสต์แยกข้อมูลทุก handler |
| วงเงิน AI | `budget.ts:2-4,35-43`, `ledger.ts:5-8,142`, `spend-summary.ts` (branch) | ข้อ G |
| เขตเวลา/วันเริ่ม | `current-user.ts:23` | profile ของผู้เรียนใหม่สร้างตอน login ครั้งแรก (ข้อ B) |
| งานเบื้องหลัง | ไม่มี cron/job (สตรีค แต้ม จุดอ่อน คำนวณต่อคำขอต่อ `user_id`) | ไม่มี |
| การยอมเช็คอินย้อนหลัง 30 วัน "เพราะมีคนเดียว" | `ARCHITECTURE.md:298` | ยังยอมรับได้ (แต่ละคนแตะเฉพาะของตัวเอง) แก้เหตุผล |
| backup | `scripts/prod/backup.sh` | ไม่ต้องแก้: ตารางใหม่ติดไปเอง; มี hash รหัส (scrypt) ไม่มี token (เก็บ SHA-256) DEPLOYMENT: เก็บไฟล์ backup เป็นข้อมูลส่วนตัว |
| restore | `scripts/prod/restore.sh:91-97` | **ใน PR เดียวกับที่สร้างตาราง `sessions` (PR 1):** หลัง restore ลบทุกแถว `sessions` ถ้าตารางมีอยู่ (ทุกเครื่องเข้าสู่ระบบใหม่); restore ไฟล์ก่อนมี login = ไม่มีรหัส → หน้า "ยังไม่ได้ตั้งบัญชี" + `prod-user-owner` |
| smoke | `scripts/prod/smoke.sh:16-21` | `/` → 307 `/login`, `/login` 200 มีชื่อแอป, `POST /api/attempts` → 401, `/api/health` 200; `SMOKE_LOGIN=1` (CI): สร้างเจ้าของทดสอบด้วย pipe, login ด้วย `curl -c`, แล้วตรวจหน้าเดิม 200 |
| access-check | `scripts/prod/access-check.sh:7` | ข้อความเท่านั้น (ตัวกรอง IP ทำงานก่อน login, `/api/health` ยังสาธารณะ) |
| e2e | `playwright.config.ts:17`, `e2e/helpers/due.ts:35` | `globalSetup` สร้างเจ้าของทดสอบ (pipe) + login + `storageState`; `due.ts` กรอง `user_id`; spec ใหม่ (ข้อ K) |
| dev และแผนที่ฟีเจอร์ | `docs/FEATURE_MAP.md:5` | `make user-owner` หนึ่งครั้งต่อฐานข้อมูล dev แล้ว login; เพิ่มแถว `/login`, ออกจากระบบ, API auth |
| เอกสาร | `CLAUDE.md:14`, `DEPLOYMENT.md:3,20-22,122,363`, `ARCHITECTURE.md:18,136,234-238,306,412` | "ผู้ใช้คนเดียว"/"ไม่มีรหัสผ่าน"/"Better Auth" → ระบบใหม่ |
| ตาราง user | `src/db/auth-schema.ts:1-2,11` | คอมเมนต์ Better Auth ออก, email nullable |

## I. หน้าจอ (ข้อความเท่านั้น, 360px, กติกา ui-v3 ที่ `src/lib/theme/ui-scan.test.ts` บังคับ: ตัวอักษร ≥ 14px, มุม 12/20px/เต็ม, บรรทัด ≥ 1.4, เป้าแตะ 44px)

**`/login`** (ไม่มีแถบเมนู, ฟอร์มเดียว)
- h1 "เข้าสู่ระบบ", บรรทัดเล็ก "English Zero to Hero"
- ช่อง "ชื่อ" (`autocomplete="username"`, `autocapitalize="off"`, `autocorrect="off"`) ช่อง "รหัสผ่าน" (`type=password`, `autocomplete="current-password"`) ปุ่ม "แสดงรหัส"/"ซ่อนรหัส"
- ปุ่มสีเน้นปุ่มเดียว "เข้าสู่ระบบ" (ระหว่างส่ง "กำลังเข้าสู่ระบบ…")
- ผิด: `role=alert` "ชื่อหรือรหัสผ่านไม่ถูกต้อง" (ล้างช่องรหัส คงชื่อ)
- 429: "พิมพ์ผิดหลายครั้ง ลองใหม่ได้ในอีก N นาที" (ปุ่มปิดจนถึงเวลา)
- ออฟไลน์: ปุ่มปิด + "เข้าสู่ระบบต้องต่ออินเทอร์เน็ต"
- ตัวอักษรเงียบ: "ลืมรหัสผ่าน: ขอให้เจ้าของเครื่องตั้งรหัสใหม่"
- มีคำตอบค้างในเครื่อง: "มีคำตอบที่ยังไม่ได้ส่งของ <ชื่อ> N รายการ จะส่งเมื่อ <ชื่อ> เข้าสู่ระบบ"

**หน้า "ยังไม่ได้ตั้งบัญชี"** (ที่ `/login` เมื่อไม่มีเจ้าของที่มีรหัส): h1 "ยังไม่ได้ตั้งบัญชี"; "เจ้าของแอปพิมพ์คำสั่งนี้บนเครื่องที่รันแอป แล้วตั้งชื่อและรหัสผ่าน:" + กล่องโค้ด `make prod-user-owner` (dev: `make user-owner`); "ข้อมูลเดิมทั้งหมดอยู่ในบัญชีนี้"; ไม่มีฟอร์ม ไม่มีข้อมูลผู้เรียน

**`/settings`** (บนสุด): การ์ด "บัญชี": "เข้าสู่ระบบในชื่อ <ชื่อ>" (+ ป้าย "เจ้าของ"), ปุ่มรอง "ออกจากระบบ" (พร้อมคำเตือนรายการค้างตาม F.4), ออฟไลน์ "ออกจากระบบต้องต่ออินเทอร์เน็ต"; การ์ด AI ตามข้อ G; การ์ดรายการรอส่งของคนอื่นตาม F.4

**ระหว่างใช้งานเมื่อได้ 401** (แถบ `UnsavedNote`): "หลุดจากระบบ เข้าสู่ระบบอีกครั้งเพื่อส่งคำตอบ N รายการ" + ลิงก์ "เข้าสู่ระบบ"

ข้อความไทยล้วน (ไม่ใช่เนื้อหาบทเรียน) ไม่มี mockup ที่เจ้าของเห็นชอบ: หน้าตาเปลี่ยนได้หลังเจ้าของเห็น

## J. Tailscale (คำแนะนำสำหรับเจ้าของ ผู้ช่วยไม่แก้ไฟล์ env)

1. **ให้มือถือของแฟนเข้าเครื่องคุณได้** (ทางเลือกและสิ่งที่แต่ละทางเปิดให้ อยู่ในสรุปด้านบน) แนะนำ (ข) แชร์เฉพาะเครื่องที่รันแอปให้บัญชี Tailscale ของแฟน (หน้า admin ของ Tailscale ที่เครื่องนั้น) **ยังไม่ได้ตรวจ:** ชื่อเมนู, ที่อยู่ `*.ts.net` ใช้ได้จากบัญชีของเขาหรือไม่ (ผู้ช่วยไม่มี Tailscale ให้ลอง) ดูเอกสารของ Tailscale เรื่อง sharing
2. **หาเลขเครื่องของแฟน:** ให้แฟนเปิดที่อยู่ของแอปบนมือถือ ถ้าตั้ง `ALLOWED_IPS` ไว้ เขาจะเห็นหน้า "อุปกรณ์นี้ไม่ได้รับอนุญาตให้ใช้แอป" พร้อมเลข (`guard.ts:44-46`) หรือดู `tailscale status` (ทาง (ข) เลขอาจไม่อยู่ในรายการ ใช้เลขจากหน้านั้น) **เลขนี้คือหลักฐาน:** ต้องเป็นเลขของมือถือแฟน ถ้าไม่ใช่ (เช่น เลขของเครื่องคุณ) อย่าเพิ่ม ส่งผลให้ผู้ช่วย
3. **แก้บรรทัดเดียวใน `.env.prod`:** เพิ่มเลขต่อท้าย คั่นด้วยจุลภาค เช่น จาก `ALLOWED_IPS=100.101.102.103` เป็น `ALLOWED_IPS=100.101.102.103, 100.88.5.7` (ถ้าหน้าปฏิเสธแสดงเลขขึ้นต้น `fd7a:` เพิ่มด้วย, `DEPLOYMENT.md:126`) แล้ว `make prod-up` (ข้อมูลไม่หาย, `DEPLOYMENT.md:133`) ค่านี้ส่งถึงแอปจาก `docker-compose.prod.yml` (`ALLOWED_IPS: ${ALLOWED_IPS:-}`) `make prod-status` ตรวจว่าตัวกรองทำงาน
4. `ALLOWED_IPS` ว่าง: ไม่ต้องแก้ แต่ทุกเครื่องใน tailnet ถึงหน้า login ได้ แนะนำให้ตั้งตามข้อ 3
5. แฟนเปิดแอปใน Safari → เข้าสู่ระบบ → แชร์ → เพิ่มไปยังหน้าจอโฮม → เปิดจากหน้าจอโฮม → เข้าสู่ระบบอีกครั้งถ้าถูกถาม

## K. แผนการทดสอบ

**unit (`make test-unit`)**: hash/verify, รูปแบบที่เก็บ, NFKC ของรหัส; ชื่อ (สระอำสองแบบได้ key เดียว, ตัวใหญ่, ช่องว่าง, อักขระควบคุม, key ชน); กติการหัส; throttle (เวลาปลอม: ครั้งที่ 6 ได้ 429 โดยไม่เรียก scrypt, พ้นหน้าต่างแล้วได้คืน, ชื่ออื่น/IP อื่นไม่กระทบ); คิว scrypt (ทีละหนึ่ง, เกิน 8 ได้ 503); `public-paths` และ `proxy()` ทุกกิ่ง + ตัวตรวจทุก page/route; peer-stamp ลบ `x-ezh-*` ทุกตัว; helper ของหน้า + ตัวตรวจ `catch`; cookie attributes ต่อชนิดคำขอ; `next` ที่ปลอดภัย; คิว: record มี learner, record เก่าเป็นของ `local`, sink กรองตามผู้เรียน, 401 `wrong_learner` พัก, `clearLearner`; worker: generation (F.3); ห้าม `fetch("/api` นอก helper; หน้าตั้งค่าของผู้เรียนไม่มีข้อมูลคนอื่น

**integration (Postgres จริง)**: migration บนฐานข้อมูลใหม่และที่มีข้อมูล `local` (แถว/checksum ไม่เปลี่ยน); `getCurrentUserId()` กับ cookie ดี/ปลอม/หมดอายุ/ถูกลบ; login (สร้าง profile ครั้งแรกเท่านั้น, `start_date` = วันนี้), logout, ต่ออายุ, `user-password` ลบทุก session; คำสั่งบัญชีทุกตัว (stdin ปลอม) รวม `user-remove` ลบครบและปฏิเสธเจ้าของ, `user-add` ก่อนมีเจ้าของถูกปฏิเสธ, `user-owner` บนฐานข้อมูลใหม่และที่มี `local`; **แยกข้อมูล:** ทุก handler (attempts, reviews, complete ×4, bonus, rewards ×3, accent, AI ×2) ด้วยสองคน; วงเงินรวม/ขีดจำกัดต่อคน; `ai_calls` หลังลบผู้เรียน; restore ล้าง `sessions`

**prod scripts**: `tty.test.ts`, `prod-scripts.test.ts` สำหรับ target ใหม่, CI job `prod-image`: `make ci-user-owner` ด้วย pipe แล้ว `smoke.sh` แบบ `SMOKE_LOGIN=1`; spike ของข้อ E บันทึกผลในแผนนี้

**e2e (production build, 360px)**: `globalSetup` login + `storageState` ให้ spec เดิม; `login.spec.ts`: ไม่มี cookie → `/` ไป `/login`, รหัสผิด, ถูก → หน้าแรก, ออกจากระบบ → `/login` และปุ่มย้อนกลับไม่แสดงหน้าเดิม, POST API ไม่มี cookie = 401; `two-learners.spec.ts`: B เห็นวันที่ 1 ของตัวเอง ไม่เห็นสตรีค/แต้มของ A; `offline.spec.ts` (worker เปิด): (1) A ตอบออฟไลน์ → ออนไลน์ → ออกจากระบบ (ยืนยันรายการค้าง) → B เข้าสู่ระบบ → แถวไม่ถูกบันทึกให้ B และ B เห็นข้อความรายการของ A → A เข้าสู่ระบบ → แถวถูกบันทึกให้ A; (2) session ถูกลบระหว่างออฟไลน์ → ออนไลน์ได้ 401 → login → แถวถูกบันทึกโดยไม่ต้องทำอะไรเพิ่ม; (3) หน้าที่ A เปิดไว้ไม่ถูกแสดงให้ B ตอนออฟไลน์

**ตรวจได้บน iPhone จริงเท่านั้น (เช็คลิสต์ใน DEPLOYMENT):** เข้าสู่ระบบใน Safari และในแอปที่ติดตั้ง (ต้องเข้าแยกไหม); ยังเข้าอยู่หลัง 8 วันที่ไม่ได้เปิดและหลังรีสตาร์ท; cookie `Secure` ผ่าน `tailscale serve`; ชื่อไทยจากแป้นไทยเข้าได้; Keychain เติมรหัส; ออกจากระบบแล้วย้อนกลับ/สลับแอปไม่แสดงหน้าเก่า; ออฟไลน์ → ตอบ → ออนไลน์ → ส่งครบ; มือถือของแฟนผ่านทาง Tailscale ที่เลือก

## L. ลำดับ PR (6 PR หลังแผนนี้; ทุก PR ปลอดภัยบน main)

| PR | ขอบเขต | ไฟล์หลัก | เทสต์ | เจ้าของเห็นอะไรหลัง merge |
|---|---|---|---|---|
| 1 ✅ | **spike** (ข้อ E, ทำก่อนและบันทึกผล; ผล: กิ่ง 1) + schema/migration (ข้อ B) + แกน auth ที่ยังไม่มีใครเรียก (password, name, session store, throttle, คิว scrypt, `NotSignedInError`) + peer-stamp ลบ `x-ezh-*` + `restore.sh` ล้าง `sessions` | `src/db/auth-schema.ts`, `schema.ts`, `migrations/0014_login.sql`, `src/lib/auth/*`, `src/db/queries/auth.ts`, `peer-stamp.ts`, `restore.sh`, ESLint rule | migration int, unit/int ของ auth, `peer-stamp.test.ts`, `prod-scripts.test.ts` (restore) | ไม่มีอะไรเปลี่ยน |
| 2 ✅ | คำสั่ง `user-owner`, `user-password`, `user-list` | `scripts/users.ts`, `Makefile`, `Dockerfile` (`users.mjs`), `DEPLOYMENT.md` | int (stdin ปลอม), `tty.test.ts`, `prod-scripts.test.ts` | ตั้งชื่อ/รหัสของตัวเองได้ (`make prod-user-owner`) แอปยังเปิดเหมือนเดิม |
| 3 ✅ | ผูกคิวกับผู้เรียน + generation ของ worker + `learner-claim` (ยังมีแค่ `local`) | `queue-store.ts`, `idb-store.ts`, `http-sink.ts`, `OfflineQueue.tsx`, `PendingQueueCard.tsx`, `route-client.ts`, `AccentPicker.tsx`, `src/lib/sw/*`, `src/app/layout.tsx`, `route.ts` | unit คิว/worker, `http-sink.persist.test.ts`, `script.test.ts`, ตัวตรวจ `fetch` | ไม่มี |
| 4 | **บังคับ login**: `/login` + หน้า "ยังไม่ได้ตั้งบัญชี", `/api/auth/login`/`logout`, ด่านใน proxy ตามกิ่งของ spike, `getCurrentUserId()` จาก cookie, helper ของหน้า + ตัวตรวจ, ชื่อ/ออกจากระบบใน `/settings`, smoke, e2e setup + `login.spec.ts` + offline (2) | `src/proxy.ts`, `public-paths.ts`, `current-user.ts`, `route.ts`, `page-errors.ts`, `src/app/**` (catch), `src/app/login/*`, `src/app/api/auth/*`, settings, `smoke.sh`, `playwright.config.ts`, `e2e/*`, `Makefile` (ci/e2e สร้างบัญชีทดสอบ), `FEATURE_MAP.md`, `ARCHITECTURE.md` | `proxy.auth.test.ts`, `page-errors.test.ts`, int, e2e ทั้งชุด, CI `prod-image` | **ต้องเข้าสู่ระบบ** (ถ้ายังไม่ได้ทำ PR 2: หน้าบอกคำสั่ง) ข้อมูลเดิมครบ |
| 5 ✅ | วงเงิน AI ของบ้าน + ยอดต่อคน + `ai_calls` SET NULL (หลัง `feat/ai-spend-view` merge) | `budget.ts`, `ledger.ts`, `spend-summary.ts`, `AiSpendBlock.tsx`, settings, `migrations/0015_*`, `ai-plan.md` | int (สองคน, ลบผู้เรียน), component | ยอด AI ต่อคน (ตอนนี้มีคนเดียว) |
| 6 | `user-add`, `user-remove` (profile ตอน login ครั้งแรก) + e2e สองคน + offline (1)(3) + DEPLOYMENT ส่วนเพิ่มผู้เรียน/Tailscale + PLAN | `scripts/users.ts`, `Makefile`, route login, `e2e/two-learners.spec.ts`, `offline.spec.ts`, `due.ts`, `DEPLOYMENT.md`, `PLAN.md` | int, e2e, `prod-scripts.test.ts` | สร้างบัญชีของแฟนได้ |

**ความปลอดภัยของลำดับ:** บังคับ login (4) มาหลังคำสั่งตั้งรหัส (2) และหลังคิว/cache แยกผู้เรียน (3); สร้างคนที่สอง (6) มาหลังทุกอย่างที่แยกข้อมูล (3, 4, 5) จึงไม่มีช่วงที่มีสองคนแต่คิว/cache/วงเงินยังเป็นของคนเดียว

**ถอยกลับ (พูดตรงๆ):** ก่อน PR 6 (มีผู้เรียนคนเดียว) revert PR 4 ได้ แอปกลับเป็นแบบไม่มี login ข้อมูลไม่เปลี่ยน **หลังมีบัญชีที่สองแล้ว revert การบังคับ login ไม่ปลอดภัย:** `getCurrentUserId()` เดิมคืน `local` ให้ทุกคน แฟนจะเห็นและเขียนข้อมูลของเจ้าของ และคิวของแฟนจะถูกบันทึกเป็นของเจ้าของ ทางที่ปลอดภัยคือแก้ต่อไปข้างหน้า หรือกู้ backup ที่ `make prod-update` ทำก่อนอัปเดต (`make prod-restore`, ย้อนข้อมูลของทุกคนไปเวลานั้น) และระหว่างนั้นปิดการเข้าถึงของแฟนด้วยการเอาเลขของเขาออกจาก `ALLOWED_IPS`

### L.1 PR 1 ทำแล้ว (branch `feat/login-core`, 2026-12-14)

สิ่งที่มี: spike (ข้างบน, กิ่ง 1), migration `0014_login.sql`, `src/lib/auth/*` + `src/db/queries/auth.ts` (ยังไม่มีใครเรียก), ESLint ห้าม import `userPassword`, `peer-stamp.ts` ลบทุก `x-ezh-*`, `restore.sh` ลบทุก session (`scripts/prod/restore-clear-sessions.sql`) รายละเอียดของแกน: `docs/ARCHITECTURE.md` หัวข้อ 4.1

สิ่งที่ตัดสินระหว่างทำ (ไม่ได้อยู่ในแผนเดิม):
1. **constraint เพิ่มในฐานข้อมูล** (ให้เครื่องกันความผิดพลาด): `sessions.id ~ '^[0-9a-f]{64}$'` (token ดิบเก็บผิดที่ไม่ได้), `user_password.hash LIKE 'scrypt$%'`, `login_name` กับ `login_key` NULL พร้อมกันหรือมีค่าพร้อมกัน
2. **`attemptLogin` (`src/lib/auth/login.ts`)** ลำดับ throttle → หาชื่อ → scrypt หนึ่งครั้ง → session มีใน PR 1 เพื่อพิสูจน์ด้วยเทสต์ว่า throttle มาก่อน scrypt และชื่อที่ไม่มีรัน dummy; การสร้าง profile ตอน login ครั้งแรกยังไม่ทำ (PR 6) `AuthBusyError` จากคิวไม่นับเป็นการพิมพ์ผิด
3. **throttle:** **ต่อ IP มีการลองที่กำลังทำอยู่ (ผ่าน throttle แล้ว ยังไม่ได้คำตอบ) ได้ไม่เกิน 2** (`maxInFlightPerIp`, ตรวจก่อนหาชื่อและก่อนเข้าคิว ครั้งที่ 3 ได้ `AuthBusyError` ทันที ไม่ใช้ที่ในคิวของเครื่องอื่น และไม่นับเป็นการพิมพ์ผิด) เครื่องเดียวจึงทำให้คิว scrypt (1 + 8) เต็มเองไม่ได้ ที่ยังเกิดได้: ≥ 5 เครื่องที่ผ่านตัวกรอง IP พร้อมกัน (ข้อ D) **การตรวจกับการนับไม่ได้เป็นขั้นเดียว** (check แล้วค่อย fail หลัง scrypt) จึงเดาได้มากสุด 5 + 2 − 1 = **6 ครั้งต่อคู่ต่อหน้าต่าง 15 นาที** ไม่ใช่ 5 (ขอบเขตนี้มาจากเพดาน 2 ต่อ IP); login สำเร็จล้างตัวนับของคู่ (IP, key) นั้น; เต็ม 1000 คู่: ทิ้งคู่ที่หมดอายุก่อน แล้วคู่ที่ไม่ถูกบล็อกที่เก่าที่สุด คู่ที่ถูกบล็อกถูกทิ้งเมื่อทุกคู่ถูกบล็อกเท่านั้น (ผู้โจมตีที่อยากล้างตัวนับของตัวเองต้องสร้าง ~1000 คู่ที่ถูกบล็อก ซึ่งแต่ละครั้งผ่านคิว scrypt)
4. **error ของฐานข้อมูล:** error ของ Drizzle ใส่ parameter ของ query ในข้อความ (session id, hash) แกน auth จึงแปลงทุก error เป็น `AuthStoreError` (ป้าย + รหัส Postgres, ไม่มี `cause`)
5. **ชื่อ:** ปฏิเสธอักขระ `Cf` (เช่น zero-width space, ตัวกลับทิศ) ด้วย นอกจาก `Cc` เพื่อไม่ให้มีสองชื่อที่ตาเห็นเหมือนกันแต่ key ต่างกัน
6. **`DUMMY_HASH` เป็นค่าคงที่ในโค้ด** (สร้างครั้งเดียวจาก 32 byte สุ่มที่ทิ้งไปแล้ว) ไม่คำนวณตอนเริ่ม จึงไม่มีครั้งแรกที่ช้ากว่าปกติ
7. **ESLint:** `src/db/queries/srs.ts` มี block ของตัวเอง (import ตาราง srs ได้ แต่ห้าม `userPassword`) และ `src/lib/srs/eslint-rules.test.ts` ตรึงทั้งสองรายการยกเว้น **lint ไม่ครอบคลุม:** การเข้าถึงผ่าน `db.query.userPassword` (relational query ของ Drizzle ที่ `getDb()` ได้จาก `import * as schema`) และ SQL ดิบ ที่เขียนชื่อตาราง `user_password` เอง ไม่ต้อง import ตาราง จึงไม่ถูกจับ ต้องอาศัย review
10. **รหัสผ่านยาวสุด 1024 code point (หลัง NFKC)** ใน `hashPassword`/`checkPassword` เอง ไม่ขึ้นกับ route: ตั้งรหัสยาวกว่า = `PasswordTooLongError`; ตรวจรหัสยาวกว่า = ผิด หลัง scrypt หนึ่งครั้งกับ dummy (input เกิน 4096 หน่วย UTF-16 ถือว่ายาวเกินโดยไม่ทำ NFKC)
11. **hash ที่เก็บ:** รับเฉพาะพารามิเตอร์ไม่เกินของวันนี้ (log2 N 10–17, r 1–8, p = 1, salt/hash 16–64 byte) ค่าที่เก็บจึงขอหน่วยความจำได้ไม่เกิน 256 MiB ต่อครั้ง hash ที่อ่านไม่ได้ของชื่อที่มีจริง = ผิด หลัง scrypt หนึ่งครั้งกับ dummy (เวลาเท่ากัน) ไม่ throw และ `attemptLogin` คืน `storedHashUnreadable: true` ให้ route (PR 4) log หนึ่งบรรทัด "stored hash unreadable" โดยไม่มีชื่อ เจ้าของแก้ด้วย `user-password`
12. **`createSession` สร้าง session ให้เฉพาะผู้เรียนที่มีแถว `user_password`** (ตรวจใน INSERT ... SELECT เดียวกัน) ไม่มี = `NoPasswordError` ไม่เขียนอะไร
13. **ชื่อ:** `displayName` และ `loginKey` ปฏิเสธอักขระชุดเดียวกัน: `Cc`, `Cf`, `\p{Default_Ignorable_Code_Point}` (variation selector, U+115F/U+1160/U+3164/U+FFA0 ...) และ U+2800 (ช่องว่างจะถูกรวมเป็นหนึ่ง ไม่ถูกปฏิเสธ) ชื่อแบบนี้ที่หน้า login = ผิด หลัง scrypt dummy โดยไม่อ่านฐานข้อมูล
8. **ไม่อยู่ใน PR 1:** กติการหัส (ข้อ C: ≥ 8, ไม่เท่าชื่อ, รายการรหัสที่พบบ่อย) ไปอยู่กับคำสั่งใน PR 2
9. **DEPLOYMENT.md ไม่แก้:** restore ลบ session แต่ยังไม่มี session จนถึง PR 4 เจ้าของจึงไม่เห็นอะไรต่าง เขียนพร้อม PR 4 ("หลัง restore ทุกเครื่องต้องเข้าสู่ระบบใหม่")

### L.2 PR 2 ทำแล้ว (branch `feat/login-commands`, 2026-12-14)

สิ่งที่มี: `scripts/users.ts` (ตัวเรียก) + `src/lib/auth/user-commands.ts` (คำสั่งทั้งสาม), `terminal.ts` (พิมพ์รหัสแบบซ่อน, pipe gate, คืนสภาพ terminal), `password-rules.ts`; `setOwnerAccount`/`listAccounts` ใน `accounts.ts`; dev `make user-owner|user-password|user-list`, prod `make prod-user-*` ผ่าน `scripts/prod/users.sh`; `users.mjs` ใน image; คู่มือเจ้าของ `docs/DEPLOYMENT.md` 5.2

สิ่งที่ตัดสินระหว่างทำ:
1. **ช่องทาง pipe (ข้อ C "ไม่มี terminal") แคบกว่าแผนเดิม:** อ่านคำตอบจาก pipe ได้เฉพาะเมื่อ `CI=true` **และ** ชื่อฐานข้อมูลใน `DATABASE_URL` ลงท้าย `_ci`, `_e2e` หรือ `_test` (`pipeInputAllowed`) ไม่งั้นปฏิเสธก่อนต่อฐานข้อมูล ทำไมแตะ production ไม่ได้: image ของ production ไม่ตั้ง `CI` (stage `prod` ของ Dockerfile ไม่สืบ `ENV CI=true` ของ stage `base`), service `migrate` ไม่มี `CI` (เทสต์), `scripts/prod/users.sh` ใส่ `-e CI=true` เฉพาะเมื่อ `MAKE_PREFIX=ci` (= `make ci-user-owner`) และปฏิเสธ pipe ของ prod/stage ก่อนเรียก docker, และต่อให้มี `CI=true` ชื่อฐานข้อมูลจริง `english_zero_to_hero` ไม่ผ่านข้อสอง dev (`_dev`) ก็ไม่ผ่าน: dev ต้องพิมพ์ใน terminal เหมือน prod ในโหมด pipe ทุกคำถาม (ชื่อ, รหัส, รหัสซ้ำ) เป็นหนึ่งบรรทัด `ezh_e2e` ยังไม่ได้ `CI=true` จาก users.sh: PR 4 เพิ่มเมื่อ e2e ต้องสร้างเจ้าของ
2. **argv:** รับเฉพาะชื่อคำสั่งหนึ่งตัว (`owner|password|list`) อย่างอื่น = exit 2 โดยไม่อ่าน stdin `scripts/users.test.ts` ตรึงว่าไฟล์ของคำสั่งอ่าน env ได้แค่ `DATABASE_URL`, `CI` ไม่อ่านไฟล์ และ `process.argv` ใช้ที่เดียว
3. **raw mode เปิดก่อนพิมพ์ข้อความถาม** (ตัวที่พิมพ์หลังเห็นข้อความถามจึงไม่ถูก echo) ปิดในทุกทางออก: Enter, Ctrl-C (`\x03`, exit 130), Ctrl-D บนบรรทัดว่าง, stdin จบ, และ `exit`/SIGINT/SIGTERM/SIGHUP (`installTerminalRestore`) ไม่ echo ไม่มีดอกจัน, Backspace/Ctrl-U แก้ได้, ลูกศรและ escape sequence ถูกทิ้ง, ตัวอักษรไทยที่ถูกตัดกลาง chunk ถอดถูก, เก็บไม่เกิน 1025 code point
4. **user-owner ไม่เขียนอะไรจนถึงขั้นสุดท้าย:** ถามชื่อ (ตรวจชื่อชนก่อนถามรหัส) → รหัสสองครั้ง → `ensureLocalUser` → ธุรกรรมเดียว (ชื่อ + `is_owner` + รหัส + ลบ session) ยกเลิกหรือพิมพ์ผิด 3 ครั้ง = ฐานข้อมูลไม่เปลี่ยนเลย (ไม่สร้างแถว `local` ด้วย) รันซ้ำ: Enter = ชื่อเดิม
5. **กติการหัส:** ≥ 8 code point หลัง NFKC, ≤ 1024 (`MAX_PASSWORD_CODE_POINTS` ของ PR 1 ไม่มีตัวเลขที่สอง), ไม่ใช่ช่องว่างล้วน, ไม่เท่าชื่อ (เทียบแบบ `loginKey`), ไม่อยู่ใน `COMMON_PASSWORDS` (36 ตัว) พิมพ์ผิด 3 ครั้งหยุด
6. **ข้อความ error:** `describeError` ไม่พิมพ์ข้อความของ error จากฐานข้อมูลเลย (มี parameter): ต่อไม่ได้ = "เชื่อมต่อฐานข้อมูลไม่ได้ (code)", error ของ auth store = ป้าย + รหัส Postgres, อย่างอื่น = ชื่อ class
7. **`user-list` ใช้ล่าสุด** = `max(sessions.last_seen_at)` ซึ่งขยับวันละครั้ง (ข้อ D) แสดงเป็นเวลาไทย; session ที่นับคือที่ยังไม่หมดอายุ
8. **prod ใช้ `exec $COMPOSE_CMD run --rm --no-deps migrate node users.mjs <cmd>` ไม่มี `-T`** เป็นข้อยกเว้นเดียวของตัวตรวจ "ทุก exec/run ต้องได้ stdin" ใน `tty.test.ts` (ตรึงไว้ทั้งบรรทัด) และเทสต์ใต้ pseudo-terminal ว่า compose ได้ terminal และอยู่ใน foreground group; `list` ใช้ `-T < /dev/null`
9. **รอบตรวจ (2026-12-14):** (ก) ตัวแก้บรรทัดเดียวใน raw mode ใช้ทั้งชื่อ (echo เอง, วาดบรรทัดใหม่หลังลบ) และรหัส (ไม่ echo) จึงไม่ขึ้นกับ IUTF8 ของ pty; Backspace ลบทั้ง grapheme cluster (`Intl.Segmenter`, มีใน Node 26); Tab, ปุ่มควบคุม, escape sequence (ลูกศร), Ctrl-D หลังมีข้อความ และความยาวเกิน (รหัส 1024, คำตอบที่เห็น 200 code point) **ไม่ถูกทิ้งเงียบๆ หรือตัด** แต่ Enter ปฏิเสธทั้งบรรทัด (`InputRefused` "รหัสผ่านมีอักขระที่พิมพ์ไม่ได้ ลองใหม่") นับเป็นหนึ่งครั้งที่ผิด ESC ตัวเดียวไม่กลืน Enter/Ctrl-C ที่ตามมา (ข) `displayName`/`loginKey` ปฏิเสธ U+FFFD (ไบต์ที่ถอดรหัสไม่ได้) (ค) `user-owner` ปฏิเสธก่อนถามอะไรเมื่อมีเจ้าของคนอื่นอยู่แล้ว และ 23505 จาก index `user_one_owner` = `OwnerTakenError` (ง) `describeError`: 42P01/42703 = "ฐานข้อมูลยังไม่ได้อัปเดต ... make prod-update (dev: make db-migrate)", 23505/23503/23514/40001/40P01 มีข้อความไทย, ต่อไม่ได้ = "เปิดแอปก่อนด้วย make prod-up" (จ) `users.sh` ใช้ `--no-deps` (แบบ `pre-update.sh`/`restore.sh`) และตรวจ `ps --status running -q postgres` ก่อน: stack ปิดอยู่ = "แอปไม่ได้เปิดอยู่ ... make prod-up" ไม่เริ่มฐานข้อมูลเอง (ฉ) เทสต์ใต้ pty: Ctrl-C และ SIGTERM ขณะถามรหัส = terminal กลับปกติ (echo, icanon) ไม่มีอะไรถูกเขียน

### L.3 PR 3 ทำแล้ว (branch `feat/login-offline`, 2026-12-14)

สิ่งที่มี: record ของคิวมี `learner: { id, name }`, sink ส่ง/อ่านกลับเฉพาะของผู้เรียนของหน้า นับของคนอื่นใน `getState().others` และการ์ด "รายการที่รอส่ง" บอกตามข้อ F.4, `QueueStore.clear()` → `clearLearner(id)`, header `learner-claim` ผ่าน helper เดียว `apiFetch` (`src/lib/api-client/`) + ตัวตรวจ `fetch` (`fetch-guard.test.ts`), `runJsonRoute` ตอบ 401 `wrong_learner`, generation ของ worker + `purgePageCaches()` (`src/lib/sw/purge.ts`, ยังไม่มีใครเรียก: PR 4) รายละเอียด: `docs/ARCHITECTURE.md` 3.2 และ 5.1 "กติกาของคิว offline"

สิ่งที่ตัดสินระหว่างทำ / ที่แผนเขียนไม่ตรง:
1. **ไม่มี claim = ยอมรับใน PR 3 เท่านั้น (ข้อ F.2 เขียนว่า 401) ตัดสินแล้ว (review 2026-12-14): PR 4 (บังคับ login) เปลี่ยนให้ไม่มี claim = 401 `wrong_learner` ทุก route ที่ผ่าน wrapper** เพราะ sink ของหน้าเก่าพักเมื่อได้ 401 และเก็บรายการไว้ (ไม่ทิ้ง) รายการเหล่านั้นอยู่ใน IndexedDB และถูกส่งพร้อม claim เมื่อหน้าโหลด build ใหม่ PR 4 ต้องแก้เทสต์ `route.test.ts` ที่ตรึงกติกาปัจจุบัน และให้ e2e/`smoke.sh` ส่ง claim (หรือคาด 401) **id ของเจ้าของคง `local` หลังมี login:** แผนข้อ 0 L6 และข้อ B ("แถว `local` ... กลายเป็นเจ้าของเมื่อเจ้าของรัน `user-owner`"), migration `src/db/migrations/0014_login.sql:2-3,23` (เพิ่มคอลัมน์เท่านั้น ไม่เขียนแถวเดิม `local` ได้ `is_owner = false`) และ PR 2 (`src/lib/auth/user-commands.ts:98-104` ใน branch `feat/login-commands`: `user-owner` ตั้งชื่อ/รหัส/`is_owner` ให้ `LOCAL_USER_ID` ด้วย `ensureLocalUser` + `setOwnerAccount`) จึง record เก่าที่ไม่มี `learner` (= `local`) และ record ที่มี `learner.id = "local"` ตรงกับ session ของเจ้าของหลัง login ต่อไป เหตุผลที่ PR 3 ยังยอมรับ: (ก) หน้าของ build ก่อน PR 3 ที่ iPhone เปิดค้างไว้ข้าม deploy ไม่ส่ง claim ถ้าตอบ 401 คิวของหน้านั้นพักจนกว่าจะโหลดหน้าใหม่ และ AI/สำเนียงในหน้านั้นใช้ไม่ได้ ขัดกับ "หลัง PR 3 ไม่มีอะไรเปลี่ยน" (ข) e2e (`api.post(...)` หลายที่) และ `curl` ไม่ส่ง claim (ค) ข้อ N.1 ของแผนเองสมมติว่าหน้าเก่าที่ไม่มี claim ยังส่งได้ ปลอดภัยเพราะยังมีผู้เรียนคนเดียว
2. **ไม่ขึ้น version ของ IndexedDB** (คง 1): `learner` อยู่ใน record ไม่ใช่ใน schema จึงไม่ต้อง upgrade และไม่มีอะไรหายระหว่าง upgrade ได้ ถ้าขึ้น version หน้าของ build ก่อนหน้าที่ยังเปิดอยู่จะเปิดคิวไม่ได้ (`VersionError` เพราะขอ version ต่ำกว่า: คิวเหลือแค่ในหน่วยความจำ) และการ revert PR นี้จะเปิดฐานข้อมูลไม่ได้อีกเลย record เดิมไม่ถูกเขียนทับ (ไม่เติม `learner`) กฎ "ไม่มี `learner` = ของ `local`" อยู่ที่ฟังก์ชันเดียว `recordOwner` (`src/lib/api-client/learner.ts`) ที่ sink และ `clearLearner` ใช้; `learner` ที่อ่านไม่ได้ = ไม่ใช่ของใคร (ไม่ส่ง ไม่ลบ ไม่นับ, log)
3. **ข้อ F.2 "ของคนอื่น ... ไม่นับ" กับข้อ F.4 "B เห็นว่ามีของ A N รายการ"**: ทำเป็นไม่นับใน `pending` (ของตัวเอง) แต่นับแยกใน `others` ข้อความในการ์ด: "มีคำตอบของ <ชื่อ> N รายการรอส่งในเครื่องนี้ จะส่งเมื่อ <ชื่อ> เข้าสู่ระบบในเครื่องนี้" ปุ่มทิ้งของคนอื่นสำหรับเจ้าของ (แถวสุดท้ายของ F.4): ทำแล้วใน PR 6 (L.6.3)
4. **ชื่อของ `local` ก่อนมี login:** `LOCAL_LEARNER = { id: "local", name: "เจ้าของแอป" }` (layout ต้องไม่เรียกฐานข้อมูล: `/~offline` ใช้ layout เดียวกัน) record ที่ไม่มี `learner` ใช้ชื่อนี้เวลาแสดงให้คนอื่น เจ้าของเปลี่ยนคำได้
5. **ผูกผู้เรียนก่อนหน้า render:** `<OfflineQueue learner>` ห่อ `{children}` ใน root layout และผูกตอน render (parent render ก่อนลูกเสมอ) แทนการวางเป็นพี่น้องหลังหน้า เพราะหลาย component เรียก `getSyncSink()` ตอน render ครั้งแรก (`useState(getSyncSink)`) ยังไม่ผูก = `local`; PR 4 ควรพิจารณาให้ "ยังไม่ผูก" = `null`
6. **ตัวตรวจ `fetch` เข้มกว่าแผน:** ห้ามเรียก global `fetch(` (และ `globalThis/window/self.fetch`) ทุกไฟล์ใน `src/` ที่ไม่ใช่เทสต์ ไม่ใช่แค่ `fetch("/api`/`fetch(API_` เพราะ `route-client.ts` และ `guess-request.ts` ส่ง URL เป็นตัวแปร ข้อยกเว้น: `api-client/api-fetch.ts` (ตัว helper) และ `sw/worker.ts` (มีแค่ type ของ scope; worker ไม่จับ `/api/`) **พบเพิ่ม:** `src/components/rewards/guess-request.ts` (`POST /api/rewards/guess`) เป็น fetch ของหน้าที่แผนไม่ได้ระบุ ย้ายไปใช้ `apiFetch` แล้ว ตัวตรวจไม่จับการส่ง `fetch` เป็นค่า (เช่น `const f = fetch`)
7. **ลำดับใน `runJsonRoute`:** เทียบ claim หลังตรวจ body (body ผิด = 400 โดยไม่แตะฐานข้อมูลเหมือนเดิม) ผล: batch ที่ body ผิดของอีกคนได้ 400 และถูกทิ้ง ซึ่งก็ถูกทิ้งอยู่แล้วถ้าส่งใต้ session ของเจ้าของ
8. **generation:** หลังเขียนสำเนา ถ้า generation เปลี่ยนระหว่างนั้น ลบ cache นั้นทั้งก้อน (ปิดช่องระหว่างเช็กกับเขียน); **purge เขียนเลขใหม่ลง meta ก่อน แล้วจึงลบ cache** (worker ถูกหยุดกลางการลบ = เริ่มใหม่ด้วยเลขใหม่ ไม่อ่าน cache ที่เหลือ) **เขียนเลขไม่ได้ = purge ล้ม** (ไม่เปลี่ยนอะไร ตอบ `"failed"`); การอ่าน generation ครั้งแรกหลัง worker เริ่ม (และ activate) ลบ `pages-*`/`rsc-*` ที่ไม่ใช่ generation ปัจจุบัน **หน้าเมื่อ purge ไม่สำเร็จ** (`purgePageCaches()`): worker ตอบ `failed`, ไม่ตอบใน 3 วินาที (worker รุ่นเก่า) หรือส่งไม่ได้ = หน้าทำแบบ kill switch เอง: unregister worker และลบทุก cache `ezh-*` แล้วคืน `"cleared-by-page"` (โหลดหน้าถัดไปลงทะเบียน worker ใหม่); ล้างไม่ได้อีก = `"not-purged"` **PR 4: login/logout ไปต่อได้เฉพาะเมื่อได้ `done`, `no-worker` หรือ `cleared-by-page` ถ้าได้ `not-purged` ต้องไม่ไปหน้าถัดไปและไม่แสดงสถานะเครื่องของผู้เรียนอื่น** (หน้า login แสดงว่าล้างข้อมูลในเครื่องไม่ได้ ให้ลองใหม่) ความเสี่ยงที่เหลือ: worker เก่าที่ถูก unregister แต่ยังคุมหน้าอยู่อาจเขียนคำตอบที่มาช้าลง cache ชื่อเดิมหลังหน้าลบไปแล้ว (ต้องตรวจใน PR 4 ด้วย e2e)
11. **review รอบแรก (2026-12-14):** เจ้าของ record ตัดสินจาก `learner.id` อย่างเดียว (ชื่อไม่มี/ไม่ใช่ข้อความ = `""` การ์ดใช้คำว่า "ผู้เรียนอีกคน"); record ที่ไม่มีใครส่ง (learner อ่านไม่ได้ หรือเป็นของผู้เรียนนี้แต่ build นี้อ่านไม่ได้) **ถูกนับ** (`getState().unreadable`) และการ์ดแสดงบรรทัดเงียบ "มี N รายการที่อ่านไม่ได้ในเครื่องนี้ เก็บไว้ในเครื่องนี้ และจะไม่ถูกส่ง" คิวที่ไม่มีวันหมดจึงไม่หายไปจากสายตา; `others`/`unreadable` นับใหม่เมื่อการ์ดเปิด (`refreshWaiting()`), หลังคิวว่างทุกครั้ง และหลังทิ้ง; 401 `wrong_learner` ตั้ง `getState().wrongLearner` และการ์ดบอก "คำตอบที่รอส่งเป็นของผู้เรียนอีกคน เก็บไว้ในเครื่องนี้ และจะส่งเมื่อคนนั้นเข้าสู่ระบบในเครื่องนี้" (หายเมื่อมีคำขอที่สำเร็จ); ตัวตรวจ `fetch` จับการอ้าง `fetch` เปล่า (กำหนดค่า, destructure, `.bind`), `new Request(`, `sendBeacon`, `XMLHttpRequest`, `EventSource` ด้วย และข้อยกเว้นระบุจำนวนการใช้ที่อนุญาตแน่นอนต่อไฟล์ (`api-fetch.ts` 1 call, `sw/worker.ts` 1 type, `lib/ai/client.ts` 3 อ้างอิงฝั่ง server); ข้อความในสตริงไม่ถูกนับ
9. **`e2e/offline.spec.ts`** หา cache ด้วย `-pages-<เลข>` แทน `-pages` (ยังไม่ได้รัน e2e)
10. **ยังไม่ได้ตรวจ:** e2e และเบราว์เซอร์จริง (ไม่ได้เปิด dev server/production build ในงานนี้), iPhone จริง (หน้าเก่าที่ค้างอยู่กับ worker ใหม่, worker ถูกหยุดแล้วเริ่มใหม่ระหว่าง purge)

### L.4 PR 4 ทำแล้ว (branch `feat/login-enforce`, 2026-12-14)

สิ่งที่มี: ด่านใน proxy ตรวจ session กับฐานข้อมูลสำหรับหน้าและ API (spike ทาง 1), path สาธารณะ `src/lib/auth/public-paths.ts`, `next` ผ่าน `safeNextPath`, route `/api/auth/login` และ `/api/auth/logout`, `getCurrentUserId()` จาก cookie (ไม่มีค่าตั้งต้น `local`), หน้า `/login` + หน้าครั้งแรก, การ์ด "บัญชี" ใน `/settings`, ผู้เรียนของ root layout จาก session, ไม่มี claim = 401, smoke/CI/e2e เข้าสู่ระบบด้วยบัญชีทิ้งได้ รายละเอียด: `docs/ARCHITECTURE.md` 4.2, `docs/FEATURE_MAP.md` "เข้าสู่ระบบ", `docs/DEPLOYMENT.md` 5.3

สิ่งที่ตัดสินระหว่างทำ / ที่แผนเขียนไม่ตรง:
1. **ครั้งแรก = ไม่มีบัญชีไหน (ไม่ใช่เฉพาะเจ้าของ) ที่มีทั้งชื่อและรหัส** (`hasAnyLogin`) กันเจ้าของถูกล็อกนอกถ้าธงเจ้าของหายแต่บัญชียังเข้าได้ หน้าครั้งแรกอยู่ที่ `/login` (proxy ส่งทุกหน้าไปที่นั่น) ไม่มีฟอร์ม
2. **`/login` ฐานข้อมูลล่ม** = หน้าฐานข้อมูลล่มพร้อม "ลองใหม่" ไป `/login?next=...` ไม่ redirect (ไม่วน)
3. **ผู้เรียนของ root layout:** proxy ใส่ header `x-ezh-gate` (`public`/`signed-in`, เขียนทับค่าที่ client ส่งมาเสมอ) layout ไม่เรียกฐานข้อมูลบนหน้าสาธารณะ `/~offline` จึงไม่มีชื่อใคร "ยังไม่ผูก" ยังเป็น `local` (ข้อเสนอ L.3.5 ไม่ทำ: root layout ผูกทุกหน้า)
4. **`/login` ไม่ถูก worker เก็บ** (`strategyFor` → `none`): เปิด `/login` ตอนออฟไลน์ (เปิดใหม่ ไม่ใช่หน้าที่ค้างอยู่) ได้หน้าผิดพลาดของเบราว์เซอร์ หน้าที่เปิดอยู่แล้วบอก "เข้าสู่ระบบต้องต่ออินเทอร์เน็ต"
5. **เข้าสำเร็จแต่ purge ไม่ได้ (`not-purged`):** ตั้งธง `ezh_purge_required` (cookie, `src/lib/sw/purge-flag.ts`) ก่อน แล้ว logout ทิ้ง session ใหม่ (ล้มแล้วลองอีกหนึ่งครั้ง) ไม่เข้าแอป ถ้าออกไม่ได้ทั้งสองครั้ง บอก "ล้างข้อมูลเก่าในเครื่องนี้ไม่สำเร็จ ปิดแอปแล้วเปิดใหม่ แอปจะล้างข้อมูลเก่าให้ก่อนเปิดทุกครั้งจนกว่าจะสำเร็จ" **กฎ (review 2026-12-14):** ขณะที่ธงยังอยู่ หน้าที่มีคนเข้าสู่ระบบไม่แสดงอะไรของแอปเลย (`PurgeGate`: server อ่าน cookie แล้วไม่ใส่หน้าใน HTML, หน้าที่ worker เสิร์ฟตอนออฟไลน์ซ่อนตัวเองเมื่อ script ทำงาน) purge ก่อน สำเร็จแล้วจึงลบธงและโหลดหน้าใหม่ ไม่สำเร็จ = ปิดอยู่พร้อม "ลองใหม่"; เข้าสู่ระบบสำเร็จพร้อม purge ได้ = ลบธง
6. **ออกจากระบบ:** server ก่อน แล้ว purge; purge ไม่ได้ยังไป `/login` (การเข้าครั้งถัดไป purge อีกและไม่ยอมไปต่อถ้าไม่ได้) server ล่ม = 503 คง cookie และบอก "ออกจากระบบไม่สำเร็จ ลองใหม่อีกครั้ง"; 401 = ถือว่าออกแล้ว
7. **cookie `Secure`** ตัดสินจากผู้เรียก (`clientOf`): เครื่องที่รันแอปเอง (http ล้วน: dev, e2e, CI, `127.0.0.1:3100`) ไม่มี `Secure` ที่เหลือ (Tailscale https) มีเสมอ
8. **ข้อความลืมรหัส:** "ลืมรหัสผ่าน: เจ้าของแอปตั้งรหัสใหม่ได้ด้วยคำสั่ง make prod-user-password บนเครื่องที่รันแอป"
9. **ทุก `catch` ในหน้า/layout** เรียก `rethrowIfSignedOut` (ใช้ `unstable_rethrow` ด้วย จึงหยุดกลืน `notFound()`/`redirect()` ใน try ไปพร้อมกัน) หรือ `loadErrorScreen`; ตัวตรวจ `src/app/page-errors.test.ts`
10. **`ensureLocalUser`** ย้ายไป `src/lib/server/local-user.ts` (ไม่มี import ของ Next: `users.mjs` bundle มัน) ผู้เรียกเหลือ `user-commands.ts` และ `test-helpers.ts` (+ `scripts/ai-eval.ts` ใช้ `LOCAL_USER_ID`)
11. **pipe ของคำสั่งบัญชี** เปิดให้ project `e2e` ด้วย (นอกจาก `ci`) เพื่อให้ `make e2e` สร้างเจ้าของทิ้งได้ โปรแกรมยังต้องการฐานข้อมูลที่ลงท้าย `_e2e`
12. **ยังเปิดอยู่ (review 2026-12-14; ปิดแล้วใน L.7):** แถบ UnsavedNote "หลุดจากระบบ..." (F.4) เพราะต้องเพิ่มสถานะ "พักเพราะ 401" ในคิวและข้อความใหม่ในทุกหน้าที่มี UnsavedNote (งานแยก ไม่ใช่การปิดประตู: ตอนนี้คิวพักและเก็บไว้แล้ว แค่ยังไม่บอก) และ e2e ฉากออฟไลน์ที่ session หมดแล้วกลับมา (K ข้อ 2) เพราะต้องคุม worker, เวลา และ session ใน Playwright พร้อมกัน และ e2e รันได้เฉพาะใน CI จึงควรเป็น PR ของมันเอง **ทำแล้ว:** ปุ่มย้อนกลับหลังออกจากระบบ (`BfcacheGuard`: การออกจากระบบทิ้งเครื่องหมายใน sessionStorage ของแท็บ หน้าที่ browser คืนจาก back/forward cache โหลดใหม่ แล้ว proxy ส่งไป /login)
14. **review 2026-12-14 (แก้แล้ว):** `next` ที่ normalise แล้วกลายเป็น `//host` (`/.//evil.com`, `/a/..//evil.com`, `/%2e//evil.com`) ถูกปฏิเสธ (ตรวจผลหลัง normalise; `%2F`/`%5C` ที่ใดก็ปฏิเสธ) และหน้าใช้ `sameOriginHref` ก่อน `location.replace`; ฟอร์มเป็น `method="post"` และปิดจนกว่า script ทำงาน (`<noscript>` บอกเป็นไทย) `/login?username=…`/`password=…` redirect ไป `/login` ที่สะอาด; เข้าสู่ระบบในเบราว์เซอร์ที่ยังมี session เดิม = ลบ session เดิม; เปิดผ่าน http จากเครื่องอื่น (cookie เป็น `Secure` จึงถูกทิ้ง) = ฟอร์มปิดและบอกให้เปิดผ่าน https (`needsHttpsForLogin`); ตัวตรวจ catch ครอบ `.then(ok, err)`, `Promise.allSettled` และ loader ใน `src/lib/server` ที่หน้า import
15. **เพดาน scrypt (review 2026-12-14, แทนข้อความเดิม "เพดาน 2 ต่อ IP"):** throttle รับการลองที่กำลังทำได้รวมไม่เกิน 9 (= คิว scrypt 1 ทำ + 8 รอ, `MAX_SCRYPT_IN_PROCESS`) ต่อ IP ไม่เกิน 2 และช่องสุดท้ายให้เฉพาะเครื่องที่ยังไม่มีการลองค้างอยู่ คิว scrypt เองจึงไม่ตอบ busy จากการ login และเครื่องอื่นที่ลองอยู่แล้วกินช่องสุดท้ายของเครื่องที่ยังไม่ได้ลองไม่ได้ (ยังเต็มได้ถ้ามีหลายเครื่องที่ต่างกันลองพร้อมกันเกิน 9: ทุกเครื่องอยู่ใน tailnet ของเรา)
16. **แถว `profiles` (integration review 2026-12-14):** สร้างตอน request แรกที่เข้าสู่ระบบแล้วของผู้เรียนคนนั้น (`ensureProfile` ใน `getCurrentUserId()`: INSERT ... ON CONFLICT DO NOTHING ต่อ request เท่ากับ `ensureLocalUser` เดิม) ทั้งเจ้าของและผู้เรียนคนที่สอง หน้าจึงไม่พังเพราะไม่มีแถว; เทสต์ integration เข้าสู่ระบบผ่าน `testSession()` (`src/lib/server/test-helpers.ts`)
13. **ยังไม่ได้ตรวจ:** e2e (รันใน CI เท่านั้น ไม่ได้รัน `make e2e` ในเครื่องเพราะเรียก target `prod-*` ภายใน), เบราว์เซอร์จริง, iPhone keychain, อายุ cookie ในแอปจากหน้าจอโฮม, ผ่าน Tailscale https

### L.5 PR 5 ทำแล้ว (branch `feat/login-ai-household`, 2026-12-14)

สิ่งที่มี: วงเงินรวมทั้งบ้าน (`budget.ts` `monthSpendMicroUsd(db, now)` + `householdTimeZone`), ล็อกของบ้านในเส้นทาง AI (`lockHouseholdCap`, `src/lib/server/ai-call.ts`), ขีดจำกัดรายชั่วโมงและการเรียกค้างคงต่อคน, `getAiSpendSummary(db, viewer, ...)` สองมุมมอง, `AiSpendBlock` รายการต่อคน, migration `0015_ai_calls_keep_after_remove` รายละเอียด: `docs/plans/ai-plan.md` 3.14

สิ่งที่ตัดสินระหว่างทำ / ที่แผนเขียนไม่ตรง:
1. **เดือนของบ้าน = เขตเวลาของ profile เจ้าของ** ตามข้อ G (ไม่มีเจ้าของ = Asia/Bangkok) วันนี้ทุก profile เป็น Asia/Bangkok จึงไม่มีผลต่าง มุมมองของผู้เรียนอื่นก็ใช้เดือนเดียวกัน
2. **ขอบเขตเมื่อสองคนเรียกพร้อมกัน = ราคาสูงสุดของการเรียกหนึ่งครั้ง ไม่ใช่สอง** (ข้อ G คาดว่าสอง) เพราะเพิ่ม advisory transaction lock ของบ้านรอบ "อ่านยอด → เขียน marker ที่ราคาสูงสุด" (เฉพาะเมื่อตั้งวงเงิน, หลังล็อก profile เสมอ) ถูกและปิดช่องได้ทั้งหมด
3. **ผู้เรียนที่ไม่ใช่เจ้าของไม่เห็น "วงเงินของบ้านเหลือ $y"** (ข้อ G เขียนไว้) เพราะวงเงินลบที่เหลือคือยอดของบ้าน เห็นแค่ "วงเงินของแอปใช้ร่วมกันทั้งบ้าน" และ "ถึงวงเงินเดือนนี้แล้ว" เมื่อถึง
4. **ชื่อกลุ่มคือ "ผู้เรียนที่ลบแล้ว"** (ข้อ G เขียน "ผู้ใช้ที่ลบแล้ว") และ eval เป็นบรรทัด "ทดสอบเทียบโมเดล: $X, N ครั้ง" (ไม่ใช่ "ทดสอบโมเดล (eval)") ยอดต่อคนนับเฉพาะตรวจงานเขียนและบทสนทนา ทุกบรรทัดรวมกันเท่ายอดของบ้าน
5. **บ้านคนเดียว (วันนี้) หน้าตั้งค่าของเจ้าของเหมือนเดิมทุกบรรทัด** รายการต่อคนขึ้นเมื่อมีบัญชีมากกว่าหนึ่ง หรือมีแถวของผู้เรียนที่ลบแล้วในเดือนนี้ (ยอดของบ้านไม่ใช่ของเจ้าของคนเดียวแล้ว)
6. **ขีดจำกัดรายชั่วโมงต่อคน** จึงขอบบนรายชั่วโมง/30 วันเมื่อไม่ตั้งวงเงิน (`ai-plan.md` 3.10, `docs/AI_SETUP.md` หัวข้อ 7) เป็นต่อคน: บ้านสองคน = สองเท่า `AI_SETUP.md` บอกแล้ว
7. **`login-migration.int.test.ts`** ตรวจเฉพาะ 0014 แล้ว (เดิมนับ "migration ทั้งหมดหลัง 0013 มีหนึ่งไฟล์")
8. **ยังไม่ได้ตรวจ:** เบราว์เซอร์ที่ 360px (สองคนต้อง seed เองตาม `docs/FEATURE_MAP.md` จนกว่าจะมี `user-add` ใน PR 6), iPhone; การลบผู้เรียนจริงด้วย `user-remove` (PR 6) ทดสอบแค่ `DELETE FROM "user"` ใน integration test

### L.6 PR 6 ทำแล้ว (branch `feat/login-learners`, 2026-12-14)

1. **`make user-add` / `make prod-user-add`** (`src/lib/auth/learners.ts` `addLearner`, `user-commands.ts` `addCommand`): ต้องมีเจ้าของก่อน (`NoOwnerError`, ไม่ถามอะไร) ชื่อตามกติกา PR 2, ชื่อชน (`login_key`) ถามใหม่ 3 ครั้ง; **รหัสผ่าน: ข้อความบอกให้ผู้เรียนใหม่พิมพ์เองได้** (ต่างจากแผนเดิมที่เจ้าของตั้งให้ ข้อ C) prompt ซ่อนตัวอักษรตัวเดียวกับ PR 2 id = `crypto.randomUUID()` (UUID v4, 122 บิตสุ่ม) ไม่ใช่ `local` และไม่ใช้ id เก่าซ้ำ (ตรวจว่ามีแถวอยู่แล้วก่อน insert ทั้งหมดใน transaction เดียว) สร้างเฉพาะ `user` + `user_password` **ไม่มี profile** จน request แรกหลังเข้าสู่ระบบ (`ensureProfile` ของ PR 4, L.4.16 ไม่ได้ทำใน route login ตามแผนเดิม) วันเริ่ม = วันนั้นตามเวลาไทย, day 1
2. **`make user-remove` / `make prod-user-remove`** (`removeLearner`, `removeCommand`): รายการเฉพาะผู้เรียนที่ไม่ใช่เจ้าของและมีชื่อ; ไม่ลบเจ้าของ, `local`, หรือบัญชีสุดท้าย (ตรวจซ้ำใน transaction หลัง `FOR UPDATE`) จำนวนแถวต่อตารางอ่านจาก catalog (`pg_constraint.confdeltype` ของทุก FK ไป `"user"` + คอลัมน์ `user_id` ที่ไม่มี FK) ไม่ใช่รายการที่เขียนมือ: ตารางใหม่ในอนาคตถูกนับเอง และถ้ามีตารางที่ลบตามไม่ได้ (`NO ACTION`/`RESTRICT`/ไม่มี FK) คำสั่งหยุดโดยไม่ลบอะไร ลบด้วย `DELETE FROM "user"` ครั้งเดียว ให้ `ON DELETE CASCADE` ลบทุกตาราง (รวม `sessions` = ออกจากระบบทุกเครื่อง) ยืนยันด้วยการพิมพ์ชื่อให้ตรงทุกตัว ครั้งเดียว **`ai_calls`:** ก่อน PR 5 เป็น cascade = ลบไปด้วย; ตั้งแต่ PR 5 (migration 0015) เป็น `SET NULL` แถวยังอยู่โดย `user_id` ว่าง (หน้าตั้งค่าของเจ้าของนับเป็น "ผู้เรียนที่ลบแล้ว") และคำสั่งบอก "เก็บไว้โดยไม่มีชื่อผู้เรียน" (เทสต์ตัดสินจาก catalog จึงผ่านทั้งสองแบบ) **prod:** `users.sh` ทำ backup `-pre-remove` (ไม่ prune) ก่อนเริ่มคำสั่ง แม้เจ้าของจะยกเลิกภายหลัง backup ล้ม = ไม่ลบอะไร
3. **ปุ่มทิ้งของคนอื่นสำหรับเจ้าของ (แถวสุดท้าย F.4):** `discardOthers(id)` ใน sink (ไม่ลบของผู้เรียนของหน้าเอง ไม่ทำอะไรเมื่อไม่มีใครเข้าสู่ระบบ) + ปุ่มสองขั้นใน `PendingQueueCard` เฉพาะ `isOwner`
4. **เทสต์แยกข้อมูล:** `two-learners.int.test.ts` (A มีข้อมูลทุกตาราง, B และ C ว่าง: ทุกฟังก์ชันอ่านของ B = ของ C, B เรียนแล้วของ A ไม่เปลี่ยน, หน้าทุกหน้าทำงานกับผู้เรียนที่ไม่มีข้อมูล, ฟังก์ชันใหม่ที่รับ `userId` ต้องถูกเพิ่มในรายการ) `learner-filter.test.ts` (ตัวตรวจ static: query ของตารางรายผู้เรียนต้องกรอง `.userId`) `learner-tables.int.test.ts` (ทุกคอลัมน์ `user_id` มี FK ที่ cascade และมีชื่อไทยใน `TABLE_LABELS`) ไม่พบการรั่วในโค้ดเดิม
5. **e2e:** `two-learners.spec.ts` (ฉาก F.4 กรณีที่ยากที่สุด) + offline ฉาก (3) ใน `offline.spec.ts` ผู้เรียนของ e2e คือบัญชีที่เพิ่มด้วย `prod-user-add` สองบัญชี ไม่ใช่เจ้าของ ฉาก (1) ครอบโดย `two-learners.spec.ts` (A ตอบออฟไลน์ ออกจากระบบ B เข้า คำตอบของ A ไม่ส่งเป็นของ B) **รันแล้วในเครื่อง:** `make e2e` (project `ezh_e2e`, `.env.e2e`, port 3196, ฐานข้อมูล `english_zero_to_hero_e2e` ลบทิ้งเมื่อจบ ไม่แตะ `ezh_prod`) 33 passed
6. **ยังเปิดอยู่:** ~~แถบ UnsavedNote "หลุดจากระบบ" และ e2e ฉาก (2) (ข้อ L.4.12)~~ ปิดแล้วใน L.7; การตรวจบน iPhone จริงและผ่าน Tailscale ของแฟน (ข้อ J: การแชร์เครื่อง, ที่อยู่ `*.ts.net` จากบัญชีของแฟน, เลขที่แอปเห็น)

### L.7 งานที่เหลือของแผน (branch `feat/login-signed-out-bar`, 2026-12-14)

1. **แถบ "หลุดจากระบบ" (F.4, I, L.4.12):** sink จำเหตุของ 401 ล่าสุด: `getState().signedOut` (body `signed_out`) หรือ `wrongLearner` (body `wrong_learner`) แทนกันได้ (ค่าหลังสุดชนะ) 401 ที่อ่าน body ไม่ได้ = ไม่ใช่ทั้งสอง, 403 (ตัวกรอง IP) ไม่เปลี่ยน, คำขอที่สำเร็จ (200) ล้างทั้งสอง; การออฟไลน์ (network error) ไม่ตั้งและไม่ล้าง (ยังหลุดอยู่) รายการทุกตัวยังอยู่ในคิวและใน IndexedDB ตามกติกาเดิม (พัก ไม่ทิ้ง) `getState().learnerName` = ชื่อของผู้เรียนของ sink `UnsavedNote` เมื่อมีรายการค้างและได้ยิน 401 แสดง `role=status` แทนโน้ตเดิม พร้อมลิงก์ `<a>` ธรรมดา "เข้าสู่ระบบ" ไป `/login?next=<path+query ของหน้านี้ ผ่าน safeNextPath>` (โหลดทั้งหน้า; หลังเข้าสู่ระบบ หน้า login โหลด `next` ทั้งหน้า sink ใหม่ส่งต่อ: F.2) ข้อความ:
   - `signed_out` คิวเก็บในเครื่อง: "หลุดจากระบบแล้ว มี N รายการยังไม่ได้ส่ง เก็บไว้ในเครื่องนี้แล้ว จะส่งเมื่อเข้าสู่ระบบอีกครั้ง"
   - `signed_out` คิวอยู่แค่ในหน้า (ไม่มี IndexedDB): "หลุดจากระบบแล้ว มี N รายการยังไม่ได้บันทึก ถ้าออกจากหน้านี้เพื่อเข้าสู่ระบบ รายการเหล่านี้จะหาย" (ยังถามก่อนออกจากหน้าตามเดิม)
   - `wrong_learner`: "มีผู้เรียนอีกคนเข้าสู่ระบบในเครื่องนี้ มี N รายการของ <ชื่อ> ยังไม่ได้ส่ง เก็บไว้ในเครื่องนี้แล้ว จะส่งเมื่อ <ชื่อ> เข้าสู่ระบบอีกครั้ง" (ไม่เก็บในเครื่อง: "... มี N รายการของ <ชื่อ> ยังไม่ได้บันทึก ถ้าออกจากหน้านี้ รายการเหล่านี้จะหาย"; ไม่มีชื่อ: "ของหน้านี้" / "คนที่ตอบ")
   
   **ที่ตัดสินเอง (แผนไม่ได้ระบุ; เล็กที่สุด):** (ก) แถบอยู่ใน `UnsavedNote` เท่านั้น (ตามแผน: ทุกหน้าที่มีโน้ตนี้ = หน้าแรก, `/rewards`, หน้าจบบท/ฝึก/ทบทวน/คำเสริม/แบบทดสอบ) ระหว่างทำบทเรียน (`UnsavedGuard`) ไม่มีแถบ ผู้เรียนตอบต่อได้ คำตอบพักในคิว และเห็นแถบที่หน้าจบ ไม่มีแถบรวมใน root layout (b) ข้อความของแผน "หลุดจากระบบ เข้าสู่ระบบอีกครั้งเพื่อส่งคำตอบ N รายการ" เปลี่ยนเป็นคำเดียวกับการ์ดออกจากระบบ ("มี N รายการยังไม่ได้ส่ง ... เข้าสู่ระบบอีกครั้ง") และบอกว่าเก็บไว้ในเครื่อง; N = ทุกรายการที่ค้าง (คำตอบ ทบทวน คำขอจบ ...) (ค) ไม่มีปุ่มปิดแถบ ไม่ redirect ไม่ reload; แถบหายเมื่อคำขอสำเร็จหรือหลังเข้าสู่ระบบ (หน้าใหม่ = sink ใหม่) (ง) 401 จาก `apiFetch` ที่ไม่ผ่านคิว (AI, สำเนียง) ไม่ตั้งแถบ (ไม่มีอะไรค้างให้บอก หน้านั้นแสดง error ของตัวเอง) (จ) **ที่ยังซ้ำกัน:** หน้าจบที่คำขอจบเป็น `queued` ยังมีบรรทัดเดิม "จะบันทึกเมื่อออนไลน์" เหนือแถบ (ไม่ได้แก้ 7 ที่ที่ใช้คำนี้: งานถ้อยคำแยก ถ้าเจ้าของเห็นแล้วอยากให้เหลือข้อความเดียว)
2. **e2e:** ผู้เรียนทิ้งคนที่สาม `e2e-learner-c` (`make e2e` เพิ่มด้วย `prod-user-add`; A และ B เป็นของ `two-learners.spec.ts` ซึ่งตรวจหน้าแรกของ B) จบ session ด้วย `DELETE FROM sessions WHERE user_id = <id>` ผ่าน `E2E_DATABASE_URL` (`endSessions`, `e2e/helpers/learners.ts`) **ฉาก (2)** (`offline.spec.ts` "the session ends while offline", worker เปิด): C ตอบตอนออฟไลน์ → ลบ session → ออนไลน์ ได้ 401 `signed_out` → record ยังอยู่ทุกตัวและยังไม่มีแถวใน `attempts` → เข้าสู่ระบบ → คิวว่างและทุกแถวเป็นของ C **แถบ** (`e2e/signed-out.spec.ts`): C ตอบช่วงแรกของวันที่ 1 ออนไลน์ (บันทึกแล้ว) → ลบ session → ตอบจนจบบท (หน้าไม่โหลดใหม่เอง) → หน้าจบมีแถบ + ลิงก์ `/login?next=%2Fday%2F1` → หลัง 2 วินาทียังอยู่ `/day/1` → แตะลิงก์ เข้าสู่ระบบ → กลับ `/day/1` คิวว่าง คำตอบที่พักไว้เป็นของ C แถบหาย
3. **backup ก่อนลบผู้เรียน:** `prune-backups.sh` มีหน้าต่าง `-pre-remove` เก็บ 5 ไฟล์ล่าสุด (เท่ากับ `-pre-update`; backup ที่เพิ่งทำไม่ถูกลบ; backup อัตโนมัติไม่แตะ) `users.sh` ไม่ส่ง `PRUNE=0` แล้ว (backup นี้จึงตัดไฟล์ปกติตาม `BACKUP_KEEP` เหมือน backup ด้วยมือทุกครั้ง) และ**นับผู้เรียนที่ลบได้ก่อน** ด้วย `psql` (อ่านอย่างเดียว เงื่อนไขเดียวกับ `removeCommand`: ไม่ใช่เจ้าของ ไม่ใช่ `local` มีชื่อ) = 0 → บอก "ไม่มีผู้เรียนที่ลบได้ ... ไม่ได้ทำ backup" exit 1 ไม่ทำ backup ไม่เรียกโปรแกรม; อ่านจำนวนไม่ได้ → ทำ backup ตามเดิมแล้วให้โปรแกรมตัดสิน (ไม่ปลอดภัยน้อยลง) `docs/DEPLOYMENT.md` 5.4.7 และหัวข้อ 6
4. **ทุกอย่างในแผนนี้ที่โค้ดปิดได้ปิดแล้ว สิ่งที่เหลือคือการตรวจของเจ้าของ:** (1) เช็คลิสต์ "ตรวจได้บน iPhone จริงเท่านั้น" ในข้อ K (เพิ่ม: แถบหลุดจากระบบบน iPhone) (2) มือถือของแฟนผ่าน Tailscale ตามข้อ J
5. **ตรวจแล้ว (2026-12-14):** `make e2e` 35 passed (รวมสองฉากใหม่; ภาพ `signed-out-bar.png` ที่ 360px: แถบอยู่ใต้ "สรุปวันนี้" และบรรทัด "จะบันทึกเมื่อออนไลน์" ยังอยู่ด้านบน ตามข้อ 1(จ)), `make worktree-check` และ integration ทั้งชุดผ่าน **ยังไม่ได้ตรวจ:** iPhone จริง, Safari, โหมดมืด, ข้อความ `wrong_learner` ในเบราว์เซอร์จริง (มีแค่ unit), หน้าตาของแถบที่เจ้าของยังไม่เห็น (เป็นเรื่องรสนิยม เปลี่ยนได้)

**ไฟล์ที่ซ้อนกัน (ห้ามทำคู่ขนาน):** 1 และ 5 (schema/migration); 2 และ 6 (`scripts/users.ts`, `Makefile`); 2, 4, 6 (`Makefile`); 3 และ 4 (`route.ts`, `src/app/layout.tsx`); 4 และ 5 (settings); 4 และ 6 (`e2e/*`, route login, `DEPLOYMENT.md`) ทำคู่ขนานได้เฉพาะ 2 กับ 3 (ไม่มีไฟล์ร่วม) หลัง 1 merge

## M. คำถามถึงเจ้าของ

ปิดแล้ว: เจ้าของรับข้อเสนอ M1–M4 ทั้งหมด (2026-12-14) ดูตารางข้อ 0

## N. ความเสี่ยง (เรียงจากมากไปน้อย) และนอกขอบเขต

1. **คำตอบของคนหนึ่งถูกบันทึกให้อีกคนหรือหาย** (ข้อ F) ลดด้วย record ผูกผู้เรียน, server ตรวจ `learner-claim`, 401 ที่ทุก build พักไว้, e2e สลับผู้ใช้ ความเสี่ยงที่เหลือ: แท็บของ build ก่อน PR 3 ที่ค้างเปิดข้าม deploy แล้วมีคนที่สองตอบในแท็บนั้น (record ไม่มีผู้เรียน = ถือเป็นของเจ้าของ) โอกาสต่ำมากเพราะคนที่สองมาหลัง PR 6 และ deploy ทุกครั้งเปลี่ยน worker
2. **ถอยกลับหลังมีคนที่สอง** ไม่ปลอดภัย (ข้อ L) ทางออกคือแก้ไปข้างหน้าหรือกู้ backup
3. **เจ้าของถูกล็อก:** ลดด้วยลำดับ PR (2 ก่อน 4), หน้าบอกคำสั่ง, `user-password` ตั้งใหม่ได้เสมอ, throttle ไม่ล็อกถาวร; ที่ยังเกิดได้: หลายเครื่องที่ผ่านตัวกรอง IP ส่งพร้อมกันจนคิว scrypt เต็ม = 503 ชั่วคราว (ข้อ D)
4. **iOS ต่างจากที่คาด** (cookie หลุดเร็ว, ต้องเข้าสองที่, bfcache) ตรวจได้บน iPhone เท่านั้น
5. **คนถือมือถือของอีกคนตอนออฟไลน์** เปิดหน้าที่เก็บไว้ได้ (ยอมรับ, บอกเจ้าของแล้ว)
6. **ผล spike เป็นกิ่ง 2** (proxy ไม่มี DB): session ที่ถูกลบแต่ cookie ยังอยู่ ไปถึงหน้าได้ก่อนถูก redirect จาก `getCurrentUserId()`; ปลอดภัยเพราะทุกหน้าที่อ่านข้อมูลผ่าน `getCurrentUserId()` และตัวตรวจ `catch` บังคับให้ redirect ไม่กลืน
7. **เขียน crypto เอง** ลดด้วย primitive มาตรฐานและเทสต์ทุกค่า ผู้ตรวจของ PR 1 แยกจากผู้เขียน

**นอกขอบเขต:** อีเมล, ลืมรหัสทางอีเมล, OAuth/Sign in with Apple, passkey, 2FA, ผู้ใช้มากกว่าไม่กี่คน, หน้า admin, สมัครเอง, บทบาท/สิทธิ์ (มีแค่ `is_owner`), ป้ายชื่ออุปกรณ์, ปุ่มออกจากระบบทุกเครื่องในแอป, เปลี่ยนรหัสในแอป (M3), เจ้าของดูข้อมูลผู้เรียนอื่น (M4), ย้ายข้อมูลระหว่างบัญชี
