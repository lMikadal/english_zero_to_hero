# Architecture

## 1. หลักการ

- **Content as code:** เนื้อหาทั้งหมดอยู่ใน `content/` เป็น JSON ตรวจด้วย Zod schema ตอน build และใน CI
- **DB เก็บเฉพาะข้อมูลผู้ใช้:** ความคืบหน้า, SRS state, คะแนน, เสียงที่อัด
- **เสียงต้นฉบับสร้างล่วงหน้า:** สคริปต์อ่าน content แล้วสร้างเสียง TTS ที่ยังไม่มี โดยตั้งชื่อไฟล์ตาม hash ของข้อความ (ข้อความเดิมจึงไม่ต้องสร้างใหม่)
- **Type-safe ตลอดสาย:** Zod schema → TypeScript types → UI component

## 2. Tech Stack

| ส่วน | เลือกใช้ |
|---|---|
| Framework | Next.js (App Router) + TypeScript |
| UI | Tailwind CSS + shadcn/ui |
| Validation | Zod |
| Database | **PostgreSQL 17** (รันใน Docker) + Drizzle ORM + drizzle-kit migrations |
| Auth | เขียนเอง (`docs/plans/login-plan.md` ข้อ A): `node:crypto` scrypt + ตาราง `sessions` + cookie httpOnly ไม่ใช้ Better Auth แกนอยู่ที่ `src/lib/auth/` (PR 1: ยังไม่มีใครเรียก, ดูหัวข้อ 4.1) |
| File storage | เก็บเสียงที่อัดเป็นไฟล์บนดิสก์ของเครื่อง (`data/recordings/`, mount เป็น volume) |
| Hosting | เครื่องของผู้ใช้เอง ผ่าน Docker Compose + Tailscale (ดู [DEPLOYMENT.md](DEPLOYMENT.md)) |
| SRS | `ts-fsrs` |
| TTS | Azure TTS หรือ OpenAI TTS (ใช้ผ่านสคริปต์เท่านั้น) |
| Pronunciation scoring | Azure Speech Pronunciation Assessment |
| STT | Whisper / Azure STT |
| AI Tutor | Claude API ผ่าน `@anthropic-ai/sdk` (pin 1.19.0) เรียกจาก server route เท่านั้น ฟีเจอร์พึ่ง interface `ClaudePort` (`src/lib/ai/port.ts`) ไม่ใช่ SDK ตรงๆ: adapter จริงใน `client.ts` (Haiku → `messages.create`, Sonnet/Opus → `beta.messages.create` พร้อม server-side fallback, timeout 20 วินาที, retry 1 ครั้ง, error ของ SDK แปลงเป็น code ของแอป) และ fake ใน `fake-client.ts` รายละเอียดใน `docs/plans/ai-plan.md` 3.3, 3.6 |
| PWA | Web App Manifest (`app/manifest.ts`) + Service Worker เขียนเอง (`src/lib/sw/`, เสิร์ฟที่ `/sw.js`) ไม่ใช้ Serwist/Workbox |
| Offline storage | IndexedDB (เรียกตรงผ่าน adapter เล็กๆ `src/lib/offline/idb-store.ts` ไม่มี library) สำหรับคิวข้อมูลที่รอส่ง (และบทเรียนที่ดาวน์โหลดไว้ในอนาคต) |
| Push notification | Web Push (VAPID) + ไลบรารี `web-push` ฝั่ง server |
| Test | Vitest + Testing Library + Playwright พัฒนาแบบ TDD (ดู [TESTING.md](TESTING.md)) |
| Package manager | pnpm |

## 3. โครงสร้างโฟลเดอร์

```
english_zero_to_hero/
├── content/
│   ├── lessons/            # day-001.json ... day-365.json
│   ├── vocab/              # คลังคำศัพท์ Oxford 3000/5000 แยกตามระดับ (ดู VOCABULARY.md)
│   ├── phonemes.json       # ข้อมูล IPA + คู่คำ minimal pair
│   ├── checkpoints/        # แบบทดสอบประจำเดือน checkpoint-030.json … 360 (ว่างได้; ดู CONTENT_SCHEMA.md หัวข้อ Checkpoint)
│   └── jigsaw/             # ภาพการ์ตูนคำศัพท์ NNN-<word>.json (คำตอบ + ลายเส้น SVG path + ชื่อ token สี; CONTENT_SCHEMA.md หัวข้อ "ภาพจิ๊กซอว์")
├── public/
│   ├── audio/              # ไฟล์ TTS ที่สร้างแล้ว (<hash>.mp3)
├── scripts/
│   ├── validate-content.ts # pnpm content:validate
│   ├── jigsaw-preview.ts   # pnpm jigsaw:preview: SVG ของภาพจิ๊กซอว์ไว้ดูด้วยตา ลง jigsaw-preview/ (git-ignored)
│   └── generate-audio.ts   # pnpm audio:generate
├── src/
│   ├── app/                # Next.js routes
│   │   ├── manifest.ts          # Web App Manifest
│   │   ├── icons/[file]/        # ไอคอนใน manifest (192, 512, maskable) สร้างด้วย next/og; icon.tsx, apple-icon.tsx = favicon, apple-touch-icon (โค้ดรวม: lib/pwa)
│   │   ├── install/             # หน้าวิธีติดตั้งลงหน้าจอโฮม (ไม่มีแถบเมนู ลิงก์จาก /settings)
│   │   ├── sw.js/route.ts       # เสิร์ฟ Service Worker (ข้อความสร้างจาก lib/sw/worker.ts + strategy.ts)
│   │   ├── ~offline/            # หน้าที่แสดงเมื่อออฟไลน์และหน้านั้นยังไม่เคยเปิดในเครื่อง
│   │   ├── (main)/              # หน้าที่มีแถบเมนูหลัก: / , practice, progress, settings (layout.tsx ใส่ MainNav)
│   │   ├── (learn)/day/[day]/   # Lesson Player (ไม่มีแถบเมนู)
│   │   ├── (learn)/review/      # ทวนคำศัพท์ (SRS) ไม่มีแถบเมนู อยู่ใต้ (learn) ร่วมกับตัวเล่นบทเรียน
│   │   ├── (learn)/weak-points/ # บทพัฒนาจุดอ่อน: รายการ + drill/ + retest/ (?w=<weakness tag>) ไม่มีแถบเมนู
│   │   ├── (learn)/rewards/     # แต้ม เลเวล และจิ๊กซอว์คำศัพท์ (ไม่มีแถบเมนู ทางเข้า: แถวบนหน้าแรก และการ์ดเลเวลใน /progress; โค้ด: components/rewards, lib/server/rewards-page.ts)
│   │   ├── (learn)/words/       # Word Bank + หน้ารายละเอียดคำ (ไม่มีแถบเมนู ทางเข้าอยู่ใน /practice และ /progress; โค้ด: components/words, lib/words)
│   │   ├── pronunciation/       # Pronunciation Lab
│   │   └── api/                 # AI, scoring, STT
│   ├── components/
│   │   ├── nav/            # MainNav (แถบเมนูหลัก) + items.ts (รายการเมนู)
│   │   ├── drill/          # ตัวเล่นบทฝึก/บททดสอบจุดอ่อน, หน้าจบ, รายการจุดอ่อน
│   │   ├── recording/      # บล็อก "อัดเสียงของฉัน" (RecordCompare) ใช้ในข้อพูดและหน้าคำ
│   │   └── exercises/      # 1 component ต่อ exercise type
│   ├── lib/
│   │   ├── content/        # schema.ts, loader.ts
│   │   ├── srs/
│   │   ├── drills/         # สร้างชุดบทฝึก/บททดสอบจุดอ่อน (pure; server สร้างซ้ำเพื่อตรวจ)
│   │   ├── audio/
│   │   ├── recording/      # Record & Compare: state machine (state.ts), useRecorder (MediaRecorder), PlaybackScope (ไม่เล่นสองเสียงพร้อมกัน)
│   │   ├── ai/             # Claude (server เท่านั้น): config.ts อ่าน env, status.ts บรรทัดในหน้าตั้งค่า, port.ts (ClaudePort), client.ts (ไฟล์เดียวที่โหลด @anthropic-ai/sdk), fake-client.ts, pricing.ts (ราคาเป็น micro-USD), budget.ts (วงเงินต่อเดือนของทั้งบ้าน + ล็อกของบ้าน), spend-summary.ts + spend-text.ts (ยอดใช้เดือนนี้ในหน้าตั้งค่า อ่านอย่างเดียว), ledger.ts (meteredComplete, startCall/finishCall + ตาราง ai_calls), rate-limit.ts (ต่อผู้เรียน: 1 คำขอพร้อมกัน, 20 ต่อชั่วโมง จาก ai_calls), writing/ (schema, prompt, outcome, available, dev-fake); แผน docs/plans/ai-plan.md
│   │   ├── storage/        # เก็บไฟล์เสียงที่อัดลงดิสก์ (data/recordings)
│   │   ├── offline/        # IndexedDB, คิว sync, ดาวน์โหลดบทล่วงหน้า
│   │   └── push/           # สมัครและส่ง Web Push
│   └── db/
│       ├── schema.ts       # Drizzle schema (แหล่งความจริงของโครงสร้างตาราง)
│       ├── client.ts       # Postgres connection (postgres.js)
│       └── migrations/     # SQL ที่ drizzle-kit generate ออกมา (commit ลง git)
├── data/                   # ข้อมูลบนเครื่อง (ไม่ commit): recordings/, backups/
├── e2e/                    # Playwright tests
├── Dockerfile              # image ของแอป (dev + prod)
├── docker-compose.yml      # app + postgres (+ e2e)
├── Makefile                # คำสั่งลัดทั้งหมด (เรียก docker compose)
├── drizzle.config.ts
├── .env.example            # รายการ env ที่ต้องตั้ง (ห้าม commit .env)
└── docs/
```

## 3.-1 สีและธีม

- **Token:** สีทั้งหมดเป็นตัวแปร CSS ใน `src/app/globals.css` (`--bg`, `--card`, `--surface`, `--line`, `--fg`, `--muted`, `--accent`, `--on-accent`, `--good/--bad/--hint` พร้อม `-fg` และ `-soft`, `--ring`) แล้วเปิดเป็น utility ของ Tailwind ด้วย `@theme inline` (`bg-card`, `text-fg`, `border-line`, `text-good-fg`, `bg-bad-soft` ...) ชุดสีเดิมของ Tailwind ถูกลบ (`--color-*: initial`) ห้ามใส่สีดิบที่อื่น (`src/lib/theme/color-scan.test.ts`)
- **เก็บธีม:** cookie `ezh-theme` = `light` | `dark` | `system` (ค่าเริ่มต้น) ต่ออุปกรณ์ ไม่เก็บใน DB ตั้งโดย `applyTheme()` ใน `src/lib/theme/theme.ts` (เรียกจาก `ThemePicker` ที่ `/settings`)
- **ตัดสินธีม:** root layout (`src/app/layout.tsx`) อ่าน cookie บน server ใส่ `data-theme` ที่ `<html>` CSS: `:root` = สว่าง; `[data-theme="dark"]` = มืด; ค่า `system`/ไม่มี = มืดเมื่อ `prefers-color-scheme: dark` (media query) จึงไม่ต้องมี script และไม่กะพริบ `color-scheme` ตามธีมเพื่อให้ฟอร์มและ scrollbar เปลี่ยนตาม
- **ฟอนต์ (self-host):** ไฟล์มาจากแพ็กเกจ `@fontsource-variable/noto-sans-thai`, `inter`, `noto-sans` ใน `package.json` (ไม่ใช้ `next/font/google` และไม่ดึงจากเครือข่ายตอน build/รัน แอปต้องใช้ออฟไลน์ได้) `src/app/fonts.css` ประกาศ `@font-face` เฉพาะ subset ที่ใช้ (ไทย / ละติน / ละตินขยายที่มี IPA) `layout.tsx` import ไฟล์นี้ Next คัดลอกไฟล์ woff2 ไปที่ `/_next/static/media/` ให้เอง (service worker เก็บไฟล์ในโฟลเดอร์นี้แบบ cache-first เมื่อหน้าใช้มัน) token ใน `globals.css`: `--font-sans` = Inter → Noto Sans Thai → ฟอนต์ระบบ (Inter ไม่มีอักษรไทย อักษรไทยจึงตกไปที่ Noto Sans Thai) และ `--font-ipa` ใช้กับ `:lang(en-fonipa)` ทุกฟอนต์เป็น variable (น้ำหนัก 100–900) **ไม่ต้องเพิ่มไฟล์เมื่อใช้น้ำหนักใหม่** (`font-semibold` ฯลฯ ใช้ได้เลย) ถ้าต้องการอักษรชุดใหม่ (เช่น เวียดนาม) ให้คัดลอกบล็อก `@font-face` ของ subset นั้นจาก `node_modules/@fontsource-variable/<แพ็กเกจ>/wght.css` ลง `fonts.css` โดยคง `font-display: swap` ตัวตรวจ `src/lib/theme/fonts.test.ts` บังคับ: ไม่มี host ฟอนต์ภายนอกใน `src/`, `src` ของทุก `@font-face` ชี้ไฟล์ woff2 ที่มีจริงในแพ็กเกจ, token ครบ, และห้าม `leading-*` ที่เตี้ยกว่า 1.375 (วรรณยุกต์ไทยซ้อนสูง)
- **ขอบช่องกรอก:** token `--control` ใช้กับขอบ `<input>`/`<textarea>` เท่านั้น (ต้องได้ >= 3:1 กับ bg/card/surface ทั้งสองธีม) `--line` ละเอียดอ่อนกว่า ใช้กับเส้นแบ่งและการ์ด
- **แถบเมนูหลัก:** `src/components/nav/MainNav.tsx` (client, อ่าน `usePathname`) วางไว้ที่เดียวใน `src/app/(main)/layout.tsx` **กฎ: หน้าที่ต้องมีแถบเมนูต้องอยู่ใต้ `src/app/(main)/` และต้องเพิ่มใน `NAV_ITEMS` (`src/components/nav/items.ts`); หน้าเล่นบทเรียน `/day/[day]` อยู่ใน `(learn)` เพื่อไม่มีแถบ** (`(main)/layout.test.tsx` ตรวจให้) route group ไม่เปลี่ยน URL แถบเว้ารอบวงกลมทำด้วย CSS mask (`.nav-notch` ใน `globals.css`, ตัวแปร `--cx` = กึ่งกลางคอลัมน์ของเมนูปัจจุบัน) ไม่ใช้สีดิบ layout เติม padding ล่าง `8rem + env(safe-area-inset-bottom)` กันเนื้อหาถูกบัง ดังนั้นหน้าใน `(main)` ไม่ต้องใส่ `min-h-dvh` เอง
- ผลข้างเคียง: การอ่าน cookie ใน root layout ทำให้ทุกหน้าเป็น dynamic rendering

## 3.0 Docker-first

**ทุกอย่างของแอปรันใน Docker** เครื่อง host ต้องมีแค่ Docker กับ git ไม่ต้องติดตั้ง Node, pnpm หรือ PostgreSQL

| Service | Image | หน้าที่ |
|---|---|---|
| `app` | สร้างจาก `Dockerfile` target `dev` (Node 26 LTS + pnpm 12) | Next.js: โหมด dev มี hot reload โดย mount โค้ดเข้าไป (`node_modules` และ `.next` อยู่ใน named volume, รันเป็น uid 1000, เปิด port ที่ `127.0.0.1:3000` เท่านั้น); production ใช้ `docker-compose.prod.yml` แยก (ดูข้างล่าง) |
| `postgres` | `postgres:17-alpine` | ฐานข้อมูล (มีฐานข้อมูลแยกสำหรับเทสต์) |
| `e2e` | `mcr.microsoft.com/playwright` (เวอร์ชันตรงกับ `@playwright/test`) | รัน E2E test (compose profile `e2e` เปิดเฉพาะตอน `make e2e`) ใช้เครือข่ายของ host และเข้าถึง **production build** ที่ `http://127.0.0.1:3196` (stack ชั่วคราว `ezh_e2e` จาก `docker-compose.prod.yml` + `docker-compose.e2e-prod.yml` ฐานข้อมูล `english_zero_to_hero_e2e` ใหม่ทุกรอบ) ไม่ใช้ dev server |

คำสั่งทั้งหมดเรียกผ่าน `make` ซึ่งไปสั่ง `docker compose` อีกที:

| คำสั่ง | ทำอะไร |
|---|---|
| `make up` / `make down` | เปิด / ปิดแอปโหมด dev ที่ `http://localhost:3000` |
| `make test` | รัน unit + component + integration test (เปิด Postgres ให้เองถ้ายังไม่รัน ไม่ต้อง `make up`) |
| `make test-unit` | รันเฉพาะ unit + component (ไม่ต้องใช้ฐานข้อมูล) |
| `make e2e` | สร้างและเริ่ม production build เป็น stack ชั่วคราว `ezh_e2e` แล้วรัน Playwright กับมัน แล้วลบ stack (`E2E_BUILD=0` ข้ามการ build; `make e2e-down` ลบ stack ที่ค้าง) |
| `make check` | lint + typecheck + test + validate ต้องผ่านก่อนเปิด PR ไม่รวม e2e |
| `make lint` / `make typecheck` / `make logs` | ESLint / `tsc --noEmit` / ดู log ของ app |
| `make validate` | ตรวจไฟล์ทั้งหมดใน `content/` (`pnpm content:validate`: schema + กฎข้ามไฟล์ ดู [VOCABULARY.md](VOCABULARY.md#6-กฎการตรวจ-pnpm-contentvalidate)) |
| `make db-generate` / `make db-migrate` | สร้าง SQL migration จาก `src/db/schema.ts` / สร้างฐานข้อมูล dev ถ้ายังไม่มี แล้วรัน migration (บอกว่า "applied N" หรือ "already up to date") |
| `make db-studio` | เปิด Drizzle Studio (port `127.0.0.1:4983`, เปิดผ่าน https://local.drizzle.studio) |
| `make db-reset CONFIRM=<ชื่อ db>` | **dev เท่านั้น** drop + สร้างฐานข้อมูล dev ใหม่ แล้ว migrate ป้องกันด้วย 2 ชั้น: (1) ปฏิเสธทุกฐานข้อมูลที่ชื่อไม่ลงท้าย `_dev` (ไม่สนใจ host หรือ `NODE_ENV`) จึงแตะฐานข้อมูลจริง `english_zero_to_hero` ไม่ได้ (2) ต้องพิมพ์ชื่อฐานข้อมูลใน `CONFIRM=` ให้ตรง เช่น `make db-reset CONFIRM=english_zero_to_hero_dev` ถ้าไม่พิมพ์จะบอกว่าต้องพิมพ์อะไรแล้วออกด้วย exit code ไม่เป็นศูนย์ ตรวจก่อนเปิด Postgres (ฟังก์ชัน `assertResettable` ใน `src/db/admin.ts`) |
| `make audio` | สร้างไฟล์เสียง TTS ที่ยังไม่มี |
| `make sh` | เปิด shell ใน container `app` |
| `make prod` | ใช้งานจริง: สร้าง `.env.prod` ถ้ายังไม่มี → build image → เริ่ม (หัวข้อ 3.3); คำสั่งย่อย: `prod-build`, `prod-up`, `prod-down`, `prod-logs`, `prod-status`, `prod-migrate`, `prod-backup`, `prod-restore` (ดู `make help`) |

คำสั่งที่ฟีเจอร์ยังไม่มี (`audio`) จะแจ้งว่า "not implemented yet (PR n)" และออกด้วย exit code ไม่เป็นศูนย์ จนกว่า PR นั้นจะ merge

ชื่อสคริปต์แบบ `pnpm xxx` ที่เอกสารอื่นพูดถึง คือสคริปต์ใน `package.json` ที่รัน**ภายใน container** เท่านั้น

## 3.0.1 การจำกัดอุปกรณ์ (IP allow-list)

ด่านแรกก่อนการเข้าสู่ระบบ (ข้อ 4.2): แอปตรวจ IP ของผู้เรียกเมื่อตั้ง `ALLOWED_IPS` (ไม่ตั้ง/ว่าง = ปิดฟีเจอร์ ทุกอย่างทำงานเหมือนเดิม จึงไม่กระทบ dev และ CI)

- `ALLOWED_IPS`: IPv4/IPv6 และ CIDR คั่นด้วยจุลภาค/ช่องว่าง เช่น `100.101.102.103, 100.64.0.0/10, fd7a:115c:a1e0::/48` รูปแบบผิดแม้รายการเดียว (เช่น `100.64.0.1/10` ที่มี host bit, `*`, hostname, มีพอร์ต) ทำให้ **ทุกคำขอตอบ 500** และ log ชัดเจนว่ารายการไหนผิด (`src/instrumentation.ts` ตรวจตอนเริ่มและ `proxy.ts` ตรวจซ้ำทุกคำขอ; healthcheck จะ unhealthy) ไม่มีทางเผลออนุญาตทุกคน ควรตรวจก่อนด้วย `check-env.sh` ฝั่ง deploy
- `TRUSTED_PROXIES` (ไม่บังคับ): เครื่องที่เชื่อ `X-Forwarded-For` ได้ ค่าเริ่มต้น `127.0.0.0/8, ::1, 172.16.0.0/12` (loopback + Docker bridge)
- **จุดบังคับเดียว:** `src/proxy.ts` (Next 16 เรียก `proxy.ts` แทน `middleware.ts` เดิม, รันบน Node.js runtime) ไม่มี `matcher` จึงครอบทุกคำขอ: หน้า, API, `/_next/*`, ไฟล์ใน `public/`, 404 เทสต์ `src/proxy.test.ts` ล้มถ้ามีใครเพิ่ม matcher หรือสร้าง `middleware.ts`
- **หา IP จริง:** `proxy.ts` ไม่เห็น TCP peer และ Next ใส่ `x-forwarded-for` = peer เฉพาะตอน client ไม่ส่งมาเอง (ปลอมได้) จึงมี hook ใน `src/instrumentation.ts` → `src/lib/access/peer-stamp.ts` ที่ประทับ `x-ezh-peer` (peer จริงของ socket) และ `x-ezh-xff` (XFF ตามที่ได้รับ) ก่อน Next ทำงาน โดย**ลบทุก header ที่ขึ้นต้น `x-ezh-` ที่ client ส่งมาก่อน** (ทั้งใน `headers` และ `rawHeaders`, ไม่ใช่แค่สามชื่อที่ประทับ; login plan ข้อ E) จึงไม่มีค่า `x-ezh-*` จากภายนอกเหลือให้โค้ดใดเชื่อ
- **proxy ใน production build (ผล spike 2026-12-14, `docs/plans/login-plan.md` ข้อ E):** ใน image ของ production (standalone) `proxy.ts` รันบน Node runtime (`process.env.NEXT_RUNTIME = nodejs`, `.next/server/functions-config-manifest.json` บอก `"runtime": "nodejs"`) อยู่ใน process และ `globalThis` เดียวกับหน้าและ route จึงเรียก `getDb()` ได้และได้ pool เดียวกัน (`src/db/client.ts`, `max: 10`) ไม่มี pool ที่สอง และ header ที่ proxy แก้ด้วย `NextResponse.next({ request: { headers } })` ถึง `headers()` ของ route
- **กติกา (`src/lib/access/client-ip.ts`):** peer ไม่ใช่ proxy ที่เชื่อ → ตัดสินด้วย peer และไม่สนใจ header; peer เป็น proxy ที่เชื่อและไม่มี XFF → คำขอจากเครื่อง host เอง (เบราว์เซอร์ที่ `127.0.0.1:3100`, healthcheck, `make prod-status`) **อนุญาตเสมอ**; peer เป็น proxy และมี XFF → ตัดสินด้วยค่าขวาสุดของ XFF (ที่ `tailscale serve` ตั้งเป็น IP ของอุปกรณ์ใน tailnet); **"เครื่อง host เอง" ต้องไม่มี proxy header เลย** (`x-forwarded-*`, `forwarded`, `x-real-ip`, `tailscale-*`; stamp `x-ezh-proxy` บันทึกชื่อที่มากับคำขอ) ถ้ามี header เหล่านี้แต่ไม่มี XFF ที่ใช้ได้ → ปฏิเสธ (หน้าแสดง "ไม่ทราบ"); ไม่มี stamp หรืออ่านไม่ออก → ปฏิเสธ (fail closed); ช่วงที่ครอบทุกเลข (`/0`) ถูกปฏิเสธ และช่วงกว้างกว่า /8 (IPv4) หรือ /16 (IPv6) ขึ้นคำเตือน
- ปฏิเสธ = HTTP 403 หน้าไทย/อังกฤษสั้นๆ พร้อม IP ที่เห็น และ log หนึ่งบรรทัดต่อ IP ต่อนาที (เพดานรวม 20 บรรทัด/นาที)
- ความเสี่ยงที่เหลือ: ใครก็ตามที่เข้า `127.0.0.1:3100` บนเครื่อง host ได้ (หรือ container อื่นใน bridge เดียวกัน) ถือว่าเชื่อได้; ถ้า `tailscale serve` ไม่ตั้ง XFF ให้ (โค้ดของ Tailscale ตั้งเสมอสำหรับคำขอจาก tailnet) ค่าที่ client ส่งมาจะถูกใช้; WebSocket ของ HMR ใน dev ไม่ผ่าน proxy (prod ไม่มี WebSocket)

## 3.1 Database (PostgreSQL)

- **Dev:** `make up` จะรัน Postgres คู่กับแอป (เปิด port เฉพาะ `127.0.0.1:5432`) และสร้างฐานข้อมูล dev ให้ถ้ายังไม่มี
- **แยกฐานข้อมูล dev กับของจริง:** ชุด dev (Postgres + volume `pgdata` ของ project `english_zero_to_hero`) มี 2 ฐานข้อมูล: `english_zero_to_hero_dev` = dev, `english_zero_to_hero_dev_test` = integration test; **ของจริง `english_zero_to_hero` อยู่ในอีกชุดหนึ่ง** (project `ezh_prod`, volume `ezh_prod_pgdata`, ดูหัวข้อ 3.3) ชื่อ `english_zero_to_hero` ใน dev ถูกสงวนไว้และ `make db-reset` แตะได้เฉพาะชื่อลงท้าย `_dev`
- **Connection:** dev ใน Docker ใช้ `DATABASE_URL=postgres://ezh:ezh@postgres:5432/english_zero_to_hero_dev` (ตั้งใน `docker-compose.yml` service `app`); prod ใช้ `.../english_zero_to_hero`
- **Migrations:** แก้ `src/db/schema.ts` แล้วรัน `make db-generate` เพื่อสร้าง SQL จากนั้นรัน `make db-migrate` ห้ามแก้ตารางด้วยมือ ไฟล์ SQL อยู่ที่ `src/db/migrations/` (commit เข้า git) ตัวรัน migration คือ `src/db/migrate.ts` (`runMigrations(url)`) ใช้ซ้ำได้ทั้ง `make db-migrate`, เทสต์ และ production; รันซ้ำได้ปลอดภัย โฟลเดอร์ migration อ่านจาก `MIGRATIONS_DIR` (ค่าเริ่มต้น `src/db/migrations`) เส้นทาง migrate ของ prod: ดูหัวข้อ 3.3
- **Client:** `src/db/client.ts` มี `getDb()` ตัวเดียวต่อ process (เก็บไว้บน `globalThis` กัน connection รั่วตอน hot reload) อ่าน `DATABASE_URL` และ throw ถ้าไม่ได้ตั้งค่า ใช้ได้ฝั่ง server เท่านั้น
- **Integration test:** ใช้ฐานข้อมูล `english_zero_to_hero_dev_test` (ชื่อ dev + `_test`) ที่ global setup สร้างและ migrate ให้เอง ล้างข้อมูลก่อนทุกเทสต์ (`TRUNCATE` ทุกตารางใน schema `public`) และหลังจบ ไม่แตะฐานข้อมูล dev; Vitest แบ่งเป็น project `unit` (jsdom ไม่ใช้ DB) กับ `integration` (`*.int.test.ts`, node)
- **ใช้งานจริง:** รันบนเครื่องของผู้ใช้เอง ดู [DEPLOYMENT.md](DEPLOYMENT.md)
- **Backup:** `make prod-backup` (`pg_dump` แบบบีบอัดลง `backups/`, git ละเว้น) ดู [DEPLOYMENT.md](DEPLOYMENT.md)

## 3.2 PWA

เป้าหมายคือให้ติดตั้งลงมือถือ (Android, iOS) และคอมได้เหมือนแอปจริง ฝึกได้ทุกวันแม้ไม่มีเน็ต

**Manifest** (`src/app/manifest.ts`)
- `name: "English Zero to Hero"`, `short_name: "EZH"`, `display: "standalone"`, `start_url: "/today"`, `lang: "th"`
- ไอคอน 192/512 px + maskable และ `apple-touch-icon` สำหรับ iOS: วาดในโค้ดด้วย `next/og` (`src/lib/pwa/icon.tsx`, ตัว "EZ" เป็นรูป SVG จึงไม่ต้องโหลดฟอนต์) ไม่มีไฟล์ภาพใน repo สีที่ CSS variable ใช้ไม่ได้ (manifest, theme-color, ไอคอน) อยู่ใน `src/lib/pwa/brand-colors.ts` ที่เดียว ซึ่งเทสต์เทียบกับ token ใน `globals.css`
- `appleWebApp.statusBarStyle: "default"` (ห้าม `black-translucent`: หน้าไม่มี padding ด้านบนสำหรับ safe area)
- `shortcuts`: "บทเรียนวันนี้" (`/today`) และ "ทบทวนคำศัพท์" (`/review`)

**Service Worker** (`src/lib/sw/`, ตั้งแต่ 2026-12-07)

เขียนเองทั้งหมด ไม่ใช้ Serwist/Workbox และไม่มี dependency เพิ่ม เพื่อให้สั้น อ่านเข้าใจได้ และตรวจได้ด้วยเทสต์ หลักข้อเดียวที่สำคัญกว่าทุกอย่าง: **บั๊กของ service worker ต้องไม่มีทางทำให้แอปค้างอยู่ที่เวอร์ชันเก่าหรือเวอร์ชันที่เสีย** จึงเลือกทางที่น่าเบื่อและปลอดภัยทุกจุด

- **ไฟล์:** `strategy.ts` (ฟังก์ชันบริสุทธิ์ ตัดสินว่า request ไหนใช้วิธีไหน) และ `worker.ts` (`workerMain`, `killWorkerMain`) ไม่ถูกรันในแอป `script.ts` เอา source ของมัน (`Function.prototype.toString`) มาต่อเป็นข้อความ `/sw.js` จึงต้องไม่อ้างอะไรนอกตัวฟังก์ชัน (ไม่มี import, ไม่มีค่าระดับโมดูล) `script.test.ts` รันข้อความที่เสิร์ฟจริงกับ worker ปลอม (cache, เครือข่าย, event install/activate/fetch)
- **เสิร์ฟ:** `src/app/sw.js/route.ts` (render ต่อ request) `Content-Type: text/javascript`, `Cache-Control: no-cache`, `Service-Worker-Allowed: /` ผ่าน access guard (`src/proxy.ts`) เหมือนทุก request
- **เวอร์ชัน:** `next.config.ts` สร้าง id ใหม่ทุกครั้งที่ build (`EZH_BUILD_ID` = เวลา + เลขสุ่ม, ฝังตอน build; production build ที่ไม่มี id จะล้มตอน `next build` แทนที่จะใช้ "dev" เงียบๆ, `e2e/offline.spec.ts` ตรวจรูปแบบ id และว่า script ไม่มี helper ของ bundler ติดมา) อยู่ในข้อความ `/sw.js` build ใหม่ = script ใหม่ = เบราว์เซอร์ติดตั้ง worker ใหม่ ชื่อ cache ทุกอัน = `ezh-<version>-<ชนิด>`: `static`, `offline`, `meta` และสำเนาหน้า/payload `pages-<g>`, `rsc-<g>` (`g` = generation ข้างล่าง)
- **ลงทะเบียน:** `src/components/pwa/ServiceWorkerRegister.tsx` ใน root layout เฉพาะ production build (`next dev` ไม่ลงทะเบียน เพราะจะชนกับ Fast Refresh) `register("/sw.js", { scope: "/", updateViaCache: "none" })` ทุกครั้งที่โหลดหน้า (ทำให้เบราว์เซอร์เช็กเวอร์ชันใหม่ด้วย) ไม่มี UI
- **วงจรชีวิต:** install = precache เฉพาะหน้า `/~offline` และไฟล์ `/_next/static/...` ที่หน้านั้นอ้างถึง (ไฟล์ไหนโหลดไม่ได้ก็ข้าม แต่ถ้าหน้า offline ไม่ได้ 200 การติดตั้งล้ม worker เดิมหรือ "ไม่มี worker" อยู่ต่อ) แล้ว `skipWaiting()`; activate = ลบทุก cache ที่ไม่ใช่ของเวอร์ชันนี้ และ `pages-*`/`rsc-*` ของเวอร์ชันนี้ที่ไม่ใช่ generation ปัจจุบัน แล้ว `clients.claim()` (`skipWaiting`/`clients.claim` เหมือนเดิม)
- **Kill switch:** `SERVICE_WORKER=off` (อ่านต่อ request ไม่ต้อง build ใหม่, `src/lib/sw/switch.ts`; ค่าอื่นนอกจากว่าง/`on` ถือว่าปิด) `/sw.js` จะเป็น worker ที่ไม่จับ request ใดเลย ลบทุก cache แล้ว unregister ตัวเอง และหน้าเว็บจะ unregister แทนการลงทะเบียน วิธีใช้ใน [DEPLOYMENT.md](DEPLOYMENT.md) หัวข้อ 7
- **ข้อผิดพลาดภายใน worker:** ทุก request ที่ worker จับ ถ้าโค้ดของ worker เองโยน error จะตกไปใช้เครือข่ายตรงๆ เหมือนไม่มี worker แต่ถ้า**เครือข่าย**ล้มและไม่มีสำเนา จะล้มครั้งเดียว ไม่ลองเครือข่ายซ้ำ (ไม่ค้างสองรอบ)
- **เครือข่ายค้าง (timeout):** ใช้กับ "เปิดหน้า" และ payload RSC (`SOFT_TIMEOUT_MS` 7 วินาที, `HARD_TIMEOUT_MS` 20 วินาที ใน `src/lib/sw/script.ts`) server ที่ตอบภายใน 7 วินาทีชนะเสมอ เกิน 7 วินาทีและมีสำเนาของ request นั้น = ส่งสำเนา แต่ fetch ยังทำงานต่อ และเก็บคำตอบที่มาช้าไว้ (`waitUntil`) ครั้งหน้าจึงได้ของใหม่ เกิน 7 วินาทีและไม่มีสำเนา: หน้าเว็บรอต่อจนครบ 20 วินาทีแล้วแสดง `/~offline`; payload RSC รอเครือข่ายต่อไม่จำกัด (เหมือนไม่มี worker)

| Request | วิธี | หมายเหตุ |
|---|---|---|
| ไม่ใช่ GET, `/api/*`, ต่าง origin, `/sw.js` | ไม่จับเลย | คิวของแอปเอง (`src/lib/offline/http-sink.ts`) ส่งคำตอบซ้ำให้ คำตอบ API ที่เก็บไว้จะเป็นข้อมูลเท็จ |
| `/_next/static/*` (JS, CSS, ฟอนต์ ชื่อเป็น hash), `/manifest.webmanifest`, `/icon`, `/apple-icon`, `/icons/*` | Cache-first | ไม่เก็บคำตอบที่เป็น `text/html` (เช่น หน้า error ตอน server กำลังเริ่ม) เปลี่ยนเฉพาะเมื่อ build ใหม่ = worker ใหม่ที่ล้าง cache เดิม |
| เปิดหน้า (`request.mode === "navigate"`) | Network-first | ได้ 200 HTML จาก origin เดียวกัน = เก็บสำเนาใน `pages-<g>` (key ของหน้า = URL เท่านั้น, เก็บใหม่สุด 50 หน้า) เครือข่ายล้มหรือเกิน 7 วินาที = สำเนาของ URL นั้น ไม่มีสำเนา = `/~offline` (เครือข่ายล้มทันที หรือค้างครบ 20 วินาที) ถ้า server ตอบ (403 ของ access guard, 500, redirect) ส่งคำตอบนั้นไปตามจริง ไม่เก็บ และไม่เอาสำเนาเก่ามาบัง |
| payload ของการเปลี่ยนหน้าฝั่ง client (header `RSC: 1` หรือ `?_rsc=`) | Network-first | เก็บเฉพาะ 200 `text/x-component` ใน `rsc-<g>` key = request เต็ม (URL รวม `?_rsc=` และ header ของ router ที่อยู่ใน `Vary`) จึงคืนเฉพาะ request เดียวกันเท่านั้น (เก็บใหม่สุด 100) ไม่มีสำเนา = ปล่อยให้ล้ม แล้ว Next โหลดทั้งหน้าแทน (เข้ากฎ "เปิดหน้า") |
| อื่นๆ ทั้งหมด | ไม่จับ | |

**Generation: สำเนาของผู้เรียนคนหนึ่งไม่ลง cache ของการเข้าสู่ระบบครั้งถัดไป (2026-12-14, `docs/plans/login-plan.md` F.3, กลไกเดียว):** สำเนาหน้า/payload (ข้อมูลของผู้เรียน) อยู่ใน `ezh-<v>-pages-<g>` และ `ezh-<v>-rsc-<g>` ตัวเลข `g` เก็บใน cache `ezh-<v>-meta` (key `/~ezh-generation`, รอดการที่เบราว์เซอร์หยุดแล้วเริ่ม worker ใหม่) ทุก fetch ที่ worker จับและทุก `warm` จำ `g` ตอนเริ่ม และเก็บเฉพาะเมื่อ `g` ยังเป็นปัจจุบัน (เช็กก่อนเขียน และหลังเขียนถ้า `g` เปลี่ยนระหว่างนั้นลบ cache นั้นทิ้งทั้งก้อน) การอ่านสำเนาใช้ `g` ปัจจุบันเท่านั้น หน้าส่ง `postMessage({ type: "ezh-purge" }, [port])` (`src/lib/sw/purge.ts`, `purgePageCaches()`): worker เพิ่ม `g` ลบ `pages-*`/`rsc-*` ทุกตัวของเวอร์ชันนี้ แล้วตอบ `"done"` ทาง port (ไม่มี port ก็ล้าง) worker เขียนเลขใหม่ลง meta **ก่อน**ลบ (ถูกหยุดกลางทาง = เริ่มใหม่ด้วยเลขใหม่ และการอ่านเลขครั้งแรกหลังเริ่มลบ cache ของ generation อื่นที่เหลือ) เขียนเลขไม่ได้ = ตอบ `"failed"` โดยไม่เปลี่ยนอะไร หน้าไม่รอเกิน 3 วินาที: ได้ `failed`, ไม่มีคำตอบ (worker รุ่นเก่าที่ไม่รู้จัก `ezh-purge`) หรือส่งไม่ได้ = หน้าล้างเองแบบ kill switch (unregister + ลบทุก `ezh-*`, ผล `"cleared-by-page"`) ล้างไม่ได้ = `"not-purged"` ซึ่งผู้เรียก (login/logout ใน PR 4) ต้องไม่ไปต่อ ไม่มี worker = ไม่มีอะไรให้ล้าง หน้า offline และไฟล์ build ไม่มีข้อมูลผู้เรียนจึงไม่ถูกแตะ ใน PR 3 ยังไม่มีใครส่ง purge (หน้า login และปุ่มออกจากระบบใน PR 4) จึงเป็น `g = 0` เสมอ หน้าเก่ากับ worker ใหม่ (iPhone เก็บหน้าค้างไว้ข้ามการอัปเดต) ใช้ได้เพราะหน้าเก่าไม่ส่ง purge และ `ezh-warm` เหมือนเดิม หน้าใหม่กับ worker เก่า: purge หมดเวลา 3 วินาทีแล้วไปต่อ (worker เก่าถูกแทนด้วยตัวใหม่ทันทีที่ติดตั้งเสร็จ ซึ่งลบ cache ของเวอร์ชันเก่าทั้งหมด) ไม่มีข้อมูลผู้เรียนในชื่อ cache หรือ key

**เก็บบทเรียนวันนี้ล่วงหน้า (2026-12-08):** หน้าแรกมี `src/components/pwa/WarmLesson.tsx` ซึ่งส่ง `postMessage({ type: "ezh-warm", url: "/day/N" })` ให้ worker ที่ active (เฉพาะ production build, เฉพาะตอนออนไลน์, เฉพาะเมื่อหน้าแรกเสนอบทเรียน: ไม่ส่งเมื่อมีแบบทดสอบกั้นหรือเรียนครบแล้ว) worker (`warm` ใน `worker.ts`) รับเฉพาะ path รูป `/day/<เลข>` ของ origin ตัวเอง โหลดหน้า เก็บลง cache ของหน้า (generation ตอนเริ่ม warm: มี purge ระหว่างนั้น = ไม่เก็บ) เมื่อได้ 200 HTML ธรรมดา (redirect ของวันล็อก, 403, 500 ไม่เก็บ) และเก็บไฟล์ `/_next/static/...` ที่หน้านั้นอ้างถึง ล้มเหลว = เงียบ สำเนาเก่าอยู่ต่อ ผล: บทเรียนวันนี้เปิดได้แม้เน็ตหลุดหลังจากเปิดหน้าแรก (การแตะ "เริ่มบทเรียน" ตอนออฟไลน์: คำขอ RSC ล้ม Next จึงโหลดหน้าเต็ม ซึ่งได้สำเนานี้) คำตอบเข้าคิวออฟไลน์ตามปกติ ข้อจำกัด: โค้ดที่หน้าโหลดทีหลัง (dynamic import) ที่ไม่ถูกเอ่ยถึงใน HTML จะไม่ถูกเก็บ; เก็บเฉพาะวันปัจจุบัน ไม่ใช่วันถัดไป (วันถัดไปเปิดเมื่อ server บันทึกการจบบท)

ข้อจำกัดที่รู้: หน้าที่เปิดจากสำเนาขณะออฟไลน์แสดงตัวเลขความคืบหน้า (สตรีค วันที่ ฯลฯ) ณ ตอนที่เก็บ ไม่ใช่ล่าสุด (ยอมรับได้) หน้าที่ไม่เคยเปิดใช้ออฟไลน์ไม่ได้ (ยกเว้นบทเรียนวันนี้ ซึ่งหน้าแรกเก็บให้ล่วงหน้า ดูด้านบน) เมื่อเครือข่ายค้าง (คอมที่บ้านหลับ) หน้าที่มีสำเนาเปิดได้หลังรอ 7 วินาที หน้าที่ไม่มีสำเนารอ 20 วินาที server ที่ช้ากว่า 7 วินาทีแต่ยังทำงาน (เช่น เพิ่งเริ่ม) จะได้สำเนาเก่าไปหนึ่งครั้ง iOS อาจลบ cache ของเว็บที่เปิดใน Safari (ไม่ได้ติดตั้งลงหน้าจอโฮม) เมื่อไม่ได้ใช้ราว 7 วัน หน้าที่เก็บไว้จึงหายได้ deploy ใหม่ล้าง cache ทั้งหมด หน้าที่เคยเก็บไว้ต้องเปิดออนไลน์อีกครั้งหลังอัปเดตจึงจะใช้ออฟไลน์ได้

**ใช้งานออฟไลน์**
- เมื่อออนไลน์ แอปจะ**ดาวน์โหลดบทเรียน 7 วันถัดไป** (JSON + เสียง) และคำศัพท์ที่ถึงกำหนดทบทวนเก็บไว้ล่วงหน้า
- ผลการทำแบบฝึก (attempts), การทบทวน SRS, ชุดคำเสริม และคำขอจบ (บทเรียน, เล่นซ้ำ, แบบทดสอบ, ทวนคำ) เก็บไว้ในคิวบนเครื่องนี้ (IndexedDB, ตั้งแต่ 2026-12-07) แล้วส่งขึ้น server เมื่อกลับมาออนไลน์ (event `online`) หรือ**ตอนเปิดแอปครั้งถัดไป ไม่ว่าจะเปิดหน้าไหน** ปิดแอปแล้วรายการไม่หาย กติกาอยู่ที่หัวข้อ 5.1 "กติกาของคิว offline" **ไม่มี Background Sync:** iOS ไม่รองรับ คิวจึงส่งเฉพาะตอนแอปเปิดอยู่ ไฟล์เสียงที่อัดยังไม่เก็บ (v1 อัดแล้วฟังในเบราว์เซอร์เท่านั้น)
- ทุกรายการในคิวมี `client_id` (uuid) เพื่อให้ server ไม่บันทึกซ้ำ
- **คิวผูกกับผู้เรียน (2026-12-14, `docs/plans/login-plan.md` F.2):** ทุก record เก็บผู้เรียนที่บันทึก sink ส่งเฉพาะของผู้เรียนของหน้า และทุกคำขอ API จากหน้ามี header `learner-claim` รายละเอียดที่หัวข้อ 5.1 "กติกาของคิว offline"
- ฟีเจอร์ที่ต้องใช้เน็ต (AI Tutor, ให้คะแนนการออกเสียง) จะแสดงว่า "ต้องใช้อินเทอร์เน็ต" และเก็บเสียงไว้ส่งตรวจทีหลังได้

**แจ้งเตือน (Web Push)**
- ผู้ใช้เลือกเวลาเตือนฝึกเอง (เช่น 20:00) cron ฝั่ง server จะส่ง push ตาม timezone ของแต่ละคน
- ประเภทการแจ้งเตือน: เตือนฝึกประจำวัน, streak ใกล้หลุด, คำศัพท์ถึงกำหนดทบทวน
- iOS ส่ง push ได้เฉพาะเมื่อ**ติดตั้งลงหน้าจอโฮมแล้ว** (iOS 16.4 ขึ้นไป) แอปจึงต้องมีหน้าสอนวิธีติดตั้งบน iOS

**การติดตั้ง**
- Android/Desktop: ดักจับ `beforeinstallprompt` แล้วแสดงปุ่ม "ติดตั้งแอป" หลังเรียนจบบทแรก
- iOS: แสดงคำแนะนำ "แชร์ → เพิ่มไปยังหน้าจอโฮม"

**ข้อควรรู้**
- อัดเสียง (MediaRecorder) ใน PWA ใช้ได้ทุกแพลตฟอร์ม แต่ iOS Safari จะได้ไฟล์ `audio/mp4` แทน `audio/webm` ฝั่ง server ต้องรองรับทั้งสองแบบ
- **Record & Compare v1 (`src/lib/recording/`, `src/components/recording/`):** เลือก mime ด้วย `MediaRecorder.isTypeSupported` ตามลำดับ webm/opus → webm → mp4 → ogg/opus (ไม่มีที่รองรับ = ให้เบราว์เซอร์เลือก) เสียงเป็น Blob + object URL ในแท็บเท่านั้น: ไม่ผ่านคิว offline ไม่มี API ไม่เขียน `recordings`/`data/recordings/` ไม่แตะ service worker ปล่อยไมค์ (หยุดทุก track) ทันทีที่หยุดอัด/ผิดพลาด/unmount, revoke URL เมื่ออัดใหม่/unmount; บล็อกถูก remount ด้วย `key` (id ของข้อ, คำ) จึงทิ้งเสียงเมื่อเปลี่ยนข้อ หยุดเองที่ `MAX_RECORDING_SECONDS` (30) **ไม่เล่นสองเสียงพร้อมกัน:** หน้าที่มีบล็อกต้องห่อด้วย `<PlaybackScope>` ซึ่งครอบ `AudioSource` เดิม: ทุกครั้งที่ต้นฉบับเล่น (เช่น `PlayButtons`) จะเรียก listener ก่อน บล็อกจึงหยุดอัดและหยุดเสียงของเรา ส่วนบล็อกเรียก `source.stop()` ก่อนอัดและก่อนเล่นเสียงของเรา บล็อกที่อยู่นอก scope จะไม่แสดง (กันลืม) ข้อที่ซ่อนผลตรวจ (`reveal=false`: แบบทดสอบประจำเดือน, บททดสอบจุดอ่อน) ไม่แสดงบล็อก
- Service Worker และไมโครโฟนต้องใช้ HTTPS (ยกเว้น `localhost`)
- ทดสอบด้วย Lighthouse PWA audit ใน CI

## 3.3 Production stack (self-host)

ใช้งานจริงด้วย `docker-compose.prod.yml` (แยกจาก `docker-compose.yml` เพื่อให้ network, volume และชื่อ container ไม่ปนกับ dev) เรียกผ่าน `make prod-*` เท่านั้น (ดู [DEPLOYMENT.md](DEPLOYMENT.md) สำหรับวิธีใช้)

| ส่วน | รายละเอียด |
|---|---|
| Image | `Dockerfile` target `prod`: build ด้วย `NODE_ENV=production` (`next build`, `output: "standalone"`) แล้วคัดลอกเฉพาะ standalone server + `.next/static` + `public/` + `content/` + `migrate.mjs` + `migrations/` ไม่มี pnpm/dev dependency รันเป็น user `node` (uid 1000) healthcheck `GET /api/health` |
| เนื้อหาบทเรียน | อ่านจากดิสก์ที่ `<cwd>/content` (`src/lib/content/repo.ts`) standalone `server.js` รันด้วย cwd `/app` จึงใช้ `/app/content` ที่ฝังใน image; ฟอนต์ self-host ถูกคัดลอกไป `.next/static/media` ตามปกติ (ตรวจแล้วว่าใช้กับ standalone ได้) |
| การเรียก `fs.readdirSync` ใน loader/repo | ใส่ `/*turbopackIgnore: true*/` กันคำเตือน "Dynamic filesystem access" (ไม่งั้น standalone จะ trace ทั้งโปรเจกต์เข้า image) |
| Migration | service `migrate` (one-shot, image เดียวกัน) รัน `node migrate.mjs` = `scripts/db-migrate.ts` ที่ bundle ด้วย esbuild (รวม drizzle + postgres ไว้ในไฟล์เดียว ไม่ต้องใช้ tsx/node_modules) อ่าน SQL จาก `MIGRATIONS_DIR=/app/migrations` `app` มี `depends_on: migrate: service_completed_successfully` จึงรันก่อนแอปเริ่มทุกครั้ง; รันซ้ำได้ ไม่ทำลายข้อมูล (`make prod-migrate` รันเอง) |
| ฐานข้อมูล | postgres:17 ของตัวเอง volume `ezh_prod_pgdata` ฐานข้อมูล `POSTGRES_DB` (ค่าเริ่มต้น `english_zero_to_hero`) ไม่เปิด port ออก host |
| Config | `.env.prod` (git ละเว้น; `.env.prod.example` อยู่ใน git) `POSTGRES_PASSWORD` ต้องไม่ใช่ค่าตัวอย่าง ยาว ≥ 16 ตัวและใช้เฉพาะ `A-Za-z0-9_-` ตรวจโดย `scripts/prod/check-env.sh` ก่อนทุกคำสั่ง `make prod-*` ที่แตะ stack |
| Port | `127.0.0.1:3100` (`APP_BIND`, `APP_PORT`) ผ่าน `tailscale serve` ตามแผนใน DEPLOYMENT.md; dev ใช้ 3000 จึงรันพร้อมกันได้ |
| Restart | `restart: unless-stopped` บน app และ postgres: กลับมาเองเมื่อ Docker ถูกเปิด (ถ้ายังรันอยู่ตอน Docker หยุด) ไม่ใช่การเปิดตอนบูต เพราะ Docker เองไม่ได้ตั้ง enable; `make prod-down` ลบ container จึงไม่กลับมา |
| Backup | `scripts/prod/backup.sh`, `restore.sh`, `prune-backups.sh` (POSIX sh, ทดสอบใน `scripts/prod/prod-scripts.test.ts`) |
| CI | job `prod-image` ใน `.github/workflows/ci.yml`: build target `prod`, `make prod-up` กับ postgres ชั่วคราว, `scripts/prod/smoke.sh` |
| ทดลองแบบไม่แตะของจริง | `make prod-up PROD_ENV=.env.stage PROD_PROJECT=ezh_stage` (ไฟล์ env, project, ฐานข้อมูล และ port แยก) แล้ว `make prod-down PROD_ENV=... PROD_PROJECT=...` |

## 4. Data Model (ข้อมูลผู้ใช้)

```
-- บัญชีและการเข้าสู่ระบบ (`src/db/auth-schema.ts`, docs/plans/login-plan.md ข้อ B, migration 0014):
user           id text PK, name text, email text NULL UNIQUE (+ unique lower(email); แถว local คงค่าเดิม), email_verified bool, image text,
               created_at/updated_at timestamptz default now(),
               login_name text NULL (ชื่อที่แสดง), login_key text NULL UNIQUE (ชื่อที่ใช้เทียบ; NULL = ยังเข้าสู่ระบบไม่ได้),
               is_owner bool NOT NULL default false, UNIQUE INDEX user_one_owner ON (is_owner) WHERE is_owner (เจ้าของได้คนเดียว),
               CHECK(login_name กับ login_key เป็น NULL พร้อมกันหรือมีค่าพร้อมกัน)
user_password  user_id PK FK→user cascade, hash text CHECK(LIKE 'scrypt$%'), changed_at timestamptz
               -- import เป็นค่าได้เฉพาะ src/lib/auth/**, src/db/queries/auth.ts, scripts/users.ts (ESLint) และไฟล์ที่ได้รับยกเว้นเดิมของ srs
sessions       id text PK CHECK(~ '^[0-9a-f]{64}$') (= sha256 ของ token; token อยู่ใน cookie เท่านั้น), user_id FK→user cascade,
               created_at, last_seen_at, expires_at timestamptz NOT NULL, INDEX(user_id)

profiles       user_id PK→user, display_name, start_date date, current_day int, timezone text, accent text(us|uk), updated_at
progress       user_id, day int, status text(not_started|in_progress|done), score double, started_at timestamptz, completed_at timestamptz, updated_at
               PK(user_id, day), CHECK(status='done' ⇒ completed_at NOT NULL)
attempts       id uuid PK (สร้างฝั่ง client เพื่อกันบันทึกซ้ำตอน sync), user_id, exercise_id text, day int, skill text, exercise_type text,
               correct bool, score double, duration_ms int, tags text[], source text(lesson|drill|retest|checkpoint|practice|checkpoint_retake, CHECK attempts_source_valid), session_id uuid,
               attempt_no smallint NOT NULL DEFAULT 1 CHECK(1..2) (1 = ตอบครั้งแรก, 2 = รอบทวนท้ายบท), answer jsonb, created_at timestamptz
               score เป็นเศษส่วน 0..1 เสมอ (progress.score ก็เช่นกัน); null = ระบบตรวจไม่ได้ (พูดประเมินตัวเอง, free_write)
               skill = pronunciation|listening|speaking|reading|writing|vocabulary
               INDEX(user_id, created_at), INDEX(user_id, exercise_id), INDEX(user_id, skill, created_at), INDEX(user_id, source, created_at), INDEX(user_id, day), INDEX(user_id, session_id), GIN(tags)
srs_cards      user_id, vocab_id text, direction text(en_th|th_en|listen_spell|speak),
               due timestamptz, stability double, difficulty double, scheduled_days int, learning_steps smallint, elapsed_days int,
               reps int, lapses int, state smallint, last_review timestamptz, created_at, updated_at
               PK(user_id, vocab_id, direction), INDEX(user_id, due)
srs_reviews    id uuid PK (สร้างฝั่ง client), user_id, vocab_id text, direction text, rating smallint(1..4), reviewed_at timestamptz,
               duration_ms int, state_before jsonb, state_after jsonb, session_id uuid, created_at timestamptz
               INDEX(user_id, reviewed_at), INDEX(user_id, vocab_id, direction, reviewed_at), INDEX(user_id, session_id),
               FK(user_id, vocab_id, direction) -> srs_cards ON DELETE CASCADE
recordings     id uuid PK, user_id, exercise_id text, day int, tags text[], object_key text, pron_score jsonb, created_at timestamptz
streaks        user_id PK, current int, longest int, last_active_date date, freezes_left int, updated_at
               (คำนวณใหม่จาก activity_days ทุกครั้งที่ touchStreak: current = ช่วงวันติดกันที่จบที่วันล่าสุดที่มีกิจกรรม, ไม่ขึ้นกับลำดับที่ข้อมูลมาถึง)
activity_days  user_id FK cascade, local_date date, source text default 'lesson' CHECK(lesson|practice|review|checkpoint), PK(user_id, local_date)  -- หนึ่งแถวต่อวันปฏิทินท้องถิ่นที่มีกิจกรรม (จบบท, เล่นบทเดิมซ้ำทั้งบทจนจบ = practice; ทวนคำศัพท์ครบ = review; สอบแบบทดสอบประจำเดือนจบหนึ่งรอบ = checkpoint) source เป็นของกิจกรรมแรกของวัน
checkpoint_results  id uuid PK (= sessionId ของรอบสอบ สร้างที่ client กันบันทึกซ้ำ), user_id FK cascade, after_day int (30,60..360), score double 0..1 (ตรึงตอนจบ), skills jsonb (CheckpointSkillResult[]), started_at, completed_at timestamptz, created_at
               INDEX(user_id, after_day, completed_at), CHECK(after_day 30..360 และหาร 30 ลงตัว), CHECK(score 0..1), CHECK(completed_at >= started_at)  -- หนึ่งแถวต่อรอบสอบที่จบ (docs/plans/checkpoint-plan.md); `passed` ไม่เก็บ คำนวณจาก score ด้วย `isCheckpointPass()`
check_ins      user_id FK cascade, local_date date, id uuid UNIQUE (request id จาก client), checked_in_at timestamptz, source text CHECK(button|backfill), created_at
               PK(user_id, local_date)  -- เช็คอินวันละครั้งตามวันท้องถิ่น = 1 แต้ม; ไม่เกี่ยวกับ streak; backfill = วันใน activity_days ที่ migration 0009 เติมให้
jigsaw_pieces  user_id FK cascade, picture smallint CHECK(1..999) (เลข n ของภาพคำศัพท์; เดิมชื่อ week, migration 0010 เปลี่ยนชื่อโดยเก็บแถวเดิม), piece smallint CHECK(0..8), id uuid UNIQUE (request id จาก client), cost smallint CHECK(> 0) (ราคาตอนซื้อ), bought_at timestamptz
               PK(user_id, picture, piece)  -- หนึ่งแถวต่อชิ้นจิ๊กซอว์ที่ซื้อ; แต้มไม่มีตารางยอดรวม: คำนวณใน getRewards (docs/PROGRESS.md หัวข้อ 8)
jigsaw_solved  user_id FK cascade, picture smallint CHECK(1..999), id uuid UNIQUE (request id ของการทาย), pieces_open smallint CHECK(0..9) (ชิ้นที่เปิดอยู่ตอนทายถูก), solved_at timestamptz
               PK(user_id, picture)  -- หนึ่งแถวต่อภาพที่ทายถูก (migration 0011); ทายผิดไม่บันทึก
ai_calls       id uuid PK, user_id FK NULL ON DELETE SET NULL (NULL = ผู้เรียนที่ลบแล้ว: แถวอยู่ต่อเพื่อยอดของบ้าน, migration 0015), feature text CHECK(writing|conversation|eval), model text CHECK(<> '') (โมเดลที่ตอบจริง; error ที่ไม่มี message = โมเดลที่ขอ), input_tokens/output_tokens/cache_read_tokens/cache_write_tokens int CHECK(>= 0), cost_micro_usd bigint CHECK(>= 0), outcome text CHECK(ok หรือ code ของ port รวม ai_cap_reached), created_at, finished_at timestamptz NULL (NULL = กำลังเรียกอยู่: marker ของ rate limit, migration 0013)
               INDEX(user_id, created_at)  -- หนึ่งแถวต่อการเรียก Claude ทุกผลลัพธ์ (migration 0012) ไม่มีข้อความของผู้เรียนหรือคำตอบของโมเดล (docs/plans/ai-plan.md 3.7)
push_subscriptions  id uuid PK, user_id, endpoint text UNIQUE, p256dh text, auth text, created_at timestamptz
reminder_settings   user_id PK, enabled bool, remind_at time, types text[], updated_at
```

- `user_id` ทุกตารางที่ไม่ใช่ `user` เป็น FK ไปที่ `user.id` แบบ `ON DELETE CASCADE`
- `jsonb` ใช้เก็บข้อมูลที่โครงสร้างต่างกันตาม exercise type (คำตอบ, คะแนนการออกเสียงรายเสียง)
- `object_key` คือ path ของไฟล์ใน `data/recordings/` ไม่ได้เก็บไฟล์เสียงใน Postgres

**ค่า default และ constraint ที่ spec ไม่ได้ระบุ (เลือกไว้ใน PR `feat/m0-db-schema`)**

- **ชุดค่าที่กำหนดไว้ตายตัว** (`accent`, `progress.status`, `direction`, `attempts.skill`, `attempts.source`) เป็น `text` + CHECK ไม่ใช้ pg enum (เพิ่มค่าทีหลังแค่แก้ constraint) ฝั่ง TypeScript ใช้ `$type<...>()` ให้แคบ ค่าที่ไม่รู้จักจึงถูกปฏิเสธด้วย error 23514
- `score`, `stability`, `difficulty` เป็น `double precision` (ไม่ใช้ `real` เพื่อกันค่าคลาดเคลื่อน)
- ทุกตารางที่มี `created_at`: `timestamptz NOT NULL DEFAULT now()`; `updated_at` (`NOT NULL DEFAULT now()`) อยู่ที่ `profiles`, `progress`, `srs_cards`, `streaks`, `reminder_settings` แอปเป็นคนอัปเดตค่าตอนเขียน ไม่มี trigger
- ทุก `user_id` เป็น `text NOT NULL` FK `ON DELETE CASCADE`
- `user`: unique ทั้ง `email` และ unique index บน `lower(email)` (อีเมลซ้ำแบบตัวพิมพ์เล็กใหญ่ไม่ได้) ตั้งแต่ migration 0014 `email` เป็น NULL ได้ (ผู้เรียนที่เพิ่มทีหลังไม่มีอีเมล)
- `profiles`: `display_name` nullable, `start_date` NOT NULL ไม่มี default (ผู้เรียนเลือกตอน onboarding), `current_day` default 1 + CHECK 1..365, `timezone` NOT NULL default `Asia/Bangkok`, `accent` NOT NULL default `us`
- `progress`: `status` default `not_started`; `score`, `started_at`, `completed_at` nullable; CHECK `day` 1..365; CHECK `status = 'done'` ต้องมี `completed_at` (ไม่ได้ CHECK ช่วงของ `score` เพราะยังไม่ได้กำหนดสเกล)
- `attempts`: `id` default `gen_random_uuid()` (client ส่ง id มาเองได้); NOT NULL: `day` (CHECK 1..365), `skill`, `exercise_type`, `correct`; `tags` default `{}` (รายการสิ่งที่ข้อนี้ฝึก เช่น `phoneme:ae`, `vocab:v-cat` ดู [PROGRESS.md](PROGRESS.md)); `source` default `lesson`; `duration_ms` nullable + CHECK >= 0; `session_id`, `score`, `answer` nullable
- `srs_cards`: `due` default `now()` (การ์ดใหม่ถึงกำหนดทันที), `stability`/`difficulty` NOT NULL default 0, `scheduled_days`/`learning_steps`/`elapsed_days`/`reps`/`lapses` default 0 + CHECK >= 0 (ชื่อคอลัมน์ตามการ์ด FSRS ของเรา ไม่ใช่ object ของ library), CHECK `stability`/`difficulty` >= 0, `state` default 0 + CHECK 0..3 (New/Learning/Review/Relearning, ชนิด TypeScript `0|1|2|3`), `last_review` nullable, `created_at` NOT NULL default `now()` (migration 0004)
- `srs_reviews`: 1 แถวต่อการทบทวน 1 ครั้ง `id` default `gen_random_uuid()` (client ส่งมาเองได้), `rating` CHECK 1..4, `reviewed_at` NOT NULL ไม่มี default, `state_after` NOT NULL, `state_before` และ `duration_ms` nullable (+ CHECK >= 0), `session_id` uuid nullable + index `(user_id, session_id)`, FK `(user_id, vocab_id, direction)` → `srs_cards` ON DELETE CASCADE (รีวิวต้องมีการ์ด; migration 0004)
- `recordings`: `id` default `gen_random_uuid()`; `object_key` NOT NULL; `pron_score` nullable (ยังไม่ได้ให้คะแนน); `day` nullable + CHECK 1..365; `tags` default `{}`
- `streaks`: `current`/`longest`/`freezes_left` NOT NULL default 0 + CHECK >= 0; `last_active_date` nullable
- `push_subscriptions`: `id` default `gen_random_uuid()`; `p256dh`, `auth` NOT NULL
- `reminder_settings`: `enabled` default false, `remind_at` NOT NULL default `20:00`, `types` NOT NULL default `{}`

**บันทึกการใช้ AI และกฎเรื่องเงิน (docs/plans/ai-plan.md 3.7):** เงินเป็นจำนวนเต็มหน่วย micro-USD (1 USD = 1,000,000) เสมอ ห้ามใช้ float ทั้งใน DB (`bigint`) และในโค้ด `costMicroUsd(model, usage)` (`src/lib/ai/pricing.ts`) คำนวณด้วย BigInt จากราคาหน่วย nano-USD ต่อ token แล้วปัดขึ้นครั้งเดียว (ประมาณสูงได้ ต่ำไม่ได้) ตารางราคาครบทุก `AiModel` บังคับด้วย type โมเดลที่ไม่รู้จัก (เช่น fallback ฝั่ง server) คิดราคาสูงสุดที่รู้จัก ทุกการเรียกต้องผ่าน `meteredComplete` (`src/lib/ai/ledger.ts`): ถ้าตั้ง `AI_MONTHLY_CAP_USD` เทียบยอดที่บันทึกของ**ทั้งบ้าน** (ทุกผู้เรียน แถวของผู้เรียนที่ลบแล้ว และ eval) ในเดือนปฏิทินตามเขตเวลาของ profile เจ้าของก่อน (`docs/plans/ai-plan.md` 3.14) (ถึง/เกิน = `ai_cap_reached` ไม่เรียก port) แล้วเรียก port และเขียนแถว `ai_calls` ทุกผลลัพธ์ (error ที่ API ส่ง message กลับมา เช่น ตัดกลางทางหรือปฏิเสธ คิดราคาจาก `usage` ที่มากับ error; error ที่ไม่มี message = cost 0) การเรียกที่กำลังทำอยู่ไม่ถูกนับ การเรียกพร้อมกันจึงเกินวงเงินได้ไม่เกินค่าของตัวเอง เขียน ledger ไม่สำเร็จ = ผู้เรียนยังได้คำตอบ และ server log หนึ่งบรรทัด (feature, model, outcome, cost, code ของ error) ไม่มีข้อความ `budget.ts` และ `ledger.ts` เป็น server เท่านั้น (`src/lib/client-safe.test.ts`) **หน้าตั้งค่าอ่าน `ai_calls` (PR 9):** `getAiSpendSummary(db, viewer, …)` (`src/lib/ai/spend-summary.ts`, server เท่านั้น) รวมยอดเดือนนี้และเดือนก่อนด้วยเดือนและเงื่อนไขเดียวกับวงเงิน (ตรงกันถึง micro-USD) **ใครเห็นอะไรตัดสินที่นี่จากธง `is_owner` ของบัญชีใน session:** เจ้าของเห็นยอดของบ้านและยอดต่อคน ผู้เรียนอื่นเห็นเฉพาะแถวของตัวเองและแค่ว่าวงเงินของบ้านตั้งไว้/ถึงแล้วหรือไม่ (login plan G, M4) หน้า `/settings` อ่านใน server component เดียวกับ profile (ไม่มี fetch ไม่มี route) และแสดงเมื่อฟีเจอร์ใดเปิดหรือมีแถว (`docs/plans/ai-plan.md` 3.13) **Route ตรวจงานเขียน `POST /api/ai/writing-feedback` (PR 5, ยังไม่มีหน้าจอ):** handler `src/lib/server/writing-feedback-handler.ts`, สัญญา `src/lib/writing-feedback/contract.ts` (client-safe) หาโจทย์ ระดับ และคำเป้าหมายจาก `content/` เอง ไม่ผ่านคิวออฟไลน์ (ข้อยกเว้นที่ตั้งใจ: คำขอ AI ที่เข้าคิวไว้ไม่มีประโยชน์และเสียเงิน) เขียนเฉพาะ `ai_calls` (คำแนะนำเท่านั้น ไม่แตะคะแนน จุดอ่อน พัฒนาการ ระดับ แต้ม) ไม่เก็บและไม่ log ข้อความ ก่อนเรียก: ธุรกรรมสั้นใต้ล็อกแถว profile ตรวจวันที่เปิดได้, rate limit ต่อผู้เรียน (`src/lib/ai/rate-limit.ts`), วงเงินของบ้าน (เมื่อตั้งวงเงิน: ใต้ advisory transaction lock ของบ้าน `lockHouseholdCap` ที่ได้หลังล็อก profile เสมอ จึงเกินวงเงินได้ไม่เกินราคาสูงสุดของการเรียกหนึ่งครั้งแม้สองคนเรียกพร้อมกัน) แล้วแทรกแถว `finished_at` NULL เป็น marker ว่ากำลังเรียก (หมดผลหลัง 60 วินาที; การเรียกถูกตัดที่ 50 วินาที) ไม่ถือ lock ระหว่างเรียก API รายละเอียดใน `docs/plans/ai-plan.md` 3.9 **Route บทสนทนา `POST /api/ai/conversation` (PR 7, ยังไม่มีหน้าจอ):** handler `src/lib/server/conversation-handler.ts`, สัญญา `src/lib/conversation/contract.ts` (client-safe), prompt/schema ใน `src/lib/ai/conversation/` ฝึกเท่านั้น เขียนเฉพาะ `ai_calls` server ไม่เก็บบทสนทนา (stateless) client ส่ง history มาและ server จำกัด/ไม่เชื่อ (จำนวนบรรทัด ความยาว การสลับ learner→ai, ครบ 8 รอบ = `conversation_over`) ทุกบรรทัดไปถึงโมเดลเป็นข้อมูลในบล็อกเดียว ไม่ใช่ assistant turn ทั้งสอง route ใช้ `src/lib/server/ai-call.ts` (`gatedAiCall`: ล็อก วันที่เปิดได้ rate limit วงเงิน marker การเรียกพร้อม deadline ledger log) ร่วมกัน: 1 การเรียกพร้อมกันรวมทุกฟีเจอร์ ต่อชั่วโมงแยกฟีเจอร์ (งานเขียน 20 บทสนทนา 24) รายละเอียดใน `docs/plans/ai-plan.md` 3.10 และ `runJsonRoute` รับ `headers` เพิ่มจาก handler ได้ (เช่น `Retry-After`) แต่ `Cache-Control: no-store` ชนะเสมอ

**แต้มและจิ๊กซอว์ (Milestone 4, docs/PROGRESS.md หัวข้อ 8):** แต้มไม่ถูกเก็บเป็นยอด แต้มจากบทเรียนคำนวณจาก `progress` (5 × บทที่ `done`) ธุรกรรมจบบทจึงไม่เปลี่ยน แต้มจากเช็คอินนับแถว `check_ins` และแต้มที่ใช้คือผลรวม `jigsaw_pieces.cost` ทั้งหมดอ่านด้วย `getRewards(db, userId, now, pictures)` (`src/db/queries/rewards.ts`; `pictures` ต้องส่งเสมอ ไม่มีค่าเริ่มต้นที่อ่านไฟล์ภาพ) ซึ่งคืนภาพปัจจุบันด้วย (`open` + `n`, หรือเหตุที่ไม่มี: `all_solved` / `finish_day` + วัน), ชิ้นที่เปิดบนภาพนั้น และรายการภาพที่ทายถูก กฎที่ไม่ใช้ฐานข้อมูล (ตัวเลข, เลเวล, ภาพปัจจุบัน `pictures.ts`, การเทียบคำทาย `guess.ts`, zod contract ของสาม route) อยู่ใน `src/lib/rewards/` ซึ่งเป็น client-safe (อยู่ในรายการของ `src/lib/client-safe.test.ts`) **Route (มีแล้ว, หน้าจอ: หน้าแรกและ `/rewards`):** `POST /api/rewards/check-in`, `POST /api/rewards/pieces` และ `POST /api/rewards/guess` เป็น route บางๆ ผ่าน `runJsonRoute` ส่วน logic อยู่ที่ `src/lib/server/rewards-handler.ts` รูปแบบคำขอ/คำตอบอยู่ใน `src/lib/rewards/contract.ts` และรายละเอียดทุกคำตอบอยู่ใน `docs/FEATURE_MAP.md` (ตาราง API) เช็คอิน: เวลา client ถูก clamp แบบเดียวกับการจบบท แล้วใช้วันท้องถิ่นในเขตเวลาของ profile หนึ่งแถวต่อวัน (PK) ไม่แตะ streak และไม่อ่านไฟล์ภาพเลย (ไฟล์ภาพพังก็ยังเช็คอินได้) ซื้อชิ้นและทายคำ: ธุรกรรมเดียวที่ล็อกแถว profile `FOR UPDATE` ก่อน (ลำดับล็อกเดียวกับการจบบท) แล้วอ่านยอดและภาพปัจจุบันด้วย `getRewards(tx, ...)` ภายในล็อก (`getRewards` เองไม่ล็อก ใช้แสดงผลเท่านั้น) ซื้อพร้อมกันสองคำขอที่แต้มพอชิ้นเดียวจึงสำเร็จได้ชิ้นเดียว และซื้อชิ้นพร้อมกับทายถูก ชิ้นนั้นจะถูกนับใน `pieces_open` หรือถูกปฏิเสธ `not_current_picture` อย่างใดอย่างหนึ่งเสมอ (เทสต์ด้วยสองการเชื่อมต่อจริง และเมื่อเอาล็อกออก เทสต์เหล่านี้ล้ม) ราคาตรึงไว้ที่ `jigsaw_pieces.cost` **id ชนกัน:** id ที่เก็บไว้แล้วของผู้ใช้คนเดียวกันถือว่าเป็นคำขอที่ทำไปแล้ว ตอบจากแถวที่เก็บไว้ (เช็คอิน `created:false` พร้อมวันที่เก็บไว้, ชิ้นจิ๊กซอว์ `duplicate` พร้อม picture/piece ที่เก็บไว้, ทายคำ: คำตอบถูกชุดเดิม) ไม่ว่า body ใหม่จะเป็นอะไร ส่วน id ที่เป็นของผู้ใช้อื่นตอบ 409 `id_conflict` (ไม่ใช่ 500) **ภาพ (มีแล้ว 106 ภาพ, แสดงใน `/rewards`):** `content/jigsaw/NNN-<word>.json` เป็นภาพการ์ตูนของคำศัพท์หนึ่งคำ วาดด้วย SVG path บน viewBox 300×300 สีเป็นชื่อ token (ไม่ใช่สีจริง) ตัวแสดงผลจึงใช้ `var(--<token>)` และตามธีมได้เอง server อ่านทั้งชุดด้วย `getJigsawCollection()` (`src/lib/content/repo.ts`; ชุดที่ผิดกฎใดๆ = throw การซื้อ/ทายจึงตอบ 500 ซึ่งคิวออฟไลน์ส่งซ้ำ ไม่ใช่ 409 `no_picture` ที่คิวจะทิ้ง) **คำตอบไม่ออกจาก server ก่อนทายถูก:** หน้าจอต้องรับภาพผ่าน `getPictureView` (`src/lib/server/jigsaw-view.ts`) ซึ่งให้เฉพาะภาพปัจจุบันหรือภาพที่ทายถูกแล้ว (อย่างอื่น null) และตัด `word`, `accept`, `meaningTh`, `fromDay` ออกจนกว่าจะทายถูก ส่วนหน้า `/rewards` ไม่ใช้ `getPictureView` กับภาพปัจจุบัน: `buildRewardsPage` (`src/lib/server/rewards-page.ts`) ส่งเฉพาะชิ้นที่เปิดแล้ว ตัดที่ server ด้วย `toBoardView` / `src/lib/jigsaw/clip.ts` (ตามกรอบสี่เหลี่ยมของชิ้นที่เปิด: แถบลึกถึง 34/100 ของชิ้นที่ปิดที่ติดกันไปถึงเครื่องด้วย ดูข้อจำกัดใน PLAN; คำตอบไม่ไปถึง) และภาพที่ทายถูกแล้วทั้งภาพพร้อมคำและความหมาย (ไม่ส่ง `accept`) รูปร่าง 9 ชิ้นอยู่ที่ `src/lib/jigsaw/mask.ts` (`piecePath(i)` ใช้เป็น `clipPath`) รายละเอียด schema และวิธีเพิ่มภาพอยู่ที่ CONTENT_SCHEMA.md หัวข้อ "ภาพจิ๊กซอว์" คิวออฟไลน์มีชนิด `checkin` และ `piece` (คีย์ `url|id` แบบ `bonus`; `HttpSink.checkIn`, `HttpSink.buyPiece`) **การทายไม่ผ่านคิวออฟไลน์** (ต้องรู้ผลทันที; ออฟไลน์หน้าจอจะบอกว่าต้องต่ออินเทอร์เน็ต) ชิ้นแบบเก่า `{id, week, piece}` ที่อาจค้างในคิว (ในทางปฏิบัติไม่มี เพราะไม่เคยมีหน้าจอส่ง) อ่านไม่ผ่าน schema ใหม่ คิวจึงข้ามและเก็บไว้ในเครื่องโดยไม่ส่ง เหมือนบันทึกอื่นที่เวอร์ชันนี้อ่านไม่ได้ **ข้อจำกัดที่รู้:** วันของเช็คอินมาจากนาฬิกาของเครื่องผู้เรียนที่ถูกบีบให้อยู่ในช่วง 30 วันย้อนหลัง (เหมือนการจบบท เพื่อให้เช็คอินตอนออฟไลน์นับเป็นวันที่กดจริง) คำขอที่เขียนขึ้นเองจึงเช็คอินย้อนหลังได้สูงสุด 30 วัน แอปนี้มีผู้เรียนคนเดียว จึงรับไว้

**คะแนนทุกค่าเป็นเศษส่วน 0..1** (`attempts.score`, `progress.score`, คะแนน checkpoint) ไม่ใช่เปอร์เซ็นต์ ข้อที่ไม่ให้คะแนน (พูดแล้วประเมินตัวเอง, `free_write`) เก็บ `score = NULL` และถูกตัดออกจากคะแนนบท การหาจุดอ่อน และความแม่นยำรายทักษะ `attempts` จะมีคอลัมน์ `attempt_no` (1 = ตอบครั้งแรก, 2 = รอบทวนท้ายบท); คะแนนและจุดอ่อนใช้เฉพาะ `attempt_no = 1`

`exercise_id` และ `vocab_id` เป็น ID แบบ string ที่กำหนดไว้ในไฟล์ content (เช่น `d001-pron-01`) จึงผูกกับ git ได้โดยตรง

## 4.1 แกนของการเข้าสู่ระบบ (`src/lib/auth/`)

แผนทั้งหมด: `docs/plans/login-plan.md` PR 1 สร้างแกนนี้และตาราง PR 4 ใช้มันบังคับการเข้าสู่ระบบ (ข้อ 4.2)

| ไฟล์ | หน้าที่ |
|---|---|
| `password.ts` | `scrypt` N=2^15, r=8, p=1, salt 16 byte, ผล 32 byte, `maxmem` 64 MiB (ค่าเริ่มต้น 32 MiB ของ Node ไม่พอ) รหัสผ่าน NFKC ก่อน (ไม่ trim ไม่แปลงตัวพิมพ์) เก็บเป็น `scrypt$15$8$1$<salt b64>$<hash b64>` (พารามิเตอร์ติดไปกับ hash: เปลี่ยนค่าทีหลังได้ `needsRehash` บอกว่าแถวไหนต้องทำใหม่) เทียบด้วย `timingSafeEqual`; `checkPassword(pw, stored)` รัน scrypt หนึ่งครั้งเสมอ: ชื่อที่ไม่มี (`null`), hash ที่อ่านไม่ได้หรือพารามิเตอร์เกินของวันนี้ (log2 N ≤ 17, r ≤ 8, p = 1) และรหัสยาวเกิน 1024 code point ใช้ `DUMMY_HASH` แล้วตอบไม่ตรง (hash อ่านไม่ได้ได้ธง `unreadable` ไม่ throw); ตั้งรหัสยาวเกิน = `PasswordTooLongError` scrypt ทุกครั้งผ่านคิว `serial-queue.ts` (ทำทีละหนึ่ง รอได้ 8 เกินนั้น `AuthBusyError` → route ตอบ 503 + `Retry-After: 2`) |
| `name.ts` | `displayName` (NFC, trim, ช่องว่างเหลือหนึ่ง, 1–40 code point) และ `loginKey` ปฏิเสธอักขระชุดเดียวกัน (`Cc`, `Cf`, default-ignorable, U+2800); (NFKC → ตัวเล็ก → NFKC → trim → ช่องว่างเหลือหนึ่ง: สระอำสองแบบได้ key เดียว) |
| `session.ts` | token = `randomBytes(32)` base64url (43 ตัว) อยู่ใน cookie `ezh_session` เท่านั้น ฐานข้อมูลเก็บ `sha256(token)` hex; `createSession` สร้างให้เฉพาะผู้ที่มีแถว `user_password` (ใน INSERT เดียวกัน ไม่มี = `NoPasswordError`); อายุ 365 วันนับจากการต่ออายุล่าสุด `readSession` ต่ออายุเมื่อการต่ออายุล่าสุดเก่ากว่า 1 วัน (UPDATE หนึ่งครั้ง, คืน `renewed: true` ให้ผู้เรียกส่ง cookie ใหม่); ลบทีละเครื่อง, ทุกเครื่องของคนหนึ่ง (`deleteUserSessions`), และแถวหมดอายุครั้งละ ≤ 100 |
| `throttle.ts` | กฎเดียว: ต่อคู่ (IP, login key) ผิดครบ 5 ครั้งใน 15 นาที → ปฏิเสธพร้อม `retryAfterSec` จนครั้งผิดแรกพ้น 15 นาที; สำเร็จ = ล้างตัวนับของคู่นั้น; ต่อ IP มีการลองที่กำลังทำได้ไม่เกิน 2 (`enter`/`leave`) เครื่องเดียวจึงทำให้คิว scrypt เต็มไม่ได้ (check กับการนับไม่ใช่ขั้นเดียว: มากสุด 6 ครั้งต่อคู่ต่อหน้าต่าง); ในหน่วยความจำ ≤ 1000 คู่ (เต็มแล้วทิ้งคู่ที่หมดอายุก่อน แล้วคู่ที่ยังไม่ถูกบล็อกที่เก่าที่สุด) |
| `login.ts` | `attemptLogin`: throttle **ก่อน**อ่านฐานข้อมูลหรือ scrypt → เพดาน 2 ต่อ IP → หาตาม `loginKey` → scrypt หนึ่งครั้ง (dummy ถ้าไม่มีชื่อหรือยังไม่มีรหัส) → session คำตอบผิดชื่อกับผิดรหัสเหมือนกัน |
| `accounts.ts` | `setLoginName` (ชื่อที่ key ชนกับคนอื่น = `NameTakenError` "มีชื่อนี้แล้ว (ไม่สนตัวพิมพ์ใหญ่เล็กและช่องว่าง)"; unique index กันซ้ำอีกชั้น), `setPassword` (hash แล้วเก็บ + ลบทุก session ของคนนั้นในธุรกรรมเดียว), `findLogin`, `loginDeps` |
| `errors.ts`, `store-guard.ts` | `NotSignedInError`, `AuthBusyError`, `NameTakenError`, `InvalidNameError`, `AuthStoreError`: error ของ Drizzle มี parameter ของ query (session id, hash) จึงถูกแทนด้วยป้าย + รหัส error ของ Postgres เท่านั้น ไม่มี `cause` แกนนี้ไม่ log อะไรเลย |

query อยู่ที่ `src/db/queries/auth.ts` (รับ session id ที่ hash แล้วเท่านั้น) `restore.sh` ลบทุกแถว `sessions` ในธุรกรรมเดียวกับการ restore (`scripts/prod/restore-clear-sessions.sql`; dump ที่ไม่มีตารางนี้ = ไม่ทำอะไร)

## 4.2 ด่านเข้าสู่ระบบ (PR 4 ของ `docs/plans/login-plan.md`)

- **จุดบังคับเดียว:** `src/proxy.ts` → `gate()` (`src/lib/auth/gate.ts`) ทุกคำขอ หลัง allow-list ของ IP (ข้อ 3.0.1 ซึ่งยังตัดสินก่อนเสมอ) path สาธารณะอยู่ที่ `src/lib/auth/public-paths.ts` ที่เดียว (ตรงตัว, แต่ละอันมีเหตุผลกำกับ): `/login`, `/api/auth/login`, `/api/health`, `/sw.js`, `/~offline`, `/manifest.webmanifest`, `/icon`, `/apple-icon` และ prefix `/_next/static/`, `/icons/` ที่เหลือทั้งหมด (รวม `/install`, `/api/auth/logout`, 404) ต้องมี session ที่ยังใช้ได้ **ในฐานข้อมูล** (`readSession`, ไม่ใช่แค่มี cookie)
- **ไม่มี session:** หน้า/RSC → 307 `Location: /login?next=<path>` (`loginPathFor`: path + query เดิม ตัด `_rsc`); API → 401 `{ "error": "signed_out" }`; cookie ที่ session หายแล้วถูกล้าง ทุกคำตอบ `no-store` **`next`** ผ่าน `safeNextPath` (`src/lib/auth/next-path.ts`) ทั้งตอนสร้างและตอนอ่าน: รับเฉพาะ path ภายในแอป (ไม่รับ `//`, `/\`, scheme, ช่องว่าง/อักขระควบคุม, `%2F%2F`/`%5C` ที่ต้น path ที่ถอดแล้วออกนอกแอป, `/login`, `/api/...`, ยาวเกิน 2048) อย่างอื่น = `/`
- **ฐานข้อมูลล่ม:** ปิดเสมอ ไม่เปิดให้ผ่าน ไม่ redirect (ไม่วน): หน้า → 503 HTML ภาษาไทยหน้าเดียว "เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง" + ลิงก์ "ลองใหม่" ไป path เดิม; API → 503 `database_unavailable`
- **ต่ออายุ:** `readSession` ต่ออายุวันละครั้ง gate ส่ง `Set-Cookie` ใหม่เมื่อ `renewed`
- **cookie** (`src/lib/auth/cookie.ts`): `ezh_session=<token>; Path=/; Max-Age=<วินาทีถึงหมดอายุ>; HttpOnly; SameSite=Lax; Secure` โดย **ไม่มี `Secure` เฉพาะคำขอจากเครื่องที่รันแอปเอง** (`clientOf` = `local`: dev, e2e, CI, `127.0.0.1:3100`) ที่เป็น http ล้วน; ทาง Tailscale (https) มี `Secure` เสมอ
- **route:** `POST /api/auth/login` (`{ name, password }` เท่านั้น → `attemptLogin` → 200 `{ ok: true }` + cookie; 401 `wrong_credentials` เหมือนกันทั้งชื่อผิดและรหัสผิด; 429 `throttled` + `retryAfterSec` + `Retry-After`; 503 `busy` (`Retry-After: 2`) / `database_unavailable`), `POST /api/auth/logout` (ลบแถว session + ล้าง cookie; ฐานข้อมูลล่ม = 503 และคง cookie) โค้ด: `src/lib/server/auth-handler.ts` throttle หนึ่งตัวต่อ process
- **ผู้ใช้ปัจจุบัน:** `getCurrentUserId()` (`src/lib/server/current-user.ts`) อ่าน cookie และตรวจกับฐานข้อมูล (`cache()` ต่อ render) ไม่มี/หมดอายุ = `NotSignedInError` เสมอ (ไม่มีค่าตั้งต้น `local` อีกแล้ว) `runJsonRoute` แปลงเป็น 401 `signed_out`; หน้าใช้ `rethrowIfSignedOut` / `loadErrorScreen` (`src/lib/server/page-errors.tsx`) ทุก `catch` → session ที่หายระหว่าง proxy กับหน้า = ไป `/login` ไม่ใช่หน้า "ฐานข้อมูลล่ม" (ตัวตรวจ `src/app/page-errors.test.ts` อ่าน source ทุกไฟล์ server ใน `src/app` และล้มถ้า catch ไหนไม่เรียก; `src/proxy.auth.test.ts` เดินทุก `page.tsx`/`route.ts` และล้มถ้าเปิดได้โดยไม่มี session) `ensureLocalUser` เหลือที่ `src/lib/server/local-user.ts` ใช้แค่คำสั่งบัญชี (`user-commands.ts`) และ test helper (ตัวตรวจใน `current-user.test.ts`)
- **root layout:** `layoutLearner()` อ่านผู้เรียน (id + ชื่อ) จาก session ให้ `<OfflineQueue>`; หน้าสาธารณะ (proxy ใส่ header `x-ezh-gate: public` ที่ client ปลอมไม่ได้เพราะ proxy เขียนทับ) ได้ `null` โดยไม่เรียกฐานข้อมูล `/~offline` ที่ worker เก็บจึงไม่มีชื่อใคร
- **ครั้งแรก:** ยังไม่มีบัญชีไหนมีทั้งชื่อและรหัส (`hasAnyLogin`) → ทุกหน้าไป `/login` ซึ่งแสดง "ยังไม่ได้ตั้งบัญชี" + `make prod-user-owner` ไม่มีฟอร์ม
- **หน้า `/login`:** worker ไม่เก็บ (`strategyFor` → `none`) เข้าสำเร็จ → `purgePageCaches()` แล้วโหลดหน้าใหม่ทั้งหน้าไป `next`; purge ไม่ได้ (`not-purged`) → ออกจาก session ที่เพิ่งได้และบอกผู้เรียน ไม่เข้าแอป
- **review 2026-12-14:** `safeNextPath` ตรวจผลหลัง normalise (ไม่มี `//` ต้น path), หน้าใช้ `sameOriginHref` ก่อน `location.replace`; ฟอร์ม `method="post"` ปิดจนกว่า hydrate, `/login?password=` redirect ไป `/login`; เข้าสู่ระบบแทน session เดิมของเบราว์เซอร์; http จากเครื่องอื่น = ฟอร์มปิด (`needsHttpsForLogin`); purge ไม่ได้ = ธง cookie `ezh_purge_required` + `PurgeGate` ใน root layout; `BfcacheGuard` โหลดหน้าที่คืนจาก back/forward cache ใหม่หลังออกจากระบบในแท็บนั้น; throttle: รวมไม่เกิน 9 (= คิว scrypt) ต่อ IP 2 ช่องสุดท้ายสำหรับเครื่องที่ยังไม่มีการลองค้าง; แถว `profiles` สร้างใน request แรกที่เข้าสู่ระบบแล้ว (`ensureProfile`)

## 5. Flow ของ Lesson Player

สถานะปัจจุบัน (Milestone 1, ผู้ใช้คนเดียว id `local`):

1. หน้าแรก `/` (server, `force-dynamic`) อ่าน `getLearnerHome(db, userId)` (`src/db/queries/home.ts`): วันปัจจุบัน, streak, วันนี้เรียนแล้วหรือยัง แล้วแสดงปุ่ม "เริ่มบทเรียนวันที่ N" ไป `/day/N` (`/today` redirect ไป `/day/<current_day>`) ถ้าเชื่อมต่อฐานข้อมูลไม่ได้จะแสดงหน้า error ภาษาไทยแทนที่จะพัง
2. หน้า `/day/[day]` (server, `force-dynamic`) ตรวจรูปแบบวัน (ต้องเป็น 1–365 แบบ canonical) แล้วถาม `getCurrentDay()` (`src/app/(learn)/access.ts`, อ่าน `profiles.current_day` ของ `getCurrentUserId()`) ถ้า `day > current_day` แสดงหน้า "ยังไม่ปลดล็อก" ไม่เช่นนั้นอ่านบทจากดิสก์ (`src/lib/content/repo.ts`) พร้อมคำศัพท์ที่ใช้ แล้วส่งให้ client `DayPlayer` layout `(learn)` ส่ง accent จาก `profiles.accent` ให้ตัวเล่นเสียง
3. `LessonPlayer` เล่นทีละ exercise ผ่าน `registry.tsx` (13 ประเภท) component ตอบกลับด้วย `onAnswer`; player ตรวจด้วย `gradeExercise` (ฟังก์ชันล้วนเดียวกับ server) แสดงผลทันที แล้วส่ง attempt เข้าคิว (`getSyncSink()` = `http-sink`, id ฝั่ง client กันบันทึกซ้ำ) ข้อที่ตอบผิดและตรวจอัตโนมัติได้จะกลับมาอีกครั้งในรอบทวนท้ายบท (`attemptNo = 2`)
4. จบบท (ดูข้อ 4a สำหรับกรณี `queued`): `completeLesson` ส่งต่อจาก attempts ทั้งหมดตามลำดับ server (`POST /api/lessons/complete`) ตัดสินใน transaction เดียว: คิดคะแนนจาก attempt แรก, ปิด `progress`, `touchStreak`, เลื่อน `current_day` หน้าจบบทแสดงผลจริงจาก server (`done`: streak + คะแนน และลิงก์ "ไปบทถัดไป" ไปที่ `currentDay` ของ server; `queued`: จะบันทึกเมื่อออนไลน์; `rejected`: บทถูกล็อก/ไม่ถูกต้อง)
4a. `queued` กลายเป็น `done`: ถ้าคำขอจบบทครั้งแรกเกิน timeout 15 วินาทีของ sink (dev compile ครั้งแรก, สัญญาณหลุด) promise จะจบเป็น `queued` ขณะที่คิวยังส่งต่อเอง หน้าจบบทจึง subscribe sink และเมื่อไม่มีรายการค้าง (`pendingCount() === 0`) จะเรียก `completeLesson` อีกครั้งด้วย `day`/`sessionId`/`completedAt` เดิม (server เป็น idempotent คืนผลที่เก็บไว้) แล้วเปลี่ยนเป็น `done` เมื่อ `done` แล้ว `DayPlayer` เรียก `router.refresh()` ครั้งเดียว เพื่อไม่ให้หน้าแรก/หน้าบทที่แคชไว้ค้างเมื่อกด Back และ `LessonPlayer` ใช้ `key={day}` ไม่ให้สถานะข้ามวัน
4b. คิวเก็บไว้ในเครื่องนี้ (IndexedDB, ดู 5.1) ปิดแอปแล้วไม่หาย เมื่อการเขียนของทุกรายการเสร็จแล้ว (`durable`) `UnsavedNote` จึงแสดง "มีคำตอบ N ข้อที่ยังไม่ได้ส่ง เก็บไว้ในเครื่องนี้แล้ว จะส่งให้เองเมื่อกลับมาออนไลน์" บนหน้าจบบทและหน้าแรก และ**ไม่**ถามก่อนปิดหน้า เมื่อยังเขียนไม่เสร็จหรือที่เก็บใช้ไม่ได้ (`getState().durable` ไม่ใช่ `true`: กำลังเขียน, ไม่มี IndexedDB, โหมดส่วนตัวที่ปฏิเสธ, เขียนพลาด) จึงกลับไปใช้แบบเดิม: ลงทะเบียน `beforeunload` (มาตรฐาน ไม่ใช้ `alert`/`confirm`) ขณะ `pending > 0` และข้อความ "มีคำตอบ N ข้อที่ยังไม่ได้บันทึก อย่าปิดหน้านี้"
4c. ปุ่มล่างของ player: feedback (live region เดียวที่ mount ตลอด) กับปุ่ม "ถัดไป" อยู่ใน action bar แบบ `sticky bottom-0` พื้นทึบ มีเส้นขอบบนและ `safe-area-inset-bottom` รายการ "คำตอบที่ถูกต้อง" ยาวจะเลื่อนในแถบ (`max-h-[30dvh]`) ไม่ดันปุ่มออกนอกจอ ส่วนปุ่ม "ตรวจคำตอบ" เป็นของ component อยู่ในเนื้อหา
4d. `GET /api/health` ตอบ `{ "ok": true }` โดยไม่แตะฐานข้อมูลและไม่สร้างผู้เรียน ใช้เป็น healthcheck ของ compose (dev) และ `HEALTHCHECK` ใน Dockerfile (prod); `/` ไม่ใช้เป็น healthcheck เพราะทุกครั้งที่เรียกจะเขียน seed ผู้เรียน
4e. หนึ่ง request อ่านโปรไฟล์ครั้งเดียว: layout (accent) และหน้า (current day) ใช้ `getLearnerProfile()` ที่ห่อด้วย React `cache()`
5. การ์ดทวนคำศัพท์เกิดเมื่อจบบท (`reconcileCards` ใน transaction เดียวกับ `POST /api/lessons/complete`, ไม่มีใน response) และตอนโหลดคิวทวน (backfill/ซ่อม) ยังไม่ทำ: ไฟล์เสียงจริง (ตอนนี้ใช้ `speechSynthesis` ของอุปกรณ์), การเก็บเสียงที่อัด (v1 อัดแล้วฟังในเบราว์เซอร์เท่านั้น), หน้าสรุปหลังบท, คิว IndexedDB/service worker (PWA)

### 5.1 API contract (Milestone 1)

สัญญาที่ server (`src/app/api/**`) และ client (player, คิว offline) ใช้ร่วมกันอยู่ที่ `src/lib/attempts/contract.ts` (Zod) การตรวจคำตอบอยู่ที่ `src/lib/answers/grade.ts` และการหา `skill`/`tags` อยู่ที่ `src/lib/attempts/derive.ts` ทั้งหมดเป็นฟังก์ชันล้วนที่ client ใช้แสดงผลทันทีและ server ใช้ตัดสินค่าที่เก็บจริง

**หลักการ:** client ส่งแค่ `exerciseId` กับ `answer` server หา exercise จาก content แล้วคำนวณ `day`, `skill`, `exercise_type`, `tags`, `correct`, `score` เอง (ฟิลด์เกินจะถูกปฏิเสธ เพราะทุก object เป็น strict) ทุก endpoint ใช้ JSON เป็น URL ธรรมดา (ไม่ใช่ Server Action) เพื่อให้คิว offline เก็บแล้วส่งซ้ำได้หลัง deploy ใหม่

#### `POST /api/attempts`

Request: `{ attempts: AttemptInput[] }` 1–50 รายการ (`PostAttemptsRequest`) `AttemptInput` คือชนิดที่ parse แล้ว ผู้เรียกต้องใส่ `source` และ `attemptNo` เองให้ครบ (default มีไว้ให้ฝั่ง server ตอน parse เท่านั้น)

| ฟิลด์ | ชนิด | หมายเหตุ |
|---|---|---|
| `id` | uuid | สร้างที่ client (`newId()`) เป็นตัวกันบันทึกซ้ำ |
| `exerciseId` | string | `dXXX-<skill>-NN` (บทเรียน) หรือ `cXXX-<skill>-NN` (แบบทดสอบประจำเดือน หลังวัน XXX) |
| `sessionId` | uuid | สร้างครั้งเดียวต่อการเล่นบท |
| `source` | `lesson\|drill\|retest\|checkpoint\|practice\|checkpoint_retake` | default `lesson` (ต้องตรง `AttemptSource` ใน `src/db/schema.ts`) ข้อสอบ `c…` ต้องใช้ `checkpoint` หรือ `checkpoint_retake` เท่านั้น และ `d…` ห้ามใช้สองค่านี้ (ผิด = `rejected` `invalid`) |
| `attemptNo` | `1 \| 2` | default 1; 2 = รอบทวนท้ายบท |
| `drill` | `{ weakness, date, round }` | ต้องมีเมื่อ `source` เป็น `drill`/`retest` เท่านั้น (ไม่ตรง = `invalid`): tag ของจุดอ่อน, วันท้องถิ่นของชุด, รอบ server สร้างชุดของวันนั้นซ้ำด้วย `src/lib/drills/session.ts` ข้อที่ไม่อยู่ในชุด = `rejected` `not_in_session`; จุดที่ไม่ได้อ่อนตอนเริ่มวันหรือแก้ได้แล้ว = `weakness_closed`; `round` ไม่ใช่รอบของวันนั้น = `wrong_round`; คำตอบที่สองของข้อเดิมใน session เดียวกัน = `already_answered` (index `attempts_drill_one_answer_idx`); เวลาที่บันทึกต้องตรงวันที่ `date` ตามเขตเวลาผู้เรียน ไม่งั้น `invalid`; id ที่บันทึกแล้ว = `duplicate`; `exerciseId` แบบสร้าง (`g.spell.v-…`, `g.use.v-…`, `g.match.v-….v-…`) ใช้ได้กับ drill/retest เท่านั้น, `attemptNo` ต้องเป็น 1; ข้อเหล่านี้ไม่เขียน `progress` |
| `answer` | union ตาม `kind` | `choice{selected}`, `choices{selected[]}`, `pairs{selected[]: a\|b}`, `text{text, checklist?}`, `texts{texts[]}`, `match{pairs: {vocabId: vocabId}}`, `roleplay{turns[]: {mode: spoken} \| {mode: typed, text}, goals: boolean[]}` (หนึ่งคำตอบต่อข้อ `roleplay` ทั้งบทสนทนา), `self{rating: ok\|unsure, recordingId?, text?, checklist?}` (`text` = ประโยคของ `use_in_sentence`, ไม่บังคับ: client รุ่นเก่าและคิวออฟไลน์ที่ค้างอยู่ไม่มี field นี้และยังใช้ได้; `checklist: boolean[]` 1–10 ค่า = ที่ผู้เรียนติ๊กในรายการตรวจของ `free_write` / `speak_answer` ที่มี `checklist` หนึ่งค่าต่อข้อตามลำดับ ใช้ได้กับ `text` และ `self` เท่านั้น) |
| `durationMs` | int 0..3 600 000 | ไม่บังคับ client วัดด้วยนาฬิกา monotonic (`performance.now()`) แล้วครอบด้วย `clampDurationMs()` ก่อนส่งเสมอ (ปล่อยเครื่องข้ามคืนหรือปรับนาฬิกาแล้วค่าจึงไม่หลุดช่วง) |
| `createdAt` | ISO 8601 datetime | `Z` หรือ offset ตัวเลข (`+07:00`) ปีต้องอยู่ช่วง 1900–2100 (นอกช่วง = `invalid` เฉพาะรายการนั้น; ปี 0000 เก็บใน Postgres ไม่ได้) server ตัดค่าให้อยู่ใน `[max(now − 30 วัน, start_date ของ profile ที่เที่ยงคืนท้องถิ่น), now]` (ไม่มีส่วนเผื่ออนาคต เพราะค่านี้กำหนดวันที่ปฏิทิน) |

**แต่ละรายการถูกตรวจแยกกัน** รายการเสียหนึ่งรายการ (เช่น `durationMs` 2 ชั่วโมง, ค่าติดลบ, วางข้อความเกิน 5000 ตัวอักษร, รูปแบบจาก build เก่า) ไม่ทำให้ทั้ง batch ถูกปฏิเสธ (ไม่งั้นคิว offline จะทิ้ง attempt ดีๆ สูงสุด 50 รายการ) server ต้องใช้ `parseAttemptBatch(body)` จาก `src/lib/attempts/contract.ts` เสมอ: ตรวจเฉพาะ envelope `{ attempts: unknown[] }` 1–50 รายการ แล้วคืนผลต่อรายการ (`ok` พร้อม `attempt` หรือ `ok: false` พร้อม `id` ถ้าอ่านได้ ไม่งั้น `null`)

Response `200` สำหรับ batch ที่ envelope ถูกต้อง: `{ results: AttemptResult[] }` หนึ่งรายการต่อหนึ่ง attempt ตามลำดับ:
`created` ต้องมี `correct`, `score` (และ `items` ถ้ามี) เสมอ; `duplicate` มีหรือไม่มีก็ได้ (`Partial<Grade>`); `rejected` ต้องมี `reason`

| `status` | ความหมาย | ฟิลด์เพิ่ม |
|---|---|---|
| `created` | บันทึกแล้ว | `correct`, `score` |
| `duplicate` | `id` นี้เคยบันทึกแล้ว ไม่ทำอะไรซ้ำ | `correct`, `score` ที่เก็บไว้ (ถ้ามี) **ไม่มี `items` เสมอ** |
| `rejected` | ไม่บันทึก (`id` เป็น `null` ได้เมื่ออ่าน id ไม่ออก) | `reason`: `unknown_exercise` (ไม่มี exercise นี้ใน content), `kind_mismatch` (ชนิด จำนวน หรือชุด key ของ `answer` ไม่ตรงกับ exercise), `unsupported` (ชนิดที่ไม่มี attempt เช่น `phoneme_intro`, `roleplay` ที่ไม่มี `turns`), `locked_day` (วันของ exercise มากกว่าวันที่เล่นได้สูงสุด `playableDay` = `profiles.current_day` หรือ `current_day − 1` ขณะที่แบบทดสอบประจำเดือนกั้นอยู่; ของ `c…` วันคือ A), `not_finished` (`source` ที่ไม่แตะ progress: `practice`, `checkpoint`, `checkpoint_retake` ของวันที่ `progress.status` ไม่ใช่ `done` หรือไม่มีแถว; ตรวจหลัง `locked_day`), `already_answered` (ข้อสอบ `c…` ที่รอบสอบ `sessionId` นี้มีคำตอบของข้อนั้นอยู่แล้วด้วย `id` อื่น: หนึ่งคำตอบต่อข้อต่อรอบ ดัชนี unique `attempts_checkpoint_one_answer_idx`; `id` เดิมส่งซ้ำ = `duplicate`), `invalid` (รายการนี้ไม่ผ่าน schema เช่น มี NUL (U+0000) หรืออักขระ surrogate เดี่ยวใน answer, timestamp นอกช่วง, `attemptNo: 2` กับชนิดที่ทวนไม่ได้ ดู `isAttemptNoAllowed`, หรือฐานข้อมูลปฏิเสธข้อมูลของรายการนั้น) `unknown_exercise` ใช้เมื่อไฟล์บทเรียนของวันนั้นโหลดไม่ได้ด้วย |

- ผลของข้อสอบ `c…` เป็นแค่ `{ id, status }` (ไม่มี `correct`/`score`/`items` ทั้ง `created` และ `duplicate`): ไม่เฉลยระหว่างสอบ (D5) และ client ไม่รู้ว่าข้อไหนผิด; ข้อ `c…` ใน batch ถูกประมวลผลตามลำดับ request (รายการแรกของข้อนั้นชนะ) ส่วนข้อ `d…` ตามลำดับ id
- รายการเสียหนึ่งรายการ (ข้อมูลที่ Postgres ไม่รับ, ไฟล์บทเรียนเสีย) ถูกตอบ `rejected` เฉพาะรายการนั้น รายการอื่นใน batch ถูกบันทึกตามปกติ ไม่มีรายการเดียวที่ทำให้ทั้ง batch ล้มหรือเป็น 500
- ทุก response (รวม error) เป็น JSON ที่มี `Cache-Control: no-store` รูป error คือ `{ "error": "<code>" }`
- `400`: ทั้ง body ใช้ไม่ได้: JSON อ่านไม่ออก (`invalid_json`) หรือ envelope ผิด (`invalid_body`: ไม่มี `attempts`, ว่าง, เกิน 50 รายการ) ไม่มีรายการใดถูกบันทึก ตรวจก่อนแตะฐานข้อมูล
- `413` (`payload_too_large`): body เกิน 1 MB (ตรวจ `Content-Length` และตอนอ่านจริง)
- `415` (`unsupported_media_type`): `Content-Type` ต้องเป็น `application/json` (กัน POST ข้ามเว็บแบบ simple request) ทั้ง `400`, `413`, `415` คิว offline ต้องทิ้งรายการ (ส่งซ้ำก็ผิดเหมือนเดิม)
- `5xx`: `500 {"error":"internal"}` หรือ `503 {"error":"database_unavailable"}` ไม่มีอะไรรับประกันว่าบันทึกแล้ว ส่งซ้ำได้อย่างปลอดภัยเพราะ `id` กันซ้ำ

#### `POST /api/lessons/complete`

Request (`completeLessonRequestSchema`): `{ day: 1..365, sessionId: uuid, completedAt: ISO datetime }` รูปแบบเวลาและการตัดเหมือน `createdAt` (ตัดเข้า `[floor, now]`; และ `completed_at` จะไม่ต่ำกว่า `started_at` ของวันนั้นเสมอ)
Response `200` (`CompleteLessonResponse`): `{ progress: { day, status: "done", score, completedAt }, streak: { current, longest }, currentDay, pendingCheckpoint }` (`pendingCheckpoint` = A ของแบบทดสอบประจำเดือนที่กั้นวัน A+1 อยู่ตอนนี้ ไม่งั้น `null`; คำนวณสดจาก `getCheckpointGate`) เรียกซ้ำได้โดยผลไม่เปลี่ยน `streak.current` คือช่วงวันติดกันที่จบที่วันล่าสุดที่มีกิจกรรม (ยัง "ไม่ขาด" ของวันนี้หรือไม่ เป็นเรื่องของการแสดงผล)
- `409` `locked_day`: วันนั้นยังล็อกอยู่ (`day > playableDay`: เกิน `profiles.current_day` หรือถูกแบบทดสอบประจำเดือนกั้น) **หรือไม่มีบทเรียนของวันนั้น** (ไม่มีไฟล์/โหลดไม่ได้) ไม่ควรส่งซ้ำ ไม่ต้องมี attempt ที่เก็บไว้ก็จบบทได้ (content กับ client อาจไม่ตรงกันโดยไม่ทำให้ผู้ใช้ค้าง)
- `400`: body ผิดรูปแบบ

#### `POST /api/practice/complete`

จบการเล่นบทที่เรียนจบแล้วซ้ำ (`docs/plans/replay-plan.md` 3.4) Request (`completePracticeRequestSchema`): `{ kind: "replay", day: 1..365, skill: "pronunciation"|"listening"|"speaking"|"reading"|"writing"|null, sessionId: uuid, completedAt: ISO datetime }` (`skill: null` = ทั้งบท)
Response `200` (`CompletePracticeResponse`): `{ session: { sessionId, day, skill, score, graded }, lessonScore, streak: { current, longest }, countedForStreak }`
- `session.score` = ค่าเฉลี่ยตามสูตรคะแนนบท (`lessonScore`) ของ attempt `source = 'practice'`, `attempt_no = 1`, `score` ไม่ null ของ `sessionId` นี้ และของข้อที่อยู่ในส่วนที่เลือก; `null` เมื่อไม่มีข้อให้คะแนน (`graded` = 0)
- `lessonScore` = `progress.score` เดิม อ่านอย่างเดียว; handler นี้ไม่เขียน `progress`, `profiles`, `attempts` (ไฟล์ `practice-*.ts` import ตัวเขียนเหล่านั้นไม่ได้: ESLint `no-restricted-imports`, ทดสอบด้วย `practice-imports.test.ts`)
- สตรีค: เฉพาะ `skill: null` **และ** session นี้มี attempt `practice` ที่เก็บแล้ว ≥ 1 (ของวัน/ข้อในบทนั้น ทุก `attempt_no`, `score` null ได้) จึงเรียก `touchStreak(..., "practice")`; ไม่มี attempt = `200` `countedForStreak: false` ไม่เรียก `touchStreak` วันที่ตาม `completedAt` ที่ตัดเข้า `[max(floor, progress.completed_at ของวันนั้น), now]` แล้วแปลงเป็นวันที่ตามเขตเวลา (เล่นซ้ำจบได้หลายครั้งจึงเติมวันย้อนหลังไม่ได้); วันที่มีกิจกรรมอยู่แล้วไม่เพิ่มแถวและ `source` เดิมคงอยู่; ทีละทักษะได้ `countedForStreak: false`
- เรียกซ้ำด้วย body เดิม (`sessionId`, `completedAt` เดิม) ได้ผลเดิมและไม่เพิ่มวัน ไม่มีตาราง session; สองคำขอพร้อมกันถูกจัดลำดับด้วยล็อกแถว `streaks` ใน `touchStreak`
- query ของ handler นี้อยู่ใน `src/db/queries/practice.ts` ทั้งหมด (`practice-*.ts` import `@/db/schema` เป็นค่าไม่ได้ ESLint บังคับ)
- `409` `not_replayable`: วันยังไม่ done, ไม่มีบท/โหลดไม่ได้ หรือบทไม่มีส่วนของ `skill` นั้น; `400` body ผิด; `413`/`415` เหมือน endpoint อื่น

#### `POST /api/reviews`

บันทึกการทวนคำศัพท์ (`docs/plans/vocab-review-plan.md` 5.2) Request: `{ reviews: ReviewInput[1..50] }` โดย `ReviewInput` = `{ id: uuid (สร้างที่ client), sessionId: uuid, vocabId, direction: "en_th"|"th_en", rating: 1..4, reviewedAt: ISO, durationMs?: 0..3600000 }` (`src/lib/srs/contract.ts`)
Response `200` (`PostReviewsResponse`): `{ results: ReviewResult[] }` เรียงตามลำดับใน request; แต่ละรายการ:
- `{ id, status: "created", card: WireCardState }`: เก็บแล้ว `card` คือการ์ดที่ **server** คำนวณ (= `state_after` ที่เก็บ) ซึ่ง client ต้องใช้แทนของตัวเอง
- `{ id, status: "duplicate", card }`: id นี้มีแล้ว ไม่คำนวณใหม่ ไม่แก้การ์ด ไม่เพิ่มแถว `card` สร้างจาก `state_after` ที่เก็บไว้ด้วย `fromStoredState` (คือการ์ดหลังรีวิวนั้น ไม่ใช่สถานะปัจจุบันของการ์ดถ้ามีรีวิวใหม่กว่า)
- `{ id | null, status: "rejected", reason }`: `invalid` (รูปแบบผิด, rating ผิด, การ์ดหาย, หรือ id นั้นเป็นของผู้ใช้อื่น), `unknown_word` (ไม่อยู่ในคลังคำ), `not_taught` (คำของบทที่ยังไม่จบ) รายการเสียไม่ล้มทั้ง batch
- ลำดับตรวจ: schema → `unknown_word` → `not_taught` (ชุดคำของบทที่ `done`; ก่อนตรวจ `reconcileCards` สร้างการ์ดที่ขาดของบทที่จบแล้ว) → ในแต่ละรายการ (savepoint): ล็อกแถวการ์ด `FOR UPDATE` → `reviewedAt` ตัดเข้า `[floor, now]` แล้วยกขึ้นเป็นอย่างน้อย `last_review` → `after = applyRating(before, rating, reviewedAt, profiles.timezone)` (ที่เดียวที่คำนวณสถานะใหม่) → `INSERT srs_reviews ... ON CONFLICT (id) DO NOTHING` (`state_before`/`state_after` ผ่าน `toStoredState`, `session_id`) → ได้แถว: `UPDATE srs_cards`; ไม่ได้: `duplicate`
- **ลำดับ:** ล็อกการ์ดตามลำดับ `(vocab_id, direction)` (กัน deadlock ระหว่าง batch) และรีวิวของการ์ดเดียวกันคำนวณตามลำดับใน request (ลำดับเวลา) **ห้ามเรียงตาม id**; ทวนก่อนถึงกำหนดรับได้ (คำนวณด้วย `applyRating` ตามปกติ)
- ไม่เขียน `progress`, `profiles`, `attempts` (ไฟล์ `review-*.ts` import ตัวเขียนเหล่านั้นไม่ได้: ESLint `no-restricted-imports`, ทดสอบด้วย `review-imports.test.ts`); ตาราง `srs_cards`/`srs_reviews` เข้าถึงผ่าน `src/db/queries/srs.ts` เท่านั้น
- `400` body/envelope ผิด; `413`/`415` เหมือน endpoint อื่น

#### `POST /api/reviews/complete`

จบ session ทวนเพื่อนับสตรีค Request (`completeReviewRequestSchema`): `{ sessionId: uuid, startedAt: ISO, completedAt: ISO }`
Response `200` (`CompleteReviewResponse`): `{ sessionDate: "YYYY-MM-DD", reviewed, remainingDue, streak: { current, longest }, countedForStreak }`
- `sessionDate` = วันที่ท้องถิ่น (`profiles.timezone`) ของ **รีวิวแรกที่เก็บไว้ของ session** (ไม่ใช่ `startedAt`/`completedAt` ของ client: ใช้เติม response เมื่อ session ไม่มีรีวิวเท่านั้น)
- `reviewed` = จำนวนรีวิวของ `sessionId` นี้ที่เก็บแล้ว; `remainingDue` = จำนวนการ์ด (ทั้งสองทิศ) ของคำที่เรียนจบแล้วที่ `due` ก่อนเที่ยงคืนท้องถิ่นถัดจาก `sessionDate` และ `created_at <=` เวลารีวิวแรก
- `countedForStreak` = มีรีวิวของ session บนการ์ดที่ถึงกำหนดจริงตอนนั้น (`state_before.due` ก่อนสิ้นวัน) ≥ 1 **และ** `remainingDue === 0` จึงเรียก `touchStreak(..., "review")` (วันที่มี `lesson`/`practice` อยู่แล้วคงแถวเดิม); ไม่ผ่านก็ตอบ `200` `false` (ไม่ใช่ 409) พร้อม `streak` ปัจจุบัน วันที่ไม่มีการ์ดถึงกำหนดไม่นับ
- เรียกซ้ำผลเดิม; ไม่เขียน `progress`/`profiles`/`attempts`; ไม่สร้างการ์ด (ไม่เรียก `reconcileCards`)

#### `POST /api/checkpoints/complete`

จบรอบสอบแบบทดสอบประจำเดือน (`docs/plans/checkpoint-plan.md` 3.5) Request (`completeCheckpointRequestSchema`): `{ afterDay: 30|60|…|360, sessionId: uuid, completedAt: ISO datetime }`
Response `200` (`CompleteCheckpointResponse`): `{ result: { sessionId, afterDay, score, passed, skills: CheckpointSkillResult[], completedAt, sitting, best }, streak: { current, longest }, nextDay }`
- คะแนน = `scoreCheckpoint(ไฟล์แบบทดสอบ, attempt ของ sessionId นี้)`: attempt วัน A, source `checkpoint`/`checkpoint_retake`, `attempt_no = 1`, ข้อที่อยู่ในไฟล์ ต่อข้อใช้แถวที่เก่าสุด; ข้อที่ไม่ตอบ = 0; ส่วนน้ำหนัก 0 ไม่นับ (`score: null`, `selfOk`) บันทึกลง `checkpoint_results` ด้วย `INSERT … ON CONFLICT (id) DO NOTHING` (id = `sessionId`) เรียกซ้ำได้ผลที่เก็บไว้ ไม่คำนวณใหม่ สองคำขอพร้อมกันได้แถวเดียว
- `completed_at` = `completedAt` ตัดเข้า `[floor, now]` แล้วยกให้ไม่ต่ำกว่า attempt ล่าสุดของรอบ; `started_at` = attempt แรกของรอบ; `sitting` = ลำดับของรอบนี้ในรอบที่จบของ A (ตาม `completed_at`) และ `best` = คะแนนสูงสุดถึงรอบนี้; `nextDay` = A+1 เมื่อมีไฟล์บทและเล่นได้ ไม่งั้น `null`
- ทุกครั้งที่ตอบ `200` เรียก `touchStreak(..., "checkpoint")` ด้วยวันท้องถิ่นของ `completed_at` (วันที่มีกิจกรรมอยู่แล้วไม่เพิ่มแถวและ `source` เดิมคงอยู่)
- handler นี้ไม่เขียน `progress`, `profiles`, `attempts`, `srs_*` (ไฟล์ `checkpoint-*.ts` ใน `src/lib/server/` import ตัวเขียนเหล่านั้นและ `@/db/schema` เป็นค่าไม่ได้: ESLint `no-restricted-imports`, ทดสอบด้วย `checkpoint-imports.test.ts` และ `checkpoint-guard.int.test.ts`) query อยู่ใน `src/db/queries/checkpoints.ts`
- `409` `retake_tomorrow` (D4): มีผลของ A เดียวกันที่ **server เก็บในวันปฏิทินท้องถิ่นเดียวกับตอนนี้** (`checkpoint_results.created_at` เทียบนาฬิกา server ในเขตเวลาปัจจุบันของ `profiles.timezone`; `sittingSavedToday()` ใน `src/lib/checkpoints/retake.ts` ฟังก์ชันเดียวกับ `getCheckpointOverview().completedToday`) การส่ง `sessionId` ของรอบที่เก็บแล้วซ้ำยังได้ `200` เสมอ; รอบที่ถูกปฏิเสธยังมี attempt เก็บไว้ และส่ง completion ของมันใหม่ได้ตั้งแต่พรุ่งนี้ `error` ของ 4xx ถึงตัวเล่นผ่าน `CompleteResult` (`{status:"rejected", code, error?}`) ชนิด `CompleteCheckpointError`
- `409` `not_completable`: ไม่มีไฟล์แบบทดสอบ A (หรือโหลดไม่ได้), วัน A ยังไม่ `done`, รอบนี้ไม่มี attempt ที่เก็บไว้เลย (กันคำขอเปล่าปลดล็อกวันถัดไป), หรือ `sessionId` เป็นของผลของผู้ใช้อื่น/ของแบบทดสอบอื่น (กรณีหลังนี้ส่งซ้ำก็ 409 เสมอ: ทางออกคือเริ่มรอบใหม่ด้วย `sessionId` ใหม่); `400` body ผิด (`afterDay` ไม่ใช่ 30..360 ที่หาร 30 ลงตัว); `413`/`415` เหมือน endpoint อื่น

#### รายละเอียดฝั่ง server (`src/lib/server/`)

- ผู้ใช้ปัจจุบัน: `getCurrentUserId()` (`current-user.ts`) คืน `"local"` และสร้างแถว `user` กับ `profiles` (`start_date` = วันนี้ตามเวลา Asia/Bangkok, `current_day` 1) ตอนเรียกครั้งแรก ปลอดภัยเมื่อเรียกพร้อมกัน; PR 4 ของ `docs/plans/login-plan.md` เปลี่ยนเป็นอ่าน cookie + `sessions` (หัวข้อ 4.1)
- โหลดบทเรียนและคำศัพท์ที่สอนแล้วต่อวันครั้งเดียวต่อ request; เขียนแถวตามลำดับ `id` (ผลลัพธ์ยังเรียงตาม request) และ retry transaction เมื่อเกิด deadlock/serialization failure (`40P01`/`40001`); แต่ละรายการอยู่ใน savepoint ของตัวเอง; อ่าน `profiles` แบบ `FOR SHARE` ส่วนจบบทล็อกแบบ `FOR UPDATE` เพื่อไม่ให้รายการวัน N+1 ถูกตอบ `locked_day` ผิดตอนวัน N กำลัง commit
- logic อยู่ใน `handlePostAttempts(body, {db, userId, now})` และ `handleCompleteLesson(...)` ที่คืน `{ status, body }`; route (`src/app/api/**`) แค่ parse JSON (อ่านไม่ออก = `400 {error:"invalid_json"}`) แล้วเรียก handler
- ตารางบทบาทของ `source` อยู่ที่ `src/lib/progress/sources.ts` (`SOURCE_ROLES`): handler ตัดสินด้วย `hasRole(source, "touchesProgress")` ไม่ใช่ `if` ตาม source `practice` ไม่เข้า `firstCreated` จึงไม่เรียก `markInProgress`/`refreshDoneScore` ไม่สร้างหรือแก้แถว `progress` เลย และคะแนนบทกรอง `source = 'lesson'`
- แบบทดสอบประจำเดือน (`c…`): `handlePostAttempts` หา container ตามตัวอักษรนำ (`d` → บท, `c` → `getCheckpoint(A)`), `attempts.day` = A, `skill`/`tags` ด้วย `attemptSkill`/`deriveTags` เดิม (`findExercise`/`deriveTags` รับ `Pick<Lesson, "sections">`) และ **server เป็นคนตัดสิน source ที่เก็บ**: ถ้าผู้เรียนมี attempt ของ `exercise_id` นี้อยู่แล้ว (id อื่น) เก็บ `checkpoint_retake` ไม่งั้น `checkpoint` ไม่ว่า client ส่งสองค่านี้ค่าไหน (D11) วันที่เล่นได้สูงสุดมาจาก `getCheckpointGate` (`src/db/queries/checkpoints.ts`): แบบทดสอบ A ที่มีไฟล์ ยังไม่มีผล และยังไม่มีแถว `progress` ของวัน A+1 กั้นวัน A+1 ไว้ (ไฟล์หายหรือเสีย = ไม่กั้น)
- ลำดับตรวจต่อรายการ: schema (`invalid`) → ชนิด id กับ `source`/`attemptNo` (`invalid`) → `unknown_exercise` → `locked_day` → `not_finished` (เฉพาะ source ที่ไม่แตะ progress) → `kind_mismatch`/`unsupported` → `attemptNo` ไม่อนุญาต (`invalid`) → insert `ON CONFLICT (id) DO NOTHING` ทั้ง batch อยู่ใน transaction เดียว
- `duplicate` คืน `correct`/`score` ที่ **เก็บไว้ในแถวเดิม** (ไม่ตรวจ payload ใหม่ และไม่แก้แถว); ถ้า id นั้นเป็นของผู้ใช้อื่นจะไม่มี grade
- `created` คืน grade ทั้งก้อนรวม `items`; `items` ไม่ถูกเก็บในฐานข้อมูล
- `tags` = `deriveTags(lesson, ex, section, getTaughtWords(day))`; `created_at` = `createdAt` ของ client ที่ตัดเข้า `[floor, now]`
- แถวแรกของวันนั้นสร้าง `progress` เป็น `in_progress` (`started_at` = `created_at` ที่เก่าที่สุดของรายการที่เพิ่งบันทึก) ไม่เคยแตะแถวที่มีอยู่ (ไม่ลดจาก `done`)
- จบบท: `progress.score` = ค่าเฉลี่ยของ `score` ของแถวล่าสุดต่อ exercise ที่ `attempt_no = 1`, `source = 'lesson'`, `score IS NOT NULL` ของวันนั้น (`null` ถ้าไม่มี); วัน streak = วันที่ท้องถิ่น (`profiles.timezone`, ถอยกลับ Asia/Bangkok) ของ `completedAt` ที่ตัดแล้ว ไม่ใช่เวลา server เพื่อให้การส่งซ้ำจากคิว offline นับถูกวัน; `current_day = min(365, max(current_day, day + 1))`
- ถ้า attempt ของวันที่ `done` แล้วมาถึงทีหลัง (จบบทชนะ race กับ attempt ของตัวเอง) `progress.score` ถูกคำนวณใหม่จาก attempt ที่ `created_at <= completed_at` เท่านั้น (เล่นบทที่จบแล้วซ้ำภายหลังไม่เขียนคะแนนทับ); `started_at` ของวันที่ยังไม่ `done` ย้ายไปเป็นค่าที่เก่าสุด
- จบซ้ำวันที่ `done` แล้ว: ไม่เปลี่ยนอะไร (คง `completed_at` และ `score` ที่เก็บไว้) และคืนข้อมูลที่เก็บไว้ในรูปแบบเดิม; จบพร้อมกันสองคำขอนับครั้งเดียว (ล็อก profile แล้วล็อกแถว progress ของวันนั้นก่อนคำนวณคะแนน)

#### การล็อกบทเรียน

เล่นได้เมื่อ `day <= playableDay` ใช้ `isDayUnlocked(day, playableDay)` จาก `src/lib/attempts/unlock.ts` ทั้งสองฝั่ง `playableDay` = `profiles.current_day` (= วันสูงสุดที่เรียนจบ + 1) ยกเว้นขณะที่แบบทดสอบประจำเดือน A กั้นวัน A+1 อยู่ (`current_day = A+1`, มีไฟล์ A, ยังไม่มีผลของ A, ยังไม่เริ่มวัน A+1) ซึ่ง `playableDay = current_day − 1 = A` คำนวณสดด้วย `blockingCheckpoint()`/`getCheckpointGate()` ไม่มีข้อมูลค้างในฐานข้อมูล (`docs/plans/checkpoint-plan.md` D1, D15) ใช้ใน `POST /api/attempts` (รายการ `d…`), `POST /api/lessons/complete`

#### กติกาของคิว offline

- เข้าก่อนออกก่อนอย่างเคร่งครัด `completeLesson` ส่งหลัง attempt ก่อนหน้าทั้งหมด และ batch ไม่ข้ามหลัง `completeLesson` (attempt ที่เข้าคิวหลังการจบบทจะไม่ถูกส่งก่อนมัน)
- **ทิ้งจากคิว:** รายการที่ได้ `created`, `duplicate` หรือ `rejected` (ส่งซ้ำก็ได้ผลเดิม); `completeLesson` ที่ได้ `400` หรือ `409`; คำขอ `/api/attempts` ที่ได้ `400` (envelope ผิด ส่งซ้ำก็ผิดเหมือนเดิม)
- **เก็บไว้ส่งใหม่:** network error, timeout และ `5xx` เท่านั้น
- `attempts` เป็นแบบ append-only ไม่แก้ไขภายหลัง
- **เก็บไว้ในเครื่อง (IndexedDB, ตั้งแต่ 2026-12-07):** `createHttpSink({ store, learner })` รับ `QueueStore` (`src/lib/offline/queue-store.ts`: `load`, `put`, `remove`, `clearLearner`) แบบ optional; `getSyncSink()` ใช้ `createIdbQueueStore()` (`idb-store.ts`, ฐานข้อมูล `ezh-offline-queue`, object store `queue`, keyPath `id`, ไม่มี library) เมื่อเบราว์เซอร์มี IndexedDB กติกาการส่งทั้งหมดข้างบนไม่เปลี่ยน
  - **รูปของ record:** `{ id, at, seq, learner, entry }` โดย `learner` = `{ id, name }` ของผู้เรียนที่บันทึก (ตั้งแต่ 2026-12-14; ไม่เปลี่ยน version ของ IndexedDB ซึ่งคงเป็น 1: ข้อมูลอยู่ใน record ไม่ใช่ใน schema การขึ้น version จะทำให้หน้าของ build ก่อนหน้าที่ยังเปิดอยู่เปิดคิวไม่ได้ (`VersionError`) และการ revert เปิดฐานข้อมูลไม่ได้อีก), `id` = `attempt|<id>`, `review|<id>` หรือ `complete|<คีย์ในคิว>` (รายการเดียวกันได้ id เดียวกันทุกแท็บ เขียนซ้ำคือเขียนทับ ลบซ้ำไม่ error), `at` = เวลาที่เข้าคิวครั้งแรก (ms) และ `seq` = ตัวนับในรอบนั้น (ลำดับของรายการใน ms เดียวกัน), `entry` = `{ kind: "attempt", item }`, `{ kind: "review", item }` หรือ `{ kind: "complete", completion: "lesson" | "practice" | "checkpoint" | "review" | "bonus" | "checkin" | "piece", key, req }` (เก็บเฉพาะข้อมูล ส่วน `isResponse`/`settle`/`promise` สร้างใหม่ตอนอ่านกลับ)
  - **เขียน/ลบ:** เขียนเมื่อเข้าคิว ลบเมื่อออกจากคิวทุกทาง (`created`, `duplicate`, `rejected`, ทิ้งเพราะ 4xx/413, คำขอจบที่ได้ผลหรือยอมแพ้) รายการที่ยังรอส่งยังอยู่ในเครื่อง ไม่มีทางไหนลบ record ก่อน server ตอบ ยกเว้นการทิ้งของผู้เรียนเอง (ข้างล่าง)
  - **"เก็บไว้แล้ว" นับเมื่อเขียนเสร็จจริง:** `getState().durable` เป็น `true` เฉพาะเมื่อที่เก็บใช้ได้ **และ**การเขียนของทุกรายการในคิวเสร็จแล้ว ระหว่างที่ยังเขียนไม่เสร็จ (ตอนเปิดแอปอาจหลายวินาที) `UnsavedNote` ยังถามก่อนปิดหน้าและใช้ข้อความ "ยังไม่ได้บันทึก อย่าปิดหน้านี้"
  - **อ่านกลับตอนเริ่ม:** sink อ่านทุก record ครั้งเดียวตอนสร้าง และไม่ส่งอะไรจนกว่าจะอ่านเสร็จหรือครบ 5 วินาที ถ้าคำตอบมาช้ากว่านั้น**ยังใช้**: วางระหว่างสองคำขอ (ไม่แตะคำขอที่กำลังส่ง) ไว้หน้ารายการของรอบนี้ทั้งหมดตามลำดับ `at`, `seq` และข้ามรายการที่รอบนี้ถืออยู่หรือส่งไปแล้ว (id เดียวกัน) คำขอจบที่อ่านกลับมาไม่มีใครรอหน้าจบ ส่งแล้วผลก็จบไปเฉยๆ
  - **record ที่อ่านไม่ได้** (รูปผิด, ไม่ผ่าน schema ของ contract, ชนิดที่ build นี้ไม่รู้จัก) ถูกข้ามแต่**ไม่ลบ** (build อื่นอาจอ่านได้) ไม่นับเป็นรายการที่รอ ลบได้ด้วยการทิ้งของผู้เรียนเท่านั้น
  - **ของใคร (login plan F.2):** `recordOwner` (`src/lib/api-client/learner.ts`) กฎเดียวที่ sink และ `clearLearner` ใช้: record ที่มี `learner` = ของคนนั้น; **record ที่ไม่มี `learner` เลย (เขียนโดย build ก่อน 2026-12-14) = ของ `local`** (ตอนนั้นมีผู้เรียนคนเดียว และเครื่องของคนที่สองเข้าแอปไม่ได้) ไม่มีการเขียนทับเพื่อเติม `learner`; เจ้าของตัดสินจาก `learner.id` (ข้อความไม่ว่าง) อย่างเดียว ชื่อไม่มี = `""`; id อ่านไม่ได้ = ไม่ใช่ของใคร (ไม่ส่ง ไม่ลบ, log) sink ของผู้เรียน A อ่านกลับเฉพาะ record ของ A ของคนอื่นไม่ส่ง ไม่ลบ ไม่แก้ ไม่อยู่ใน `pending` แต่นับต่อคนใน `getState().others` (`[{ id, name, count }]`) และ record ที่ไม่มีใครส่ง (ไม่ใช่ของใคร หรือของ A ที่ build นี้อ่านไม่ได้) นับใน `getState().unreadable` นับตอนเริ่ม หลังคิวว่างทุกครั้ง หลังทิ้ง และเมื่อการ์ดเปิด (`refreshWaiting()`) การ์ด "รายการที่รอส่ง" แสดง "มีคำตอบของ <ชื่อ> N รายการรอส่งในเครื่องนี้ จะส่งเมื่อ <ชื่อ> เข้าสู่ระบบในเครื่องนี้" (ชื่อว่าง = "ผู้เรียนอีกคน", ไม่มีปุ่มทิ้งของคนอื่น), บรรทัดเงียบ "มี N รายการที่อ่านไม่ได้ในเครื่องนี้ เก็บไว้ในเครื่องนี้ และจะไม่ถูกส่ง" และหลัง 401 `wrong_learner` (`getState().wrongLearner`, ล้างเมื่อมีคำขอที่สำเร็จ) "คำตอบที่รอส่งเป็นของผู้เรียนอีกคน เก็บไว้ในเครื่องนี้ และจะส่งเมื่อคนนั้นเข้าสู่ระบบในเครื่องนี้"
  - **ผู้เรียนของหน้า:** root layout ส่ง `learner` ให้ `<OfflineQueue>` ซึ่ง**ห่อทั้งหน้า**และ `bindPageLearner()` ตอน render (parent render ก่อนลูกเสมอ จึงผูกก่อนที่อะไรในหน้าจะเรียก `getSyncSink()`/`apiFetch()`) ค่านี้มาจาก session (`layoutLearner()`, ข้อ 4.2) หน้าสาธารณะได้ `null`; ยังไม่ผูก = `local` (root layout ผูกทุกหน้าเสมอ); `null` = ไม่มีใครเข้าสู่ระบบ (sink ไม่ส่งและไม่เขียนอะไร) ถ้าผูกคนอื่นระหว่างที่หน้ายังอยู่ (ไม่ควรเกิด: login/logout เป็น full page load) sink เดิมถูกปลดและครั้งถัดไปได้ sink ใหม่
  - **`learner-claim`:** ทุกคำขอ API จากหน้าผ่าน `apiFetch` (`src/lib/api-client/api-fetch.ts`) ซึ่งใส่ header `learner-claim: <id>` (เฉพาะ URL `/api/` ของแอปเอง ไม่อยู่ใน URL หรือ key ใดๆ) sink ใส่ id ของผู้เรียนที่บันทึกรายการ **ที่เปรียบเทียบมีที่เดียว:** `runJsonRoute` (`claimRefused` ใน `src/lib/server/route.ts`) หลังตรวจ body และหลัง `getCurrentUserId()`: claim ไม่ตรง = **401** `{ "error": "wrong_learner" }` (`no-store`) ซึ่ง sink ทุก build พักไว้ ไม่ทิ้ง **ไม่มี claim = 401 `wrong_learner`** ตั้งแต่ PR 4 (คิวของหน้า build เก่าพักและเก็บไว้ ส่งเมื่อโหลดหน้าใหม่) route `/api/auth/*` ไม่ใช้ wrapper นี้ claim **ไม่ใช่การยืนยันตัวตน**: ผู้ใช้ของคำขอมาจาก `getCurrentUserId()` เท่านั้น claim ทำได้แค่ทำให้ server ปฏิเสธ **ตัวตรวจ:** `src/lib/api-client/fetch-guard.test.ts` ล้มเมื่อมีไฟล์ใน `src/` (ไม่ใช่เทสต์) เรียก `fetch(` หรือ `globalThis/window/self.fetch` เอง หรืออ้าง `fetch` เปล่า (กำหนดค่า, destructure, `.bind`), `new Request(`, `sendBeacon`, `XMLHttpRequest`, `EventSource` ยกเว้นรายการ `ALLOWED` ที่ระบุการใช้ที่อนุญาตแน่นอนพร้อมเหตุผล (`api-fetch.ts` เอง, `sw/worker.ts` ที่มีแค่ type ของ scope, `lib/ai/client.ts` ฝั่ง server)
  - **refresh หลังส่งรายการที่ค้างครบ:** `OfflineQueue` (`src/components/pwa/OfflineQueue.tsx`) อยู่ใน root layout จึงสร้าง sink ทุกหน้า เมื่อรายการที่อ่านกลับมาได้คำตอบจาก server ครบ (`onRestoredSent`) จะ `router.refresh()` **ครั้งเดียว** และ**เฉพาะ**เมื่อหน้าที่เปิดอยู่เป็นหน้าเมนูของ `src/app/(main)/` (`/`, `/practice`, `/progress`, `/settings`) หน้าอื่น (บทเรียน, บทฝึก/บททดสอบจุดอ่อน, แบบทดสอบ, ทวนคำ, หน้าออฟไลน์) ไม่ refresh เพราะจะสร้างหน้าใหม่ใต้มือผู้เรียน (เช่น บทฝึกเปลี่ยนข้อ) การไปหน้าถัดไปได้ข้อมูลใหม่อยู่แล้ว
  - **ที่เก็บพัง:** (ไม่มี IndexedDB, โหมดส่วนตัว, quota เต็ม, เปิดฐานข้อมูลไม่ได้) log ครั้งเดียว คิวทำงานต่อในหน่วยความจำ ไม่หยุดการส่งหรือการเล่น และ `durable` เป็น `false` ถ้าคำสั่งถัดไปของที่เก็บสำเร็จ ถือว่ากลับมาใช้ได้: เขียนรายการที่พลาดไปใหม่แล้ว `durable` กลับเป็น `true` adapter รับมือกับ iOS ที่ปิด connection ตอนแอปอยู่เบื้องหลัง: `onclose` หรือ `InvalidStateError` ตอนเริ่ม transaction ทำให้เปิดใหม่หนึ่งครั้งก่อนรายงานว่าพัง และ connection ที่มาถึงหลังการเปิดถูก `blocked` จะถูกปิดทิ้ง
  - **สองแท็บ (หรือรีโหลดที่แข่งกับหน้าเก่า):** ใช้ IndexedDB เดียวกัน แต่ละแท็บอ่านกลับครั้งเดียวตอนเริ่ม และลบเฉพาะ record ของรายการที่ตัวเองถืออยู่ ทั้งสองแท็บจึงอาจส่งรายการเดียวกัน (server กันซ้ำด้วย id: ได้ `duplicate` หรือผลเดิมของคำขอจบ) แต่ไม่มีแท็บไหนลบรายการที่อีกแท็บเพิ่งเข้าคิว
  - **รายการเก่า:** ไม่มีวันหมดอายุฝั่ง client คำตอบที่ค้างหลายวันยังถูกส่ง server เป็นคนตัดสิน สิ่งที่ผู้เรียนเห็น: ถ้า server รับ หน้าเมนูจะ refresh หนึ่งครั้งแล้วตัวเลขเป็นปัจจุบัน; ถ้า server ปฏิเสธ (เช่น คำตอบบททดสอบจุดอ่อนของวันอื่น, จบบทของวันที่ถูกล็อก 409, สอบซ้ำวันเดียวกัน `retake_tomorrow`) รายการถูกทิ้งเงียบๆ ไม่มีข้อความแจ้ง ข้อความ "ยังไม่ได้ส่ง" หายไป
  - **คิวที่ไม่มีวันหมด และทางออกของผู้เรียน:** รายการที่ได้ 5xx/408/429 ตลอด (หรือ batch ที่ 200 แต่ผลไม่ตรงกันตลอด) ไม่ถูกทิ้งอัตโนมัติ และกั้นทุกอย่างข้างหลังข้ามการเปิดแอป หน้า `/settings` จึงมีการ์ด "รายการที่รอส่ง" (`src/components/settings/PendingQueueCard.tsx`, แสดงเฉพาะเมื่อมีรายการรอ): จำนวนรายการและ "ค้างตั้งแต่" (`getState().oldestAt`, เวลาเข้าคิวครั้งแรก) ปุ่ม "ทิ้งรายการที่ค้างส่ง" แล้วต้องกดยืนยันอีกครั้ง ("ยืนยัน ทิ้ง N รายการ", ไม่ใช้ dialog ของเบราว์เซอร์) พร้อมคำเตือนว่าคำตอบเหล่านี้จะไม่ถูกบันทึกและเอากลับมาไม่ได้ `discardAll()` ล้างคิวในหน่วยความจำและ record **ของผู้เรียนนี้**ทั้งหมดในที่เก็บ (`clearLearner`: รวม record ที่อ่านไม่ได้ และของแท็บอื่นที่ยังไม่ได้ส่ง; ของ `local` รวม record ที่ไม่มี `learner`) record ของผู้เรียนอื่นไม่ถูกแตะ คำขอจบที่รออยู่ได้ `rejected` 400 (หน้าจบไม่ค้าง) คำตอบของคำขอที่ส่งไปก่อนการทิ้งไม่แตะคิว
  - **ข้อจำกัดของ iOS:** ไม่มี Background Sync (ส่งเมื่อเปิดแอปเท่านั้น) และ Safari อาจลบข้อมูลของเว็บ (รวม IndexedDB) ที่ไม่ได้ติดตั้งลงหน้าจอโฮมเมื่อไม่ได้เปิดราว 7 วัน รายการที่ค้างนานกว่านั้นใน Safari แบบไม่ติดตั้งอาจหาย

`SyncSink.completeLesson(c)` คืน `Promise<CompleteResult>` (`src/lib/offline/sink.ts`):
- `{ status: "done", response }` เมื่อ server ตอบ 200
- `{ status: "queued" }` เมื่อส่งตอนนี้ไม่ได้ (offline, `5xx`, หรือยังมี attempt ก่อนหน้าค้างอยู่หลังพยายามส่งคิวหนึ่งรอบ) แล้วจะส่งภายหลังตามลำดับ
- `{ status: "rejected", code: 400 | 409 }` ถูกทิ้งจากคิว (409 = วันนั้นล็อก)

#### Component ของ exercise

`ExerciseProps<T>` (`src/components/exercises/types.ts`): `exercise`, `vocab`, `onAnswer`, `onContinue`, `result?`
- เรียก `onAnswer` ครั้งเดียวต่อ exercise ด้วยคำตอบที่ครบ; ชนิดที่ไม่มี attempt (`phoneme_intro`) และปุ่ม "ข้าม" เมื่อไม่มีเสียงเรียก `onContinue` เท่านั้น ไม่เรียก `onAnswer`
- เสียงมาจาก `useAudio()` ใน `src/lib/audio/context.tsx` (`AudioProvider` ครอบ player; ไม่มี provider จะได้ `createSilentAudioSource()` และ accent `us`) test ครอบด้วย provider จำลอง
- `result` ถูกตั้งหลังตอบ: ล็อก input แล้วไฮไลต์ถูก/ผิด; `result.items` (ชนิดหลายรายการ: `minimal_pair`, `read_passage`, `fill_blank`, `vocab_match` เรียงตามลำดับในข้อ) บอกว่ารายการไหนผิด API ส่ง `items` กลับด้วย
- รอบทวนท้ายบท player mount component ใหม่ด้วย `key={`${exercise.id}-${attemptNo}`}` และ `result` เป็น undefined component จึงต้องไม่เก็บ state นอก React state

#### ข้อควรระวังฝั่ง server และหน้า day

- หน้า `/day/[day]` ต้องดึง vocab ของ `vocab_match` (id ใน `pairs`) มาด้วย ไม่ใช่แค่ `lesson.vocab` (`getVocabLookup`)
- `fill_blank` รับคำตอบที่ถูกได้หนึ่งสตริงต่อช่อง (ข้อจำกัดที่ทราบแล้ว)

#### กติกาการตรวจ (`gradeExercise`)

ทุกคะแนนเป็นเศษส่วน 0..1; `correct` ของข้อที่มีหลายรายการหมายถึงถูกครบทุกรายการ

| type | `answer.kind` | `correct` / `score` |
|---|---|---|
| `listen_choose` | `choice` (index ต้องอยู่ใน `choices`) | ตรง `answer` / 1 หรือ 0 |
| `read_passage` | `choices` (หนึ่งต่อคำถาม ต้องครบทุกคำถาม) | ถูกครบ / สัดส่วนที่ถูก (+ `items`) |
| `minimal_pair` | `pairs` (หนึ่งต่อคู่ ต้องครบทุกคู่) | ถูกครบ / สัดส่วนที่ถูก (+ `items`) |
| `dictation` | `text` | ตรงกับ `accept` หรือ `audioText` หลัง normalise / 1 หรือ 0 |
| `translate_th_en` | `text` | ตรงกับ `accept` หลัง normalise / 1 หรือ 0 |
| `arrange_words` | `text` (แผ่นป้ายที่ต่อกัน) | ตรง `answer` หรือรายการใน `accept` หลัง normalise / 1 หรือ 0 |
| `fill_blank` | `texts` (หนึ่งต่อ `___`) | ถูกครบ / สัดส่วนที่ถูก (+ `items`) |
| `vocab_match` | `match` (ชุด key ต้องเท่ากับ vocabId ของ `pairs` พอดี) | จับคู่ถูกครบ / สัดส่วนที่ถูก (+ `items`) |
| `repeat_after_me`, `shadowing`, `speak_answer` | `self` | `rating === "ok"` / `null` |
| `free_write` | `text` | จำนวนคำ `>= minWords` / `null` |
| `free_write` / `speak_answer` ที่มี `checklist` (ภารกิจ) | `text` / `self` + `checklist: boolean[]` (ติ๊กของผู้เรียน หนึ่งค่าต่อข้อ) | เหมือนข้อที่ไม่มีรายการ: ติ๊กไม่เปลี่ยน `correct` และ `score` เป็น `null` เสมอ (ไม่นับในคะแนนบท ไม่เป็นหลักฐานของจุดอ่อน); จำนวนติ๊กไม่เท่าจำนวนข้อในบท หรือส่งติ๊กมากับข้อที่ไม่มี `checklist` (ทุกชนิด) = `kind_mismatch`; ไม่ส่งติ๊กเลยยังรับ (คิวออฟไลน์ของ client รุ่นเก่า); ติ๊กเก็บใน `attempts.answer` (jsonb) ไม่มีการเปลี่ยนฐานข้อมูล |
| `spell_word` | `text` | ถูก = ตรงกับตัวสะกดที่ยอมรับของคำในคลัง (`acceptedSpellings`: `word`, ตัวสะกดอีกแบบของ entry, คู่ UK/US) หลัง normalize; `score` 1 หรือ 0; กลับมาในรอบทบทวน (attempt 2) ได้; `gradeExercise` รับตัวค้นคำเป็นอาร์กิวเมนต์ที่สาม (เครื่อง: `VocabLookup` ของหน้า, server: คลังคำ) หาคำไม่เจอ = `unsupported` |
| `use_in_sentence` | `self` + `text` (ประโยคที่พิมพ์ ไม่เกิน 500 ตัวอักษร) | `rating === "ok"` / `null` (ไม่นับในคะแนนบท ไม่อยู่ในรอบทบทวน เหมือน `speak_answer`); ต้องมี `text` ที่ผ่าน `checkSentence` (มีรูปหนึ่งของคำ, อย่างน้อย 3 คำ, ไม่เกินความยาว) ซึ่งเครื่องตรวจก่อนให้ประเมิน และ server ตรวจซ้ำด้วยฟังก์ชันเดียวกันกับคำในคลัง ไม่ผ่านหรือไม่มี `text` = `kind_mismatch`; หาคำไม่เจอ = `unsupported`; ประเภทพูด (`repeat_after_me`, `shadowing`, `speak_answer`) ที่ส่ง `text` มา = `kind_mismatch` |
| `roleplay` (มี `turns`) | `roleplay`: `turns` หนึ่งรายการต่อตาของบท (`spoken` หรือ `typed` + `text` ไม่เกิน 200 ตัวอักษร ตัดช่องว่างแล้ว ไม่ว่าง), `goals` หนึ่งค่าต่อเป้าหมาย | ติ๊กครบทุกเป้าหมาย / `null` (ไม่นับในคะแนนบท ไม่อยู่ในรอบทบทวน ไม่เป็นหลักฐานของจุดอ่อน เหมือน `speak_answer`); จำนวน `turns` หรือ `goals` ไม่ตรงกับข้อในบท, ข้อความที่พิมพ์ว่างหรือเกินความยาว = `kind_mismatch` (เกิดได้เมื่อบทในเครื่องกับ server ต่างรุ่นกัน: คิวทิ้งรายการนั้น ไม่ส่งซ้ำ และวันยังจบได้เพราะการจบบทไม่ต้องมี attempt ของข้อนี้); attempt 2 = `invalid`; ไม่มีการเปลี่ยนฐานข้อมูล (`attempts.answer` เป็น jsonb) |
| `phoneme_intro`, `grammar_note`, `roleplay` ที่ไม่มี `turns` | - | ไม่มี attempt (`unsupported`) |

ความยาว/ชุด key ของ `selected`/`texts`/`pairs` ที่ไม่ตรงกับ exercise (ทุกชนิดหลายรายการรวม `vocab_match`) และ index นอกช่วงของ `listen_choose` เป็น `kind_mismatch` (UI ส่งเฉพาะคำตอบที่ครบ) `correctAnswerText(ex)` คืน `string[]` หนึ่งรายการต่อข้อ (ไม่รวมด้วย `,` เพราะตัวเลือกมีจุลภาคเอง เช่น "M, A, I") และคืน `[]` เมื่อไม่มีอะไรให้เฉลย

รอบทวนท้ายบทใช้ได้เฉพาะชนิดที่ตรวจอัตโนมัติ (`isRetryable(type)` ใน `src/lib/answers/grade.ts`): ไม่รวม `phoneme_intro`, ข้อพูดที่ประเมินตัวเอง และ `free_write`

#### `tags`

- `phoneme:<p>`: ถ้า exercise มีฟิลด์ `phonemes` ใช้ค่านั้นตรงๆ (ทุกชนิด) ไม่งั้นใส่ให้ section pronunciation และ `minimal_pair` / `phoneme_intro` ตามรหัสของ `phoneme_intro` ทุกข้อในบทนั้น (วันทบทวนที่ไม่มีทั้งสองอย่างจึงไม่มี tag นี้ จนกว่าจะเติม `phonemes` ใน content)
- `vocab:<id>` (explicit): ทุก `vocabId` ที่ exercise ระบุ ใช้เสมอ
- `vocab:<id>` (implicit): ทุกคำที่**สอนแล้วถึงวันของบทนี้** (ไม่ใช่แค่ `lesson.vocab` วันทบทวนจึงได้ tag) ที่ปรากฏเป็นคำเต็มในข้อความอังกฤษของ exercise แยกคำด้วยตัวที่ไม่ใช่ตัวอักษร/ตัวเลข/apostrophe (`"Sam:"` และ `"(pen)"` ตรง `cat` ไม่ตรงใน `category`) server ส่งแผนที่คำที่สอนแล้วจาก `getTaughtWords(day)` (`src/lib/content/repo.ts` cache ใน production) เข้า `deriveTags`
  - `listen_choose` อ่านเฉพาะ `audioText` กับตัวเลือกที่ถูก (ไม่รวมตัวเลือกผิดหรือคำถาม) `read_passage` อ่านเฉพาะบทอ่านกับตัวเลือกที่ถูก
  - **ยกเว้น**ใน section pronunciation และ exercise ชนิด `minimal_pair` / `phoneme_intro` ไม่ใส่ `vocab:` แบบ implicit เพราะการตอบผิดในข้อฝึกเสียงไม่ได้แปลว่าไม่รู้คำศัพท์

tag ที่ขึ้นต้นด้วย `weakness:` สงวนไว้สำหรับ attempt ของ drill/retest (ตั้งโดย drill player ในอนาคต) `deriveTags` ไม่สร้าง tag นี้เด็ดขาด
