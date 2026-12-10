#!/usr/bin/env python3
"""Builds the ui-v3 static mockups: one HTML file per screen (light and dark side by side) and index.html (all screens).

Run from anywhere:  python3 design/ui-v3/build.py
Every file is self-contained: inline CSS, inline SVG, no JavaScript, no external requests, no web fonts.
Colours come only from the app's tokens (copied from src/app/globals.css); no new token is introduced.
"""
from pathlib import Path

OUT = Path(__file__).resolve().parent / "mockups"

# ---------------------------------------------------------------- tokens (copied from src/app/globals.css)
LIGHT = """--bg:#f7f8fa;--card:#ffffff;--surface:#f0f2f5;--line:#d9dee5;--control:#7d8795;--fg:#151a21;--muted:#5b6573;
--accent:#3557d6;--on-accent:#ffffff;--good:#1f8a5b;--bad:#c8323f;--hint:#8a6a12;--good-fg:#146b45;--bad-fg:#a82833;
--hint-fg:#75570c;--good-soft:#e3f4ec;--bad-soft:#fbe6e8;--hint-soft:#f6eeda;--ring:#3557d6;color-scheme:light;"""
DARK = """--bg:#0e1116;--card:#161b22;--surface:#1d232c;--line:#2a323d;--control:#667282;--fg:#e8ecf1;--muted:#97a1af;
--accent:#7c9cff;--on-accent:#0e1116;--good:#4cc38a;--bad:#f0717b;--hint:#d8b25a;--good-fg:#4cc38a;--bad-fg:#f0717b;
--hint-fg:#d8b25a;--good-soft:#12281f;--bad-soft:#2e1b1f;--hint-soft:#2b2414;--ring:#7c9cff;color-scheme:dark;"""

CSS = """
:root,[data-theme=light]{%LIGHT%}
[data-theme=dark]{%DARK%}
*,*::before,*::after{box-sizing:border-box}
html,body,h1,h2,h3,p,ul,ol,dl,dd,figure{margin:0}
ul,ol{padding:0;list-style:none}
body{font-family:"Noto Sans Thai","Inter",system-ui,sans-serif;background:var(--surface);color:var(--fg);padding:24px;line-height:1.6}
:lang(en){font-family:"Inter","Noto Sans Thai",system-ui,sans-serif}
a{color:inherit;text-decoration:none}
button{font:inherit;color:inherit;background:none;border:0;padding:0}
svg{display:block;flex:none}

/* ---- presentation (not part of the app) */
.page-head{max-width:1200px;margin-bottom:24px}
.page-head h1{font-size:22px;line-height:1.4}
.page-head p{font-size:16px;color:var(--muted);max-width:70ch}
.group{margin-bottom:48px}
.group>h2{font-size:18px;line-height:1.5;margin-bottom:12px}
.gallery{display:flex;flex-wrap:wrap;gap:32px;align-items:flex-start}
.shot{display:flex;flex-direction:column;gap:8px;width:360px}
.shot figcaption{font-size:14px;color:var(--muted)}
.shot figcaption a{color:var(--accent);text-decoration:underline}

/* ---- the phone: 360px wide, everything inside uses the tokens of its own data-theme */
.phone{position:relative;width:360px;height:760px;overflow:hidden;background:var(--bg);color:var(--fg);border-radius:32px;
  outline:1px solid var(--line);font-size:16px;line-height:1.6}
.phone.long{height:auto;min-height:760px}
.scr{display:flex;flex-direction:column;gap:24px;min-height:760px;padding:56px 20px 24px}
.scr.under-nav{padding-bottom:128px}
.scr.player{padding-top:12px;gap:24px;padding-bottom:200px}

/* ---- type scale: Thai never below 14px, Thai line height 1.4 (headings) to 1.6 (body) */
.t-num{font-size:48px;line-height:1.1;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums} /* digits only */
.t-day{font-size:30px;line-height:1.4;font-weight:700}
.t-title{font-size:22px;line-height:1.4;font-weight:700}
.t-sub{font-size:18px;line-height:1.5;font-weight:600}
.t-body{font-size:16px;line-height:1.6;font-weight:400}
.t-small{font-size:14px;line-height:1.6}
.muted{color:var(--muted)}
.wrap{overflow-wrap:anywhere}
.stack{display:flex;flex-direction:column}
.g4{gap:4px}.g8{gap:8px}.g12{gap:12px}.g16{gap:16px}.g24{gap:24px}
.numline{display:flex;align-items:baseline;gap:6px}
.numline .unit{font-size:18px;line-height:1.5;font-weight:600}

/* ---- radius 12: things you tap. radius 20: blocks that hold things. Circles/pills are fully round. */
.btn{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;width:100%;padding:12px 16px;border-radius:12px;
  border:1px solid transparent;font-size:16px;font-weight:600;line-height:1.5;text-align:center}
.btn-primary{background:var(--accent);color:var(--on-accent)}
.btn-secondary{border-color:var(--line);color:var(--fg)}
.btn-on-accent{background:var(--card);color:var(--accent)}
.actions{display:flex;flex-direction:column;gap:12px;margin-top:auto}

.block{background:var(--card);border-radius:20px;padding:20px;display:flex;flex-direction:column;gap:16px}
.list{background:var(--card);border-radius:20px;overflow:hidden}
.row{display:flex;align-items:center;gap:12px;min-height:56px;padding:10px 16px;color:var(--fg)}
.row+.row,.row+details,details+.row{border-top:1px solid var(--line)}
.row .grow{flex:1;min-width:0}
.row .end{margin-left:auto;display:flex;align-items:center;gap:4px;color:var(--muted);font-size:14px;white-space:nowrap}
.row.off{color:var(--muted)}
.icon{width:24px;height:24px}
.icon-s{width:20px;height:20px}
.ic-muted{color:var(--muted)}
.sec-head{display:flex;flex-direction:column;gap:2px}

/* ---- home */
.app-head{display:flex;flex-direction:column;gap:2px}
.today-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.facts{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:14px;line-height:1.6;color:var(--muted)}
.facts li{display:flex;align-items:center;gap:6px}
.today-rows{margin:0 -20px -20px;border-top:1px solid var(--line)}
.today-rows .row{padding:10px 20px}
.goals{display:flex;flex-direction:column;gap:8px}
.goals li{display:flex;gap:10px;align-items:flex-start}
.goals li::before{content:"";flex:none;width:8px;height:8px;border-radius:50%;border:2px solid var(--accent);margin-top:8px}
.block.accent{background:var(--accent);color:var(--on-accent)}
.block.accent .muted,.block.accent .facts{color:var(--on-accent)}
.done-mark{display:flex;align-items:center;gap:8px;color:var(--good-fg);font-weight:600}
.done-mark .ring{width:28px;height:28px;border-radius:50%;border:2px solid var(--good);display:grid;place-items:center;font-size:15px;line-height:1}

.strip{display:flex;flex-direction:column;gap:12px;padding:0 4px}
.track{height:4px;border-radius:999px;background:var(--line);overflow:hidden}
.track i{display:block;height:100%;min-width:6px;border-radius:999px;background:var(--accent)}
.cells{display:grid;grid-template-columns:repeat(3,1fr)}
.cells>div{display:flex;flex-direction:column-reverse;gap:0;padding:0 8px}
.cells>div:first-child{padding-left:0}
.cells>div+div{border-left:1px solid var(--line)}
.cells dt{font-size:14px;line-height:1.6;color:var(--muted)}
.cells dd{font-size:18px;line-height:1.5;font-weight:700}
.quiet-link{display:flex;align-items:center;justify-content:space-between;min-height:44px;font-size:14px;color:var(--muted)}
.quiet-link b{color:var(--fg);font-weight:600}
.start-note{display:flex;gap:12px;align-items:center;font-size:14px;color:var(--muted);padding:0 4px}

/* ---- main nav (unchanged design D; drawn here only to show the space it takes) */
.navfade{position:absolute;left:0;right:0;bottom:0;height:120px;background:linear-gradient(to top,var(--bg) 60%,transparent)}
.nav{position:absolute;left:16px;right:16px;bottom:16px;height:64px;border-radius:999px;background:var(--card);border:1px solid var(--line);
  display:grid;grid-template-columns:repeat(4,1fr);align-items:center}
.nav a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;min-height:48px;color:var(--muted);font-size:14px;line-height:1.5}
.nav .cur{position:relative;top:-20px;width:54px;height:54px;margin:0 auto;border-radius:50%;background:var(--accent);color:var(--on-accent);
  box-shadow:0 0 0 6px var(--bg)}

/* ---- lesson player */
.phead{display:flex;flex-direction:column;gap:8px}
.phead .top{display:flex;align-items:center;gap:4px}
.iconbtn{display:grid;place-items:center;width:44px;height:44px;margin-left:-12px;border-radius:50%;color:var(--muted)}
.ptitle{flex:1;min-width:0;display:flex;align-items:baseline;justify-content:space-between;gap:12px;font-size:16px;line-height:1.5;font-weight:600}
.ptitle .count{font-size:14px;font-weight:400;color:var(--muted);white-space:nowrap}
.pbar{height:8px;border-radius:999px;background:var(--line);overflow:hidden}
.pbar i{display:block;height:100%;border-radius:999px;background:var(--accent)}
.audio{align-items:center;padding:24px 20px}
.chips{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.chip{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;min-width:44px;padding:8px 16px;border-radius:999px;
  border:1px solid var(--line);background:var(--surface);color:var(--fg);font-size:14px;font-weight:600;line-height:1.5}
.choices{display:flex;flex-direction:column;gap:12px}
.choice{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:12px 16px;border-radius:12px;border:1px solid var(--line);
  background:var(--card);color:var(--fg);font-size:16px;font-weight:500;line-height:1.5;text-align:left}
.choice .dot{flex:none;width:20px;height:20px;border-radius:50%;border:2px solid var(--muted);display:grid;place-items:center}
.choice .txt{flex:1;min-width:0;overflow-wrap:anywhere}
.choice .mk{font-size:18px;font-weight:700;line-height:1}
.choice.sel{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent);background:var(--surface)}
.choice.sel .dot{border-color:var(--accent)}
.choice.sel .dot::after,.choice.right.picked .dot::after,.choice.wrong .dot::after{content:"";width:10px;height:10px;border-radius:50%;background:currentColor}
.choice.sel .dot::after{background:var(--accent)}
.choice.right{border-color:var(--good);box-shadow:inset 0 0 0 1px var(--good);background:var(--good-soft);color:var(--good-fg)}
.choice.wrong{border-color:var(--bad);box-shadow:inset 0 0 0 1px var(--bad);background:var(--bad-soft);color:var(--bad-fg)}
.choice.right .dot,.choice.wrong .dot{border-color:currentColor}
.choice.rest{color:var(--muted)}

.actionbar{position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column;gap:16px;padding:16px 20px 28px;background:var(--bg)}
.actionbar.good{background:var(--good-soft);border-top:2px solid var(--good);border-radius:20px 20px 0 0;padding-top:20px}
.actionbar.bad{background:var(--bad-soft);border-top:2px solid var(--bad);border-radius:20px 20px 0 0;padding-top:20px}
.fb{display:flex;gap:12px;align-items:flex-start}
.fb-mark{flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;border:2px solid currentColor;font-size:20px;font-weight:700;line-height:1}
.good .fb{color:var(--good-fg)}
.bad .fb{color:var(--bad-fg)}
.fb-title{font-size:20px;line-height:1.5;font-weight:700}
.fb-answer{color:var(--fg);font-size:16px;line-height:1.5;font-weight:600}
.fb-label{color:var(--muted);font-size:14px;line-height:1.6}

.scrim{position:absolute;inset:0;background:color-mix(in srgb,var(--bg) 70%,transparent)}
.sheet{position:absolute;left:0;right:0;bottom:0;background:var(--card);border-top:1px solid var(--line);border-radius:20px 20px 0 0;
  padding:24px 20px 28px;display:flex;flex-direction:column;gap:16px}

/* ---- finish screens */
.finish{align-items:stretch}
.finish-head{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px}
.tick{display:grid;place-items:center;width:64px;height:64px;border-radius:50%;border:2px solid var(--good);color:var(--good-fg)}
.big{display:grid;grid-template-columns:1fr 1fr;text-align:center}
.big>div{display:flex;flex-direction:column;align-items:center;gap:4px;padding:0 8px}
.big>div+div{border-left:1px solid var(--line)}
.scorering{position:relative;width:136px;height:136px}
.scorering svg{position:absolute;inset:0;transform:rotate(-90deg)}
.scorering .in{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
.scorering .pct{font-size:36px;line-height:1.1;font-weight:700;letter-spacing:-.02em}
.streakline{display:flex;flex-direction:column;align-items:center;gap:0;text-align:center}
.plus{display:inline-flex;align-items:center;min-height:28px;padding:0 10px;border-radius:999px;background:var(--surface);color:var(--accent);font-size:14px;font-weight:600;line-height:1.5}
.tomorrow{display:flex;align-items:center;gap:12px;justify-content:center;color:var(--fg)}

.status{align-items:stretch}
.status-mid{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:16px;padding:0 8px}
.status-icon{display:grid;place-items:center;width:80px;height:80px;border-radius:50%;background:var(--card);color:var(--muted)}
.safe{display:flex;gap:12px;align-items:flex-start;text-align:left;background:var(--card);border-radius:20px;padding:16px}

/* ---- motion: only answers an action or marks a result; nothing loops; off under reduced motion
   (with no animation the final state is what shows, so reduced motion loses nothing) */
@media (prefers-reduced-motion: no-preference){
  .m-bar{animation:bar-in 220ms cubic-bezier(.2,.8,.2,1) both}
  .m-pop{animation:pop 320ms cubic-bezier(.2,.8,.2,1) 120ms both}
  .m-grow{animation:grow 320ms cubic-bezier(.2,.8,.2,1) both}
  .m-ring{animation:ring 700ms cubic-bezier(.2,.8,.2,1) 150ms both}
  .m-rise{animation:rise 240ms ease-out 450ms both}
  .m-sheet{animation:bar-in 220ms cubic-bezier(.2,.8,.2,1) both}
}
@keyframes bar-in{from{transform:translateY(24px)}}
@keyframes pop{0%{transform:scale(.4);opacity:0}60%{transform:scale(1.12);opacity:1}100%{transform:scale(1)}}
@keyframes grow{from{width:var(--from)}}
@keyframes ring{from{stroke-dashoffset:var(--len)}}
@keyframes rise{from{transform:translateY(8px);opacity:0}}
""".replace("%LIGHT%", LIGHT).replace("%DARK%", DARK)

# ---------------------------------------------------------------- icons (line style, currentColor, 24 grid)
def svg(paths: str, cls: str = "icon", sw: float = 1.75, vb: str = "0 0 24 24") -> str:
    return (f'<svg class="{cls}" viewBox="{vb}" fill="none" stroke="currentColor" stroke-width="{sw}" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{paths}</svg>')

I = {
    "close": '<path d="M6 6l12 12M18 6 6 18"/>',
    "chev": '<path d="m9.5 6 6 6-6 6"/>',
    "down": '<path d="m6 9.5 6 6 6-6"/>',
    "speaker": '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.8a7.5 7.5 0 0 1 0 10.4"/>',
    "clock": '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    "stairs": '<path d="M4 19.5h5v-5h5v-5h6"/>',
    "cards": '<rect x="4" y="6.5" width="12" height="14" rx="2"/><path d="M8 3.5h10a2 2 0 0 1 2 2v12"/>',
    "calendar": '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    "book": '<path d="M12 6.5C9.5 5 6.5 5 4 6v13c2.5-1 5.5-1 8 .5 2.5-1.5 5.5-1.5 8-.5V6c-2.5-1-5.5-1-8 .5zM12 6.5v13"/>',
    "target": '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/>',
    "help": '<circle cx="12" cy="12" r="8.5"/><path d="M9.8 9.5a2.3 2.3 0 0 1 4.4 1c0 1.5-2.2 2-2.2 3.2M12 16.8v.01"/>',
    "cloudoff": '<path d="M8 18.5h8.5a4 4 0 0 0 1.4-7.75M15.4 7.3A5.5 5.5 0 0 0 6.6 9.6 4.5 4.5 0 0 0 5 18M4 4l16 16"/>',
    "devicein": '<rect x="6.5" y="3" width="11" height="18" rx="2.5"/><path d="M12 7.5v6M9.5 11l2.5 2.5 2.5-2.5M10.5 17.5h3"/>',
    "weak": '<path d="M4 18h16M7 18v-4M12 18V8M17 18v-7"/>',
    "plus": '<path d="M12 5v14M5 12h14"/>',
    # nav icons: the same paths as src/components/nav/MainNav.tsx
    "home": '<path d="M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10"/>',
    "practice": '<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5"/>',
    "progress": '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5V12h8.5"/>',
    "settings": '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
}

def ic(name: str, cls: str = "icon") -> str:
    return svg(I[name], cls)

CHEV = ic("chev", "icon-s")
DOWN = ic("down", "icon-s")

# ---------------------------------------------------------------- illustrations
PATH_PTS = [(10, 46), (36, 36), (60, 24), (86, 30), (110, 12)]

def path_art(done: int, today: int | None) -> str:
    """The year as a path of days: filled = finished, ring = today's lesson, small = still ahead. Carries real numbers
    (the first five days); later in the year the first dot is the last finished day."""
    d = "M10 46 C22 46 26 38 36 36 S52 26 60 24 S78 32 86 30 S102 14 110 12"
    parts = [f'<path d="{d}" stroke="var(--line)" stroke-width="2" stroke-dasharray="1 6"/>']
    for i, (x, y) in enumerate(PATH_PTS):
        if i < done:
            parts.append(f'<circle cx="{x}" cy="{y}" r="5" fill="var(--accent)" stroke="var(--accent)"/>')
        elif today is not None and i == today:
            parts.append(f'<circle cx="{x}" cy="{y}" r="8" fill="var(--card)" stroke="var(--accent)" stroke-width="2"/>'
                         f'<circle cx="{x}" cy="{y}" r="3" fill="var(--accent)" stroke="none"/>')
        else:
            parts.append(f'<circle cx="{x}" cy="{y}" r="4" fill="var(--card)" stroke="var(--muted)" stroke-width="1.5"/>')
    return f'<svg width="120" height="56" viewBox="0 0 120 56" fill="none" aria-hidden="true">{"".join(parts)}</svg>'

def path_art_on_accent(done: int, today: int) -> str:
    d = "M10 46 C22 46 26 38 36 36 S52 26 60 24 S78 32 86 30 S102 14 110 12"
    parts = [f'<path d="{d}" stroke="currentColor" stroke-width="2" stroke-dasharray="1 6"/>']
    for i, (x, y) in enumerate(PATH_PTS):
        if i < done:
            parts.append(f'<circle cx="{x}" cy="{y}" r="5" fill="currentColor" stroke="currentColor"/>')
        elif i == today:
            parts.append(f'<circle cx="{x}" cy="{y}" r="8" fill="var(--accent)" stroke="currentColor" stroke-width="2"/>'
                         f'<circle cx="{x}" cy="{y}" r="3" fill="currentColor"/>')
        else:
            parts.append(f'<circle cx="{x}" cy="{y}" r="4" fill="var(--accent)" stroke="currentColor" stroke-width="1.5"/>')
    return f'<svg width="120" height="56" viewBox="0 0 120 56" fill="none" aria-hidden="true">{"".join(parts)}</svg>'

def score_ring(pct: int, label: str) -> str:
    r = 58
    c = 2 * 3.14159265 * r
    off = c * (1 - pct / 100)
    return (f'<div class="scorering">'
            f'<svg width="136" height="136" viewBox="0 0 136 136" fill="none" aria-hidden="true">'
            f'<circle cx="68" cy="68" r="{r}" stroke="var(--line)" stroke-width="8"/>'
            f'<circle class="m-ring" cx="68" cy="68" r="{r}" stroke="var(--accent)" stroke-width="8" stroke-linecap="round" '
            f'stroke-dasharray="{c:.2f}" style="stroke-dashoffset:{off:.2f};--len:{c:.2f}"/></svg>'
            f'<div class="in"><span class="pct">{pct}%</span><span class="t-small muted">{label}</span></div></div>')

TICK = ('<span class="tick m-pop" aria-hidden="true">'
        + svg('<path d="M7 12.5l3.2 3.2L17 8.8"/>', "icon", 2.25).replace('class="icon"', 'width="32" height="32"') + '</span>')

# ---------------------------------------------------------------- shared pieces
NAV_ITEMS = [("home", "วันนี้"), ("practice", "ฝึกเพิ่ม"), ("progress", "พัฒนาการ"), ("settings", "ตั้งค่า")]

def nav(current: int) -> str:
    out = []
    for i, (icon, label) in enumerate(NAV_ITEMS):
        if i == current:
            out.append(f'<a class="cur" aria-current="page" aria-label="{label}">{ic(icon)}</a>')
        else:
            out.append(f'<a>{ic(icon)}<span>{label}</span></a>')
    return f'<div class="navfade"></div><nav class="nav" aria-label="เมนูหลัก">{"".join(out)}</nav>'

def app_head() -> str:
    return ('<header class="app-head"><p class="t-small muted">พฤหัสบดี 10 ธันวาคม</p>'
            '<h1 lang="en" class="t-title">English Zero to Hero</h1></header>')

def strip(year_done: int, streak: int, words: int, score: int) -> str:
    pct = year_done / 365 * 100
    return f'''<section class="strip" aria-label="ตัวเลขของคุณ">
  <div class="stack g8">
    <p class="t-small muted">เรียนแล้ว {year_done} จาก 365 วัน</p>
    <div class="track" role="progressbar" aria-label="เรียนแล้ว" aria-valuemin="0" aria-valuemax="365" aria-valuenow="{year_done}"><i style="width:{pct:.2f}%"></i></div>
  </div>
  <dl class="cells">
    <div><dt>สตรีค</dt><dd>{streak} วัน</dd></div>
    <div><dt>คำที่เรียนแล้ว</dt><dd>{words} คำ</dd></div>
    <div><dt>คะแนนบทล่าสุด</dt><dd>{score}%</dd></div>
  </dl>
  <a class="quiet-link"><span>ระดับโดยประมาณ <b lang="en">Pre-A1</b></span>{CHEV}</a>
</section>'''

def review_row(n: int) -> str:
    return (f'<div class="today-rows"><a class="row">{ic("cards", "icon ic-muted")}<span class="grow">ทวนคำศัพท์</span>'
            f'<span class="end">ถึงกำหนด {n} ใบ {CHEV}</span></a></div>')

# ---------------------------------------------------------------- screens
def home_todo() -> str:
    return f'''<main class="scr under-nav">
{app_head()}
<section class="block" aria-label="บทเรียนวันนี้">
  <div class="today-top">
    <div><p class="t-small muted">บทเรียนวันนี้</p><p class="t-day">วันที่ 2 <span class="t-body muted">/ 365</span></p></div>
    {path_art(1, 1)}
  </div>
  <div><p lang="en" class="t-sub wrap">How are you? Short vowel /e/</p><p class="muted">สบายดีไหม และเสียงสระสั้น /e/</p></div>
  <ul class="facts"><li>{ic("clock", "icon-s")}ประมาณ 30 นาที</li><li>{ic("stairs", "icon-s")}เฟส 1 ระดับ <span lang="en">Pre-A1</span></li></ul>
  <a class="btn btn-primary">เริ่มบทเรียนวันที่ 2</a>
  {review_row(10)}
</section>
{strip(1, 1, 5, 88)}
</main>{nav(0)}'''

def home_todo_b() -> str:
    return f'''<main class="scr under-nav">
{app_head()}
<section class="block accent" aria-label="บทเรียนวันนี้">
  <div class="today-top">
    <div><p class="t-small muted">บทเรียนวันนี้</p><p class="t-day">วันที่ 2 <span class="t-body">/ 365</span></p></div>
    {path_art_on_accent(1, 1)}
  </div>
  <div><p lang="en" class="t-sub wrap">How are you? Short vowel /e/</p><p>สบายดีไหม และเสียงสระสั้น /e/</p></div>
  <ul class="facts"><li>{ic("clock", "icon-s")}ประมาณ 30 นาที</li><li>{ic("stairs", "icon-s")}เฟส 1 ระดับ <span lang="en">Pre-A1</span></li></ul>
  <a class="btn btn-on-accent">เริ่มบทเรียนวันที่ 2</a>
</section>
<div class="list"><a class="row">{ic("cards", "icon ic-muted")}<span class="grow">ทวนคำศัพท์</span><span class="end">ถึงกำหนด 10 ใบ {CHEV}</span></a></div>
{strip(1, 1, 5, 88)}
</main>{nav(0)}'''

def home_done() -> str:
    return f'''<main class="scr under-nav">
{app_head()}
<section class="block" aria-label="บทเรียนวันนี้">
  <div class="today-top">
    <div class="stack g8">
      <p class="done-mark"><span class="ring m-pop" aria-hidden="true">✓</span>วันนี้เรียนแล้ว</p>
      <p class="t-title">เจอกันพรุ่งนี้</p>
    </div>
    {path_art(2, None)}
  </div>
  <p class="muted">วันที่ 2 <span lang="en">How are you? Short vowel /e/</span> จบแล้ว ได้คะแนน 86% จะเรียนบทถัดไปต่อเลยก็ได้</p>
  <a class="btn btn-secondary">เริ่มบทเรียนวันที่ 3</a>
  {review_row(10)}
</section>
{strip(2, 2, 12, 86)}
</main>{nav(0)}'''

def home_new() -> str:
    return f'''<main class="scr under-nav">
{app_head()}
<section class="block" aria-label="บทเรียนวันนี้">
  <div class="today-top">
    <div><p class="t-small muted">บทเรียนแรกของคุณ</p><p class="t-day">วันที่ 1 <span class="t-body muted">/ 365</span></p></div>
    {path_art(0, 0)}
  </div>
  <div><p lang="en" class="t-sub wrap">Hello! Short vowel /æ/</p><p class="muted">สวัสดี! และเสียงสระสั้น /æ/</p></div>
  <div class="stack g8">
    <p class="t-small muted">เรียนจบบทนี้แล้วจะ</p>
    <ul class="goals"><li>ทักทายและบอกชื่อตัวเองได้</li><li>ฟังและออกเสียง /æ/ ได้</li></ul>
  </div>
  <ul class="facts"><li>{ic("clock", "icon-s")}ประมาณ 30 นาที</li><li>{ic("stairs", "icon-s")}เฟส 1 ระดับ <span lang="en">Pre-A1</span></li></ul>
  <a class="btn btn-primary">เริ่มบทเรียนวันที่ 1</a>
</section>
<p class="start-note">{ic("calendar", "icon ic-muted")}<span>เรียนจบบทแรกวันนี้ สตรีคจะเริ่มนับเป็นวันที่ 1</span></p>
</main>{nav(0)}'''

def player_head(from_pct: float, to_pct: float) -> str:
    return f'''<header class="phead">
  <div class="top"><a class="iconbtn" aria-label="ออก กลับหน้าแรก">{ic("close")}</a>
    <h2 class="ptitle"><span>ถามสารทุกข์สุกดิบ</span><span class="count">ข้อ 4 / 13</span></h2></div>
  <div class="pbar" aria-hidden="true"><i class="m-grow" style="width:{to_pct:.2f}%;--from:{from_pct:.2f}%"></i></div>
</header>'''

CHOICES = ["What is your name?", "How are you?", "Nice to meet you."]

def exercise(states: list[str], marks: list[str]) -> str:
    rows = []
    for text, st, mk in zip(CHOICES, states, marks):
        checked = "true" if "sel" in st or "picked" in st or "wrong" in st else "false"
        mark = f'<span class="mk m-pop" aria-hidden="true">{mk}</span>' if mk else ""
        sr = {"✓": '<span hidden>ถูก</span>', "✗": '<span hidden>ผิด</span>'}.get(mk, "")
        rows.append(f'<button class="choice {st}" role="radio" aria-checked="{checked}"><span class="dot" aria-hidden="true"></span>'
                    f'<span class="txt" lang="en">{text}</span>{mark}{sr}</button>')
    return f'''<h3 class="t-sub">ฟังแล้วเลือกว่าผู้พูดถามอะไร</h3>
<div class="block audio"><div class="chips">
  <button class="chip">{ic("speaker", "icon-s")}ฟัง</button><button class="chip">ฟังช้า 0.75×</button></div></div>
<div><p lang="en" class="t-sub">What does the speaker ask?</p><p class="t-small muted">ผู้พูดถามอะไร</p></div>
<div class="choices" role="radiogroup" aria-label="What does the speaker ask?">{"".join(rows)}</div>'''

P_FROM, P_TO = 3 / 13 * 100, 4 / 13 * 100

def lesson_before() -> str:
    return f'''<main class="scr player">
{player_head(P_FROM, P_TO)}
{exercise(["", "sel", ""], ["", "", ""])}
</main>
<div class="actionbar"><button class="btn btn-primary">ตรวจคำตอบ</button></div>'''

def lesson_correct() -> str:
    return f'''<main class="scr player">
{player_head(P_TO, P_TO)}
{exercise(["rest", "right picked", "rest"], ["", "✓", ""])}
</main>
<div class="actionbar good m-bar" role="status">
  <div class="fb"><span class="fb-mark m-pop" aria-hidden="true">✓</span><div><p class="fb-title">ถูกต้อง</p></div></div>
  <button class="btn btn-primary">ถัดไป</button>
</div>'''

def lesson_wrong() -> str:
    return f'''<main class="scr player">
{player_head(P_TO, P_TO)}
{exercise(["wrong", "right", "rest"], ["✗", "✓", ""])}
</main>
<div class="actionbar bad m-bar" role="status">
  <div class="fb"><span class="fb-mark" aria-hidden="true">✗</span>
    <div><p class="fb-title">ยังไม่ถูก</p><p class="fb-label">คำตอบที่ถูกต้อง</p><p lang="en" class="fb-answer">How are you?</p></div></div>
  <button class="btn btn-primary">ถัดไป</button>
</div>'''

def lesson_exit() -> str:
    return f'''<main class="scr player" aria-hidden="true">
{player_head(P_TO, P_TO)}
{exercise(["", "sel", ""], ["", "", ""])}
</main>
<div class="actionbar"><button class="btn btn-primary">ตรวจคำตอบ</button></div>
<div class="scrim"></div>
<div class="sheet m-sheet" role="dialog" aria-modal="true" aria-labelledby="exit-t">
  <h2 id="exit-t" class="t-title">ออกจากบทเรียนนี้?</h2>
  <p class="muted">ทำไปแล้ว 3 จาก 13 ข้อ ถ้าออกตอนนี้ ครั้งหน้าจะเริ่มบทนี้ใหม่ตั้งแต่ข้อแรก</p>
  <div class="stack g12"><button class="btn btn-primary">เรียนต่อ</button><button class="btn btn-secondary">ออกจากบทเรียน</button></div>
</div>'''

SUMMARY = f'''<div class="list">
  <p class="row"><span class="grow muted">คำที่เรียนแล้ว</span><b>12 คำ</b></p>
  <p class="row"><span class="grow muted">แผน 365 วัน</span><b>ทันแผน</b></p>
  <details><summary class="row"><span class="grow" style="font-weight:600">คำใหม่วันนี้ (7)</span><span class="end">{DOWN}</span></summary></details>
</div>'''

TOMORROW = f'<p class="tomorrow">{ic("calendar", "icon ic-muted")}<span>พรุ่งนี้เรียนวันที่ 3 สตรีคจะเป็น 3 วัน</span></p>'

def complete_a() -> str:
    return f'''<main class="scr finish">
<div class="finish-head">{TICK}
  <h1 class="t-title">วันที่ 2 เรียนจบแล้ว</h1>
  <p lang="en" class="muted wrap">How are you? Short vowel /e/</p></div>
<div class="big">
  <div><p class="t-num">86%</p><p class="t-small muted">คะแนนบทเรียน</p></div>
  <div><p class="numline"><span class="t-num">2</span><span class="unit">วัน</span></p><p class="t-small muted">สตรีค นานที่สุด 2 วัน</p><span class="plus m-rise">+1 วันนี้</span></div>
</div>
{TOMORROW}
{SUMMARY}
<div class="actions"><a class="btn btn-primary">ไปบทถัดไป</a><a class="btn btn-secondary">กลับหน้าแรก</a></div>
</main>'''

def complete_b() -> str:
    return f'''<main class="scr finish" style="gap:20px">
<div class="finish-head">{score_ring(86, "คะแนนบทเรียน")}
  <h1 class="t-title">วันที่ 2 เรียนจบแล้ว</h1>
  <p lang="en" class="muted wrap">How are you? Short vowel /e/</p></div>
<div class="streakline">
  <p class="numline"><span class="t-title">สตรีค 2 วัน</span><span class="plus m-rise">+1 วันนี้</span></p>
  <p class="t-small muted">นานที่สุด 2 วัน</p></div>
{TOMORROW}
{SUMMARY}
<div class="actions"><a class="btn btn-primary">ไปบทถัดไป</a><a class="btn btn-secondary">กลับหน้าแรก</a></div>
</main>'''

def practice() -> str:
    skills = [("ออกเสียง", "6 ข้อ"), ("ฟัง", "5 ข้อ"), ("พูด", "5 ข้อ"), ("อ่าน", None), ("เขียน", "5 ข้อ")]
    srows = "".join(
        f'<a class="row"><span class="grow">ฝึก{s}</span><span class="end">{n} {CHEV}</span></a>' if n else
        f'<p class="row off"><span class="grow">ฝึก{s}</span><span class="end">ข้อยังไม่พอ</span></p>'
        for s, n in skills)
    days = [(2, "How are you? Short vowel /e/", "สบายดีไหม และเสียงสระสั้น /e/", 86),
            (1, "Hello! Short vowel /æ/", "สวัสดี! และเสียงสระสั้น /æ/", 88)]
    drows = "".join(
        f'<details><summary class="row"><span class="grow"><span class="t-small muted">วันที่ {d}</span>'
        f'<span lang="en" style="display:block;font-weight:600" class="wrap">{en}</span><span class="t-small muted" style="display:block">{th}</span></span>'
        f'<span class="end">{sc}% {DOWN}</span></summary></details>' for d, en, th, sc in days)
    return f'''<main class="scr under-nav">
<header class="app-head"><h1 class="t-title">ฝึกเพิ่ม</h1></header>
<section class="block" aria-labelledby="rec-t">
  <div class="today-top"><div><p class="t-small muted">แนะนำตอนนี้</p><h2 id="rec-t" class="t-title">ทวนคำศัพท์</h2></div>{svg(I["cards"], "icon ic-muted").replace('class="icon ic-muted"', 'class="ic-muted" width="40" height="40"')}</div>
  <p class="muted">ถึงกำหนด 10 ใบ ทวนครบนับสตรีค</p>
  <a class="btn btn-primary">เริ่มทวน</a>
</section>
<section class="stack g12" aria-labelledby="set-t">
  <div class="sec-head"><h2 id="set-t" class="t-sub">เลือกฝึกเอง</h2><p class="t-small muted">ชุดละไม่เกิน 10 ข้อ คละจากบทที่เรียนจบแล้ว</p></div>
  <div class="list">{srows}</div>
</section>
<section class="stack g12" aria-labelledby="more-t">
  <h2 id="more-t" class="t-sub">ฝึกแบบอื่น</h2>
  <div class="list">
    <a class="row">{ic("weak", "icon ic-muted")}<span class="grow">บทพัฒนาจุดอ่อน<span class="t-small muted" style="display:block">ยังไม่พบจุดอ่อน</span></span>{CHEV}</a>
    <a class="row">{ic("plus", "icon ic-muted")}<span class="grow">ชุดคำเสริม<span class="t-small muted" style="display:block">ชุด <span lang="en">A1</span> เปิดเมื่อเรียนจบวันที่ 60</span></span>{CHEV}</a>
    <a class="row">{ic("book", "icon ic-muted")}<span class="grow">คลังคำ<span class="t-small muted" style="display:block">ดูคำศัพท์ทั้งหมด</span></span>{CHEV}</a>
  </div>
</section>
<section class="stack g12" aria-labelledby="replay-t">
  <h2 id="replay-t" class="t-sub">เล่นบทที่เรียนแล้วซ้ำ</h2>
  <div class="list">{drows}</div>
</section>
<details class="list"><summary class="row">{ic("help", "icon ic-muted")}<span class="grow">อะไรนับสตรีค</span><span class="end">{DOWN}</span></summary></details>
</main>{nav(1)}'''

def practice_done() -> str:
    return f'''<main class="scr finish" style="gap:20px">
<div class="finish-head">{score_ring(80, "คะแนนรอบนี้")}
  <h1 class="t-title">จบชุดฝึกแล้ว</h1>
  <p class="muted">ฝึกฟัง ชุดที่ 1</p></div>
<div class="streakline">
  <p class="numline"><span class="t-title">สตรีค 3 วัน</span><span class="plus m-rise">+1 วันนี้</span></p>
  <p class="t-small muted">นานที่สุด 3 วัน</p></div>
<div class="actions"><a class="btn btn-primary">ฝึกอีกชุด</a><a class="btn btn-secondary">กลับไปหน้าฝึกเพิ่ม</a></div>
</main>'''

def offline() -> str:
    return f'''<main class="scr status">
<div class="status-mid">
  <span class="status-icon">{svg(I["cloudoff"], "x", 1.5).replace('class="x"', 'width="40" height="40"')}</span>
  <h1 class="t-title">ไม่มีการเชื่อมต่อ</h1>
  <p class="muted">หน้านี้ยังไม่เคยเปิดในเครื่องนี้ จึงเปิดตอนออฟไลน์ไม่ได้</p>
  <p class="safe">{ic("devicein")}<span>คำตอบที่ทำไปแล้วเก็บไว้ในเครื่องนี้ จะส่งให้เองเมื่อกลับมาออนไลน์</span></p>
</div>
<div class="actions"><a class="btn btn-primary">ลองใหม่</a><a class="btn btn-secondary">กลับหน้าแรก</a></div>
</main>'''

# (file, caption, long?, builder)
SCREENS = [
    ("home-todo", "หน้าแรก: ยังไม่ได้เรียนวันนี้ (ตัวเลือก 1 แบบ A: กล่องสีการ์ด) [แนะนำ]", False, home_todo),
    ("home-todo-b", "หน้าแรก: ยังไม่ได้เรียนวันนี้ (ตัวเลือก 1 แบบ B: กล่องสีเน้น)", False, home_todo_b),
    ("home-done", "หน้าแรก: วันนี้เรียนแล้ว", False, home_done),
    ("home-new", "หน้าแรก: ผู้เรียนใหม่ วันที่ 1 สตรีค 0", False, home_new),
    ("lesson-before", "บทเรียน: ก่อนตรวจคำตอบ (ปุ่มอยู่ในแถบล่าง)", False, lesson_before),
    ("lesson-correct", "บทเรียน: ตอบถูก", False, lesson_correct),
    ("lesson-wrong", "บทเรียน: ตอบผิด", False, lesson_wrong),
    ("lesson-exit", "บทเรียน: กด × แล้วถามก่อนออก", False, lesson_exit),
    ("complete-a", "จบบทเรียน (ตัวเลือก 2 แบบ A: ตัวเลขใหญ่)", True, complete_a),
    ("complete-b", "จบบทเรียน (ตัวเลือก 2 แบบ B: วงคะแนน) [แนะนำ]", True, complete_b),
    ("practice", "ฝึกเพิ่ม (ความยาวเต็มหน้า)", True, practice),
    ("practice-done", "จบชุดฝึก", False, practice_done),
    ("offline", "ออฟไลน์", False, offline),
]

GROUPS = [
    ("หน้าแรก", ["home-todo", "home-todo-b", "home-done", "home-new"]),
    ("เล่นบทเรียน", ["lesson-before", "lesson-correct", "lesson-wrong", "lesson-exit"]),
    ("จบบทเรียน", ["complete-a", "complete-b"]),
    ("ฝึกเพิ่ม", ["practice", "practice-done"]),
    ("ออฟไลน์", ["offline"]),
]

def frame(key: str, theme: str) -> str:
    _, caption, long, build = next(s for s in SCREENS if s[0] == key)
    th = "สว่าง" if theme == "light" else "มืด"
    return (f'<figure class="shot"><figcaption>{caption} · {th} '
            f'<a href="{key}.html">เปิดหน้านี้</a></figcaption>'
            f'<div class="phone{" long" if long else ""}" data-theme="{theme}">{build()}</div></figure>')

def page(title: str, intro: str, body: str) -> str:
    return (f'<!DOCTYPE html>\n<html lang="th">\n<head>\n<meta charset="utf-8">\n'
            f'<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>{title}</title>\n'
            f'<style>{CSS}</style>\n</head>\n<body>\n<header class="page-head"><h1>{title}</h1><p>{intro}</p></header>\n'
            f'{body}\n</body>\n</html>\n')

def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    intro = "ข้อเสนอ ui-v3 ภาพนิ่ง กว้าง 360px โหมดสว่างและมืด สีจาก token เดิมทั้งหมด ดูคำอธิบายที่ design/ui-v3/README.md"
    for key, caption, _, _ in SCREENS:
        body = f'<div class="gallery">{frame(key, "light")}{frame(key, "dark")}</div>'
        (OUT / f"{key}.html").write_text(page(f"ui-v3 · {caption}", intro + ' <a href="index.html">ดูทุกหน้าจอ</a>', body), encoding="utf-8")
    groups = []
    for name, keys in GROUPS:
        frames = "".join(frame(k, t) for k in keys for t in ("light", "dark"))
        groups.append(f'<section class="group"><h2>{name}</h2><div class="gallery">{frames}</div></section>')
    (OUT / "index.html").write_text(page("ui-v3 ทุกหน้าจอ", intro, "\n".join(groups)), encoding="utf-8")
    print(f"wrote {len(SCREENS) + 1} files to {OUT}")

if __name__ == "__main__":
    main()
