---
name: ezh-ui
description: UI and UX rules of English Zero to Hero. Read before designing, building, restyling or reviewing any screen or component of this app.
---

# UI and UX of English Zero to Hero

## Who uses it
One Thai adult, a beginner in English, studying about 20 minutes a day for 365 days on an iPhone. The app is installed to the home screen, used one-handed, sometimes with no network. The interface is in Thai; English appears as the thing being learned. The job of the design: make starting today's lesson the obvious thing to do, make each answer feel acknowledged, and make a year of progress visible.

## Rules a machine already enforces (do not fight them; `make check` fails)
- Colours come only from the tokens in `src/app/globals.css` (`bg-card`, `text-fg`, `border-line`, `text-muted`, `bg-accent` ...). No Tailwind palette colours, no hex or rgb in `src/` (`src/lib/theme/color-scan.test.ts`). A new colour is a new token, in the light block and both dark blocks, with contrast of text at least 4.5:1 (`src/lib/theme/tokens.test.ts`).
- No tight line height on Thai: Thai has marks above and below the line (`src/lib/theme/fonts.test.ts`).
- ui-v3 system (`src/lib/theme/ui-scan.test.ts`): no text under 14px, radii only `rounded-xl` (12px, tappables), `rounded-[20px]` (blocks) and `rounded-full`, no line height under 1.4 (a `text-2xl`+ or `text-xs` needs a `leading-*` in the same string), buttons and links with a written class list need `min-h-11` and a 44px width or block display. An exception goes in its `ALLOW` list with a reason, not a silent skip.
- Thai text is never inside `lang="en"`; English shown to the learner is inside `lang="en"`.
- `src/app/(main)/` holds exactly the four menu pages (วันนี้, ฝึกเพิ่ม, พัฒนาการ, ตั้งค่า); every other screen lives in `(learn)` with no menu bar.

## Rules people must keep
- Every screen works at 360px wide with no sideways scroll, in light and dark.
- Touch targets are at least 44px high (`min-h-11`); the main action of a screen sits where a thumb reaches, and the answer bar and "ถัดไป" stay fixed at the bottom of a lesson.
- Green and red mean correct and wrong only, always with a ✓ or ✗ as well. The `pic-green`/`pic-red` tokens exist only inside word pictures (`content/jigsaw/`), never on a screen (`src/lib/theme/picture-colours.test.ts`). The accent colour marks the one main action of a screen.
- Fonts: Noto Sans Thai (Thai), Inter (English), Noto Sans (IPA). Changing a typeface is the owner's decision.
- One component for one job. Look in `src/components/ui/` before making a new one.
- Motion only answers an action or marks a result, and is switched off under `prefers-reduced-motion`.
- Words: plain Thai from the learner's side, the same name for the same thing on every screen, a button says what it does, an error says what happened and what to do next.
- The app must keep working offline for a screen already opened; never design a screen that needs the network to show its main content without an offline state.

## What the owner decides
How the app looks and the order of use are the owner's taste: show pictures of the real screens and let them choose. Do not propose paid features (TTS files, pronunciation scoring, AI checking, AI conversation), login, push notifications or a placement test.

## Defaults to avoid
These make an app look generated rather than designed: every block as the same rounded card with the same border, one radius on everything, labels in small grey text above every value, meta text joined with middle dots, a single accent word in a heading, decoration that carries no information. Use structure only where it says something about the content, and spend boldness in one place per screen.

## How to see the real thing
- `docs/FEATURE_MAP.md` lists every screen: its URL, the steps to reach it and the text that proves it rendered.
- The dev app runs in Docker at `http://localhost:3000` (the owner starts Docker; never start it yourself). Look at 360px wide, in light and dark (the theme is the cookie `ezh-theme`, set from `/settings`).
- A fresh dev database has almost nothing on it. Screens such as progress, weak points, the word bank and practice sets need a learner with history: seed the dev database (`english_zero_to_hero_dev`, never the production one), take the pictures, then delete what you seeded.
- Earlier proposals and the decisions already taken are in `design/README.md`.

## Done means
Checked in the running app at 360px in light and dark, the screenshots saved next to the proposal or named in the PR, `make check` green, and `docs/FEATURE_MAP.md` updated when a screen or its proving text changed. Not checked on a real iPhone unless the owner did it: say so.
