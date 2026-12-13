"use client";
// /rewards (docs/PROGRESS.md section 8): points and level, the current word picture as a 3x3 jigsaw, the guess, the solved
// pictures. The page gets only what buildRewardsPage lets through: the open pieces' drawing (cut on the server) and the
// answers of SOLVED pictures. Opening a piece goes through the offline queue; a guess needs the network and is never queued.
// Dependencies come in as props (RewardsApp wires the real ones), so every state can be tested.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { PRIMARY_BUTTON } from "@/components/home/parts";
import { UnsavedNote } from "@/components/player/UnsavedNote";
import { PIECE_PATHS } from "@/lib/jigsaw/mask";
import { VIEWBOX } from "@/lib/jigsaw/svg-path";
import type { HttpSink } from "@/lib/offline/http-sink";
import { GUESS_MAX_CHARS, PIECE_COST, PIECES_PER_PICTURE, POINTS_PER_CHECK_IN, POINTS_PER_LESSON } from "@/lib/rewards/config";
import type { GuessRequest, PieceRequest } from "@/lib/rewards/contract";
import type { BoardView, RewardsPageData } from "@/lib/rewards/view";
import { Shapes, WholePicture } from "./drawing";
import type { GuessOutcome } from "./guess-request";

export type PieceSink = Pick<HttpSink, "buyPiece" | "getState" | "subscribe">;
type Props = { data: RewardsPageData; sink: PieceSink; sendGuess(r: GuessRequest): Promise<GuessOutcome>; newId(): string; online: boolean };

/** A purchase this page started: sending, waiting in the queue, or sent and waiting for the page to be read again. */
type Buy = { req: PieceRequest; status: "sending" | "queued" | "opening" };
type Problem = { text: string; retry?: () => void };
type Solved = { n: number; word: string; meaningTh: string; next: number | null };

const SECTION = "flex flex-col gap-4 rounded-[20px] bg-card p-5";
const MUTED = "text-sm leading-[1.6] text-muted";
const WRONG = "ยังไม่ใช่ ลองคำอื่นได้ ทายผิดไม่เสียแต้ม";
const label = (piece: number) => piece + 1; // pieces are 0..8 in data, 1..9 on screen

function CloseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

function Numbers({ data, held }: { data: RewardsPageData; held: number }) {
  const { level, levelStart, nextLevelAt, intoLevel, toNext } = data.progress;
  return (
    <section aria-label="แต้มและเลเวล" className={SECTION}>
      <div>
        <p className={MUTED}>แต้มคงเหลือ</p>
        <p data-testid="balance" className="text-[30px] leading-[1.4] font-bold">{data.balance - held} แต้ม</p>
        {held > 0 && <p className={MUTED}>หักชิ้นที่กำลังเปิดหรือรอส่งแล้ว</p>}
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-base leading-normal font-semibold whitespace-nowrap">เลเวล {level}</p>
          <p className={`${MUTED} text-right`}>อีก {toNext} แต้มถึงเลเวล {level + 1}</p>
        </div>
        <div
          role="progressbar"
          aria-label={`ไปเลเวล ${level + 1}`}
          aria-valuemin={0}
          aria-valuemax={nextLevelAt - levelStart}
          aria-valuenow={intoLevel}
          className="h-2 w-full overflow-hidden rounded-full bg-surface"
        >
          {intoLevel > 0 && <div className="h-full min-w-1.5 rounded-full bg-accent" style={{ width: `${(intoLevel / (nextLevelAt - levelStart)) * 100}%` }} />}
        </div>
        <p className={MUTED}>แต้มสะสมทั้งหมด {data.lifetime} แต้ม</p>
      </div>
    </section>
  );
}

/** The 3x3 board: the open pieces' drawing clipped to their outlines; each closed piece a plain tile and a button. */
function Board({ board, buys, canBuy, shortId, onBuy, boardRef }: {
  board: BoardView;
  buys: Record<number, Buy>;
  canBuy: boolean;
  shortId?: string;
  onBuy(piece: number): void;
  boardRef: RefObject<HTMLDivElement | null>;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const open = new Map(board.pieces.map((p) => [p.piece, p.shapes]));
  // a piece that opens while the page is shown gets the one small reveal; pieces already open when it was read do not
  const [seen, setSeen] = useState(() => ({ n: board.n, open: new Set(open.keys()) }));
  if (seen.n !== board.n) setSeen({ n: board.n, open: new Set(open.keys()) }); // a new picture: nothing in it is "new"
  const fresh = (piece: number) => seen.n === board.n && !seen.open.has(piece);
  const all = Array.from({ length: PIECES_PER_PICTURE }, (_, i) => i);
  return (
    <div ref={boardRef} tabIndex={-1} role="group" aria-label={`จิ๊กซอว์ 3×3 เปิดแล้ว ${open.size} จาก ${PIECES_PER_PICTURE} ชิ้น`} className="relative mx-auto aspect-square w-full max-w-80 outline-none">
      <svg aria-hidden="true" viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`} className="absolute inset-0 size-full overflow-visible">
        <defs>
          {all.filter((i) => open.has(i)).map((i) => (
            <clipPath key={i} id={`${uid}-p${i}`}>
              <path d={PIECE_PATHS[i]} />
            </clipPath>
          ))}
        </defs>
        {all.map((i) =>
          open.has(i) ? (
            <g key={i} clipPath={`url(#${uid}-p${i})`} className={fresh(i) ? "jigsaw-reveal" : undefined}>
              <Shapes shapes={open.get(i)!} />
            </g>
          ) : (
            <path key={i} d={PIECE_PATHS[i]} fill="var(--surface)" stroke="var(--line)" strokeWidth={1.5} strokeLinejoin="round" />
          ),
        )}
      </svg>
      <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
        {all.map((i) => {
          if (open.has(i)) return <div key={i} />;
          const buy = buys[i];
          const name = buy?.status === "queued" ? `ชิ้นที่ ${label(i)} รอส่ง` : buy ? `ชิ้นที่ ${label(i)} กำลังเปิด` : `เปิดชิ้นที่ ${label(i)} ราคา ${PIECE_COST} แต้ม`;
          return (
            <button
              key={i}
              type="button"
              aria-label={name}
              aria-describedby={!buy && !canBuy ? shortId : undefined}
              disabled={Boolean(buy) || !canBuy}
              onClick={() => onBuy(i)}
              className="flex min-h-11 w-full items-center justify-center rounded-xl text-sm leading-[1.6] text-muted disabled:cursor-default"
            >
              <span className="whitespace-nowrap">{buy?.status === "queued" ? "รอส่ง" : buy ? "กำลังเปิด…" : `${PIECE_COST} แต้ม`}</span>
            </button>
          );
        })}
      </div>
      {/* on top of the buttons: an OPEN piece's outline (its knobs reach into the neighbouring cells) takes the tap, so a tap
          on a drawn knob never lands on the neighbour's button and buys it */}
      <svg data-testid="open-pieces-hit" aria-hidden="true" viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`} className="pointer-events-none absolute inset-0 size-full">
        {all.filter((i) => open.has(i)).map((i) => (
          <path key={i} data-piece={i} d={PIECE_PATHS[i]} fill="none" pointerEvents="fill" />
        ))}
      </svg>
    </div>
  );
}

export function RewardsScreen({ data, sink, sendGuess, newId, online }: Props) {
  const router = useRouter();
  const [buys, setBuys] = useState<Record<number, Buy>>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  const [live, setLive] = useState("");
  const [wrong, setWrong] = useState(false);
  const [text, setText] = useState("");
  const [guessing, setGuessing] = useState(false);
  const [solved, setSolved] = useState<Solved | null>(null);
  const pendingGuess = useRef<GuessRequest | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const pictureHeading = useRef<HTMLHeadingElement>(null);
  const shortId = useId();
  const inputId = useId();
  const hintId = useId();
  const wrongId = useId();

  const board = data.picture.status === "open" && data.board?.n === data.picture.n ? data.board : null;
  const openPieces = new Set(board?.pieces.map((p) => p.piece) ?? []);
  // purchases of THIS picture still in play (a piece that is open now is done)
  const active = Object.fromEntries(Object.entries(buys).filter(([piece, b]) => board && b.req.picture === board.n && !openPieces.has(Number(piece)))) as Record<number, Buy>;
  // every purchase not yet in the page's numbers holds its points: sending, waiting in the queue, or sent and not read back yet
  const held = Object.values(active).length * PIECE_COST;
  const balance = data.balance - held;
  const canBuy = balance >= PIECE_COST;

  // the queue sent what waited: read the page again (the pieces now open on the server come with it)
  useEffect(() => {
    let last = sink.getState().pendingPieces ?? 0;
    return sink.subscribe(() => {
      const now = sink.getState().pendingPieces ?? 0;
      if (last > 0 && now === 0) {
        setBuys((all) => Object.fromEntries(Object.entries(all).filter(([, b]) => b.status !== "queued")));
        router.refresh();
      }
      last = now;
    });
  }, [sink, router]);

  // focus: on the result after a right guess; on the picture's heading after "ภาพถัดไป"
  const focusPictureNext = useRef(false);
  useEffect(() => {
    if (solved) resultHeading.current?.focus();
    else if (focusPictureNext.current) {
      focusPictureNext.current = false;
      pictureHeading.current?.focus();
    }
  }, [solved]);

  const buy = async (req: PieceRequest) => {
    const piece = req.piece;
    setProblem(null);
    setBuys((all) => ({ ...all, [piece]: { req, status: "sending" } }));
    const drop = () => setBuys((all) => Object.fromEntries(Object.entries(all).filter(([p]) => Number(p) !== piece)));
    try {
      const result = await sink.buyPiece(req);
      if (result.status === "done") {
        setBuys((all) => ({ ...all, [piece]: { req, status: "opening" } }));
        setLive(`เปิดชิ้นที่ ${label(piece)} แล้ว`);
        router.refresh();
      } else if (result.status === "queued") {
        setBuys((all) => ({ ...all, [piece]: { req, status: "queued" } }));
        setLive(`เก็บไว้ในเครื่องแล้ว จะเปิดชิ้นที่ ${label(piece)} เมื่อกลับมาออนไลน์`);
      } else {
        drop();
        const why = result.error === "insufficient_points" ? "แต้มไม่พอเปิดชิ้นนี้" : result.error === "not_current_picture" || result.error === "no_picture" ? "ภาพนี้เปลี่ยนไปแล้ว กำลังโหลดใหม่" : "เปิดชิ้นนี้ไม่ได้";
        setProblem({ text: why });
        router.refresh();
      }
    } catch {
      drop();
      setProblem({ text: `เปิดชิ้นไม่สำเร็จ ลองอีกครั้งได้`, retry: () => void buy(req) });
    }
    boardRef.current?.focus();
  };
  const onBuy = (piece: number) => {
    if (!board) return;
    void buy({ id: newId(), picture: board.n, piece });
  };

  const onGuess = async (e: FormEvent) => {
    e.preventDefault();
    const guess = text.trim();
    if (!board || !online || guessing || guess === "") return;
    // the same text again after a network failure keeps its id (the server answers a stored right guess again)
    const req = pendingGuess.current && pendingGuess.current.guess === guess && pendingGuess.current.picture === board.n ? pendingGuess.current : { id: newId(), picture: board.n, guess };
    pendingGuess.current = req;
    setProblem(null);
    setLive("");
    setWrong(false);
    setGuessing(true);
    const outcome = await sendGuess(req);
    setGuessing(false);
    if (outcome.status === "network") {
      setProblem({ text: "ส่งคำตอบไม่ได้ ตรวจการเชื่อมต่อแล้วกดทายอีกครั้ง" });
      return;
    }
    pendingGuess.current = null;
    if (outcome.status === "refused") {
      setProblem({ text: outcome.error === "invalid_body" ? "ส่งคำนี้ไม่ได้ ลองพิมพ์ใหม่" : "ภาพนี้เปลี่ยนไปแล้ว กำลังโหลดใหม่" });
      if (outcome.error !== "invalid_body") router.refresh();
      return;
    }
    const body = outcome.body;
    if (!body.correct) {
      setLive(WRONG);
      setWrong(true);
      return;
    }
    setSolved({ n: body.picture, word: body.word, meaningTh: body.meaningTh, next: body.nextPicture });
    setText("");
    setLive(`ถูกต้อง คำนี้คือ ${body.word} แปลว่า ${body.meaningTh}`);
    router.refresh();
  };

  const goOn = () => {
    focusPictureNext.current = true;
    setSolved(null);
    setLive("");
  };

  const solvedView = solved ? data.solved.find((s) => s.n === solved.n) : undefined;

  let picture: ReactNode;
  if (solved) {
    picture = (
      <section aria-label={`ภาพที่ ${solved.n}`} className={SECTION}>
        <h2 ref={resultHeading} tabIndex={-1} className="text-[22px] leading-[1.4] font-bold outline-none">ถูกต้อง</h2>
        {/* the whole drawing comes with the page read again after the right guess (it is in the solved list then) */}
        {solvedView && <WholePicture shapes={solvedView.shapes} reveal className="mx-auto aspect-square w-full max-w-80" />}
        <div className="text-center">
          <p lang="en" className="text-[30px] leading-[1.4] font-bold break-words">{solved.word}</p>
          <p className="text-lg leading-normal">{solved.meaningTh}</p>
        </div>
        <button type="button" onClick={goOn} className={PRIMARY_BUTTON}>{solved.next !== null ? "ภาพถัดไป" : "ไปต่อ"}</button>
      </section>
    );
  } else if (board) {
    picture = (
      <section aria-labelledby={`${inputId}-h`} className={SECTION}>
        <h2 id={`${inputId}-h`} ref={pictureHeading} tabIndex={-1} className="text-lg leading-normal font-semibold outline-none">ภาพที่ {board.n}</h2>
        <Board board={board} buys={active} canBuy={canBuy} shortId={shortId} onBuy={onBuy} boardRef={boardRef} />
        {canBuy ? (
          <p className={MUTED}>ชิ้นละ {PIECE_COST} แต้ม เลือกชิ้นที่อยากเปิดเองได้</p>
        ) : (
          <p id={shortId} className={MUTED}>
            แต้มไม่พอเปิดชิ้น มี {balance} แต้ม ต้องใช้ {PIECE_COST} แต้ม เรียนจบบทได้ +{POINTS_PER_LESSON} เช็คอินวันละ +{POINTS_PER_CHECK_IN}
          </p>
        )}
        <form onSubmit={onGuess} noValidate className="flex flex-col gap-2">
          <label htmlFor={inputId} className="text-base leading-normal font-semibold">ภาพนี้คือคำว่าอะไร</label>
          <p id={hintId} className={MUTED}>พิมพ์คำภาษาอังกฤษ ทายได้ทุกเมื่อ ทายผิดไม่เสียแต้ม</p>
          <div className="flex gap-2">
            <input
              id={inputId}
              lang="en"
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              inputMode="text"
              enterKeyHint="send"
              maxLength={GUESS_MAX_CHARS}
              aria-describedby={wrong ? `${hintId} ${wrongId}` : hintId}
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-base leading-normal text-fg"
            />
            <button
              type="submit"
              disabled={!online || guessing}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl bg-accent px-5 text-base leading-normal font-semibold text-on-accent disabled:bg-surface disabled:text-muted"
            >
              {guessing ? "กำลังตรวจ…" : "ทาย"}
            </button>
          </div>
          {/* visible right under the field: with the phone's keyboard open, anything below the card is off-screen */}
          {wrong && <p id={wrongId} data-testid="guess-wrong" className="text-base leading-[1.6] text-fg">{WRONG}</p>}
          {!online && <p className={MUTED}>ทายคำต้องต่ออินเทอร์เน็ต ตอนนี้ออฟไลน์อยู่</p>}
        </form>
      </section>
    );
  } else {
    const why = data.picture.status === "finish_day" ? `ภาพถัดไปจะมาเมื่อเรียนวันที่ ${data.picture.day} จบ` : "ทายครบทุกภาพที่มีตอนนี้แล้ว ภาพใหม่จะเพิ่มเข้ามาภายหลัง";
    picture = (
      <section aria-labelledby={`${inputId}-h`} className={SECTION}>
        <h2 id={`${inputId}-h`} ref={pictureHeading} tabIndex={-1} className="text-lg leading-normal font-semibold outline-none">
          {data.picture.status === "all_solved" ? "ทายครบแล้ว" : "ภาพถัดไป"}
        </h2>
        <p className="text-base leading-[1.6]">{why}</p>
      </section>
    );
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-14 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-[22px] leading-[1.4] font-bold">จิ๊กซอว์คำศัพท์</h1>
        <Link href="/" aria-label="กลับหน้าแรก" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line text-muted">
          <CloseIcon />
        </Link>
      </header>
      <Numbers data={data} held={held} />
      {picture}
      {problem && (
        <div role="alert" className="flex flex-col gap-3 rounded-[20px] border border-bad/40 bg-bad-soft p-4 text-base leading-[1.6] text-bad-fg">
          <p>{problem.text}</p>
          {problem.retry && (
            <button type="button" onClick={problem.retry} className="flex min-h-11 w-full items-center justify-center rounded-xl border border-line bg-surface px-4 text-base leading-normal text-fg">
              ลองอีกครั้ง
            </button>
          )}
        </div>
      )}
      <p data-testid="rewards-live" role="status" aria-live="polite" className="sr-only">{live}</p>
      {data.solved.length > 0 && (
        <section aria-label="ภาพที่ทายถูกแล้ว" className={SECTION}>
          <h2 className="text-lg leading-normal font-semibold">ภาพที่ทายถูกแล้ว</h2>
          <ul className="grid grid-cols-3 gap-3">
            {data.solved.map((s) => (
              <li key={s.n} className="flex flex-col items-center gap-1 text-center">
                <WholePicture shapes={s.shapes} className="aspect-square w-full rounded-xl bg-surface" />
                <span lang="en" className="text-base leading-normal font-semibold break-words">{s.word}</span>
                <span className={MUTED}>{s.meaningTh}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <UnsavedNote />
    </main>
  );
}
