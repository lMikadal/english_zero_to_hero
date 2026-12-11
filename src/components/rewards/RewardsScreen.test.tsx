import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { smallTargets } from "@/components/exercises/touch-target-check";
import { PIECE_PATHS } from "@/lib/jigsaw/mask";
import type { SinkState } from "@/lib/offline/http-sink";
import type { CompleteResult } from "@/lib/offline/sink";
import type { GuessRequest, PieceRequest, PieceResponse } from "@/lib/rewards/contract";
import { levelProgress } from "@/lib/rewards/level";
import type { RewardsPageData } from "@/lib/rewards/view";
import type { GuessOutcome } from "./guess-request";
import { RewardsScreen } from "./RewardsScreen";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/player/UnsavedNote", () => ({ UnsavedNote: () => null }));

const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

const shape = { d: "M 120 120 L 180 180", stroke: "fg", fill: "none", width: 4 } as const;
function data(over: Partial<RewardsPageData> = {}): RewardsPageData {
  const lifetime = over.lifetime ?? 15;
  return {
    balance: 11, lifetime, level: levelProgress(lifetime).level, progress: levelProgress(lifetime), checkedInToday: false,
    picture: { status: "open", n: 1 }, board: { n: 1, pieces: [{ piece: 4, shapes: [shape] }] }, solved: [],
    ...over,
  };
}

type Sink = {
  buyPiece: ReturnType<typeof vi.fn<(r: PieceRequest) => Promise<CompleteResult<PieceResponse>>>>;
  getState(): SinkState;
  subscribe(cb: () => void): () => void;
  setPending(n: number): void;
};
function fakeSink(): Sink {
  let pending = 0;
  const listeners = new Set<() => void>();
  return {
    buyPiece: vi.fn<(r: PieceRequest) => Promise<CompleteResult<PieceResponse>>>(),
    getState: () => ({ pending, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, pendingCheckIns: 0, pendingPieces: pending, status: "idle" }),
    subscribe: (cb) => (listeners.add(cb), () => void listeners.delete(cb)),
    setPending(n) {
      pending = n;
      listeners.forEach((l) => l());
    },
  };
}

let sink: Sink;
let sendGuess: ReturnType<typeof vi.fn<(r: GuessRequest) => Promise<GuessOutcome>>>;
let ids: string[];
const newId = () => ids.shift()!;
const show = (d: RewardsPageData = data(), online = true) =>
  render(<RewardsScreen data={d} sink={sink} sendGuess={sendGuess} newId={newId} online={online} />);
const pieceButton = (n: number) => screen.getByRole("button", { name: `เปิดชิ้นที่ ${n} ราคา 4 แต้ม` });
const guessBox = () => screen.getByRole("textbox", { name: "ภาพนี้คือคำว่าอะไร" });
const guessButton = () => screen.getByRole("button", { name: "ทาย" });
const live = () => screen.getByTestId("rewards-live");
const pieceDone = (piece: number): CompleteResult<PieceResponse> => ({ status: "done", response: { status: "created", picture: 1, piece, piecesOpen: [4, piece], rewards: { balance: 7, lifetime: 15, level: 2 } } });

beforeEach(() => {
  refresh.mockReset();
  sink = fakeSink();
  sendGuess = vi.fn<(r: GuessRequest) => Promise<GuessOutcome>>();
  ids = [ID1, ID2];
});

describe("RewardsScreen: numbers", () => {
  it("shows the balance, the level with a bar to the next one, and the lifetime total", () => {
    show();
    const box = screen.getByRole("region", { name: "แต้มและเลเวล" });
    expect(box).toHaveTextContent("แต้มคงเหลือ");
    expect(box).toHaveTextContent("11 แต้ม");
    expect(box).toHaveTextContent("เลเวล 2");
    expect(box).toHaveTextContent("อีก 13 แต้มถึงเลเวล 3");
    expect(box).toHaveTextContent("แต้มสะสมทั้งหมด 15 แต้ม");
    const bar = within(box).getByRole("progressbar", { name: "ไปเลเวล 3" });
    expect(bar).toHaveAttribute("aria-valuenow", "5");
    expect(bar).toHaveAttribute("aria-valuemax", "18");
  });
});

describe("RewardsScreen: the board", () => {
  it("a closed piece is a button named by its position and price; an open piece is not focusable", () => {
    show();
    const board = screen.getByRole("group", { name: "จิ๊กซอว์ 3×3 เปิดแล้ว 1 จาก 9 ชิ้น" });
    const buttons = within(board).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([1, 2, 3, 4, 6, 7, 8, 9].map((n) => `เปิดชิ้นที่ ${n} ราคา 4 แต้ม`));
    expect(within(board).queryByRole("button", { name: /ชิ้นที่ 5/ })).toBeNull();
    expect(pieceButton(1)).toHaveTextContent("4 แต้ม");
  });

  it("the drawing has no description: the svg is hidden from screen readers and has no title", () => {
    const { container } = show();
    for (const svg of container.querySelectorAll("svg")) {
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg.querySelector("title, desc")).toBeNull();
    }
    expect(container.querySelector("img")).toBeNull();
  });

  it("draws only the shapes it was given, clipped to the open pieces' outlines", () => {
    const { container } = show();
    expect(container.querySelectorAll("clipPath")).toHaveLength(1);
    expect(container.querySelector(`path[d="${shape.d}"]`)).toHaveAttribute("stroke", "var(--fg)");
  });

  it("not enough points: every piece is disabled, with the reason in Thai", () => {
    show(data({ balance: 3 }));
    expect(pieceButton(1)).toBeDisabled();
    expect(screen.getByText(/แต้มไม่พอเปิดชิ้น มี 3 แต้ม ต้องใช้ 4 แต้ม/)).toBeInTheDocument();
    expect(pieceButton(1)).toHaveAttribute("aria-describedby");
  });

  it("opening a piece sends picture, piece and a new id through the queue; when done it re-reads the page and says so", async () => {
    sink.buyPiece.mockResolvedValue(pieceDone(2));
    show();
    await act(async () => fireEvent.click(pieceButton(3)));
    expect(sink.buyPiece).toHaveBeenCalledWith({ id: ID1, picture: 1, piece: 2 });
    expect(refresh).toHaveBeenCalled();
    expect(live()).toHaveTextContent("เปิดชิ้นที่ 3 แล้ว");
  });

  it("while it is being opened the tile says so and cannot be tapped again", async () => {
    sink.buyPiece.mockReturnValue(new Promise(() => {}));
    show();
    await act(async () => fireEvent.click(pieceButton(3)));
    expect(screen.getByRole("button", { name: "ชิ้นที่ 3 กำลังเปิด" })).toBeDisabled();
  });

  it("offline: the purchase is kept on the device and the tile and a line say it waits", async () => {
    sink.buyPiece.mockResolvedValue({ status: "queued" });
    show(data(), false);
    await act(async () => fireEvent.click(pieceButton(3)));
    expect(screen.getByRole("button", { name: "ชิ้นที่ 3 รอส่ง" })).toBeDisabled();
    expect(live()).toHaveTextContent("เก็บไว้ในเครื่องแล้ว จะเปิดชิ้นที่ 3 เมื่อกลับมาออนไลน์");
    // the points it will use are not offered twice
    expect(screen.getByRole("region", { name: "แต้มและเลเวล" })).toHaveTextContent("7 แต้ม");
  });

  it("when the queue has sent it, the page is read again", async () => {
    sink.buyPiece.mockResolvedValue({ status: "queued" });
    show(data(), false);
    act(() => sink.setPending(1));
    await act(async () => fireEvent.click(pieceButton(3)));
    refresh.mockReset();
    act(() => sink.setPending(0));
    expect(refresh).toHaveBeenCalled();
  });

  it("a failure keeps the request: trying again resends the same id", async () => {
    sink.buyPiece.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(pieceDone(2));
    show();
    await act(async () => fireEvent.click(pieceButton(3)));
    expect(screen.getByRole("alert")).toHaveTextContent("เปิดชิ้นไม่สำเร็จ");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "ลองอีกครั้ง" })));
    expect(sink.buyPiece.mock.calls.map(([r]) => r)).toEqual([{ id: ID1, picture: 1, piece: 2 }, { id: ID1, picture: 1, piece: 2 }]);
  });

  it("a refusal says why and re-reads the page", async () => {
    sink.buyPiece.mockResolvedValue({ status: "rejected", code: 409, error: "insufficient_points" });
    show();
    await act(async () => fireEvent.click(pieceButton(3)));
    expect(screen.getByRole("alert")).toHaveTextContent("แต้มไม่พอเปิดชิ้นนี้");
    expect(refresh).toHaveBeenCalled();
  });

  it("a piece that opens (new props) is drawn and its button is gone", () => {
    const { rerender } = show();
    rerender(<RewardsScreen data={data({ board: { n: 1, pieces: [{ piece: 2, shapes: [shape] }, { piece: 4, shapes: [shape] }] } })} sink={sink} sendGuess={sendGuess} newId={newId} online />);
    expect(screen.queryByRole("button", { name: /ชิ้นที่ 3/ })).toBeNull();
  });
});

describe("RewardsScreen: guessing", () => {
  it("an English field with no capitals, autocorrect or spellcheck, and a send key", () => {
    show();
    const box = guessBox();
    expect(box).toHaveAttribute("lang", "en");
    expect(box).toHaveAttribute("autocapitalize", "off");
    expect(box).toHaveAttribute("autocorrect", "off");
    expect(box).toHaveAttribute("spellcheck", "false");
    expect(box).toHaveAttribute("inputmode", "text");
    expect(box).toHaveAttribute("enterkeyhint", "send");
    expect(box).toHaveAttribute("maxlength", "40");
  });

  it("an empty field sends nothing", async () => {
    show();
    await act(async () => fireEvent.click(guessButton()));
    expect(sendGuess).not.toHaveBeenCalled();
  });

  it("a wrong guess: a calm line, the text stays, nothing is lost", async () => {
    sendGuess.mockResolvedValue({ status: "ok", body: { correct: false } });
    show();
    fireEvent.change(guessBox(), { target: { value: "dog" } });
    await act(async () => fireEvent.click(guessButton()));
    expect(sendGuess).toHaveBeenCalledWith({ id: ID1, picture: 1, guess: "dog" });
    expect(live()).toHaveTextContent("ยังไม่ใช่ ลองคำอื่นได้ ทายผิดไม่เสียแต้ม");
    expect(guessBox()).toHaveValue("dog");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a network failure: the same id again for the same text; a new text gets a new id", async () => {
    sendGuess.mockResolvedValueOnce({ status: "network" }).mockResolvedValueOnce({ status: "network" }).mockResolvedValueOnce({ status: "ok", body: { correct: false } });
    show();
    fireEvent.change(guessBox(), { target: { value: "dog" } });
    await act(async () => fireEvent.click(guessButton()));
    expect(screen.getByRole("alert")).toHaveTextContent("ส่งคำตอบไม่ได้");
    await act(async () => fireEvent.click(guessButton()));
    fireEvent.change(guessBox(), { target: { value: "cow" } });
    await act(async () => fireEvent.click(guessButton()));
    expect(sendGuess.mock.calls.map(([r]) => r)).toEqual([
      { id: ID1, picture: 1, guess: "dog" },
      { id: ID1, picture: 1, guess: "dog" },
      { id: ID2, picture: 1, guess: "cow" },
    ]);
  });

  it("while the guess is being checked the button says so and is disabled", async () => {
    sendGuess.mockReturnValue(new Promise(() => {}));
    show();
    fireEvent.change(guessBox(), { target: { value: "dog" } });
    await act(async () => fireEvent.click(guessButton()));
    expect(screen.getByRole("button", { name: "กำลังตรวจ…" })).toBeDisabled();
  });

  it("offline: guessing is disabled with a Thai line and never sent (no queue)", async () => {
    show(data(), false);
    fireEvent.change(guessBox(), { target: { value: "cat" } });
    expect(guessButton()).toBeDisabled();
    expect(screen.getByText("ทายคำต้องต่ออินเทอร์เน็ต ตอนนี้ออฟไลน์อยู่")).toBeInTheDocument();
    await act(async () => fireEvent.submit(guessBox().closest("form")!));
    expect(sendGuess).not.toHaveBeenCalled();
  });

  it("a right guess: the word, its Thai meaning and a button to the next picture; focus moves to the result", async () => {
    sendGuess.mockResolvedValue({ status: "ok", body: { correct: true, picture: 1, word: "cat", meaningTh: "แมว", nextPicture: 2, rewards: { balance: 11, lifetime: 15, level: 2 } } });
    show();
    fireEvent.change(guessBox(), { target: { value: "Cat" } });
    await act(async () => fireEvent.click(guessButton()));
    const heading = screen.getByRole("heading", { level: 2, name: "ถูกต้อง" });
    expect(heading).toHaveFocus();
    expect(screen.getByText("cat")).toHaveAttribute("lang", "en");
    expect(screen.getByText("แมว")).toBeInTheDocument();
    expect(live()).toHaveTextContent("ถูกต้อง คำนี้คือ cat แปลว่า แมว");
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /^เปิดชิ้นที่/ })).toBeNull();
    expect(screen.getByRole("button", { name: "ภาพถัดไป" })).toBeInTheDocument();
  });

  it("after a right guess the whole picture is drawn once the page has it (the solved list), with no clipping", async () => {
    sendGuess.mockResolvedValue({ status: "ok", body: { correct: true, picture: 1, word: "cat", meaningTh: "แมว", nextPicture: 2, rewards: { balance: 11, lifetime: 15, level: 2 } } });
    const full = { d: "M 10 10 L 290 290", stroke: "accent", fill: "none", width: 4 } as const;
    const { rerender, container } = show();
    fireEvent.change(guessBox(), { target: { value: "cat" } });
    await act(async () => fireEvent.click(guessButton()));
    rerender(
      <RewardsScreen
        data={data({ picture: { status: "open", n: 2 }, board: { n: 2, pieces: [] }, solved: [{ n: 1, word: "cat", meaningTh: "แมว", shapes: [full] }] })}
        sink={sink} sendGuess={sendGuess} newId={newId} online
      />,
    );
    const result = screen.getByRole("region", { name: "ภาพที่ 1" });
    expect(result.querySelector(`path[d="${full.d}"]`)).not.toBeNull();
    expect(result.querySelector("clipPath")).toBeNull();
    // then on to the next picture: its board, focus on its heading
    fireEvent.click(screen.getByRole("button", { name: "ภาพถัดไป" }));
    expect(screen.getByRole("heading", { level: 2, name: "ภาพที่ 2" })).toHaveFocus();
    expect(container.querySelectorAll('[aria-label^="เปิดชิ้นที่"]')).toHaveLength(9);
  });

  it("a right guess with no next picture yet: the button goes on to the page's state", async () => {
    sendGuess.mockResolvedValue({ status: "ok", body: { correct: true, picture: 1, word: "cat", meaningTh: "แมว", nextPicture: null, rewards: { balance: 11, lifetime: 15, level: 2 } } });
    show();
    fireEvent.change(guessBox(), { target: { value: "cat" } });
    await act(async () => fireEvent.click(guessButton()));
    expect(screen.getByRole("button", { name: "ไปต่อ" })).toBeInTheDocument();
  });

  it("the picture changed meanwhile (409): says so and re-reads the page", async () => {
    sendGuess.mockResolvedValue({ status: "refused", error: "not_current_picture" });
    show();
    fireEvent.change(guessBox(), { target: { value: "cat" } });
    await act(async () => fireEvent.click(guessButton()));
    expect(screen.getByRole("alert")).toHaveTextContent("ภาพนี้เปลี่ยนไปแล้ว");
    expect(refresh).toHaveBeenCalled();
  });
});

describe("RewardsScreen: no picture now", () => {
  it("a lesson must be finished first: says which day, no board, no guess", () => {
    show(data({ picture: { status: "finish_day", day: 3 }, board: null }));
    expect(screen.getByText("ภาพถัดไปจะมาเมื่อเรียนวันที่ 3 จบ")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /จิ๊กซอว์/ })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("link", { name: "กลับหน้าแรก" })).toHaveAttribute("href", "/");
  });

  it("every picture there is now is solved", () => {
    show(data({ picture: { status: "all_solved" }, board: null }));
    expect(screen.getByText("ทายครบทุกภาพที่มีตอนนี้แล้ว ภาพใหม่จะเพิ่มเข้ามาภายหลัง")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

describe("RewardsScreen: the gallery", () => {
  it("lists solved pictures with their English word and Thai meaning", () => {
    show(data({ solved: [{ n: 1, word: "cat", meaningTh: "แมว", shapes: [shape] }] }));
    const gallery = screen.getByRole("region", { name: "ภาพที่ทายถูกแล้ว" });
    const item = within(gallery).getByRole("listitem");
    expect(within(item).getByText("cat")).toHaveAttribute("lang", "en");
    expect(item).toHaveTextContent("แมว");
  });

  it("is left out while nothing is solved", () => {
    show();
    expect(screen.queryByRole("region", { name: "ภาพที่ทายถูกแล้ว" })).toBeNull();
  });
});

describe("RewardsScreen: ui-v3 rules", () => {
  it.each([
    ["a picture", data({ solved: [{ n: 1, word: "cat", meaningTh: "แมว", shapes: [shape] }] }), true],
    ["short of points, offline", data({ balance: 1 }), false],
    ["finish a day", data({ picture: { status: "finish_day", day: 3 }, board: null }), true],
  ] as const)("Thai never under 14px, two radii only, 44px targets, leading >= 1.4, colours by token (%s)", (_name, d, online) => {
    const { container } = show(d, online);
    const classes = [container, ...container.querySelectorAll("*")].map((e) => e.getAttribute("class") ?? "").join(" ");
    expect(classes).not.toMatch(/\btext-(xs|\[1[0-3]px\])/);
    expect(classes).not.toMatch(/\brounded-(sm|md|lg|2xl|3xl)\b|\brounded(?=\s|$)/);
    expect(classes).not.toMatch(/\bleading-(none|tight|snug)\b/);
    expect(smallTargets(container)).toEqual([]);
    for (const el of container.querySelectorAll("[fill], [stroke]")) {
      for (const attr of ["fill", "stroke"]) {
        const v = el.getAttribute(attr);
        if (v !== null) expect(v, `${attr}="${v}"`).toMatch(/^(none|currentColor|var\(--[a-z-]+\))$/);
      }
    }
  });

  it("the pieces never wrap their price: one line per tile", () => {
    show();
    expect(pieceButton(1).querySelector(".whitespace-nowrap")).not.toBeNull();
  });

  it("the live region is polite and always in the page", () => {
    show();
    expect(live()).toHaveAttribute("aria-live", "polite");
  });
});

describe("RewardsScreen: review fixes", () => {
  it("A: the announcer is for screen readers only; a wrong guess is shown under the field and linked to it", async () => {
    sendGuess.mockResolvedValue({ status: "ok", body: { correct: false } });
    show();
    expect(live().className).toMatch(/\bsr-only\b/);
    fireEvent.change(guessBox(), { target: { value: "dog" } });
    await act(async () => fireEvent.click(guessButton()));
    const visible = screen.getByTestId("guess-wrong");
    expect(visible).toHaveTextContent("ยังไม่ใช่ ลองคำอื่นได้ ทายผิดไม่เสียแต้ม");
    expect(visible.className).not.toMatch(/\bsr-only\b/);
    expect(guessBox().getAttribute("aria-describedby")?.split(" ")).toContain(visible.id);
    // inside the picture card, right after the field's row
    expect(screen.getByRole("region", { name: "ภาพที่ 1" })).toContainElement(visible);
  });

  it("A: the visible wrong-guess line goes away once a new guess is sent", async () => {
    sendGuess.mockResolvedValueOnce({ status: "ok", body: { correct: false } }).mockReturnValueOnce(new Promise(() => {}));
    show();
    fireEvent.change(guessBox(), { target: { value: "dog" } });
    await act(async () => fireEvent.click(guessButton()));
    fireEvent.change(guessBox(), { target: { value: "cow" } });
    await act(async () => fireEvent.click(guessButton()));
    expect(screen.queryByTestId("guess-wrong")).toBeNull();
  });

  it("B: headings and the board that take focus by script draw no outline; the piece buttons keep theirs", async () => {
    sendGuess.mockResolvedValue({ status: "ok", body: { correct: true, picture: 1, word: "cat", meaningTh: "แมว", nextPicture: 2, rewards: { balance: 11, lifetime: 15, level: 2 } } });
    show();
    const board = screen.getByRole("group", { name: /จิ๊กซอว์ 3×3/ });
    expect(board.className).toMatch(/\boutline-none\b/);
    expect(screen.getByRole("heading", { level: 2, name: "ภาพที่ 1" }).className).toMatch(/\boutline-none\b/);
    expect(pieceButton(1).className).not.toMatch(/\boutline-none\b/);
    fireEvent.change(guessBox(), { target: { value: "cat" } });
    await act(async () => fireEvent.click(guessButton()));
    expect(screen.getByRole("heading", { level: 2, name: "ถูกต้อง" }).className).toMatch(/\boutline-none\b/);
  });

  it("C: a purchase being sent already holds its points: a second tap cannot overspend", async () => {
    sink.buyPiece.mockReturnValue(new Promise(() => {}));
    show(data({ balance: 5 }));
    await act(async () => fireEvent.click(pieceButton(1)));
    expect(screen.getByRole("region", { name: "แต้มและเลเวล" })).toHaveTextContent("1 แต้ม");
    expect(pieceButton(2)).toBeDisabled();
  });

  it("C: a purchase the server confirmed holds its points until the page is read again", async () => {
    sink.buyPiece.mockResolvedValue(pieceDone(0));
    show(data({ balance: 5 }));
    await act(async () => fireEvent.click(pieceButton(1)));
    expect(pieceButton(2)).toBeDisabled();
  });

  it("E: over the buttons, each OPEN piece's outline takes the taps, so its knob never buys a neighbour", () => {
    show(data({ board: { n: 1, pieces: [{ piece: 4, shapes: [shape] }, { piece: 0, shapes: [shape] }] } }));
    const board = screen.getByRole("group", { name: /จิ๊กซอว์ 3×3/ });
    const layer = within(board).getByTestId("open-pieces-hit");
    // later in the DOM than the buttons' grid, so it is on top
    const grid = pieceButton(2).parentElement!;
    expect(grid.compareDocumentPosition(layer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer.getAttribute("class")).toMatch(/\bpointer-events-none\b/);
    const paths = [...layer.querySelectorAll("path")];
    expect(paths.map((p) => p.getAttribute("data-piece"))).toEqual(["0", "4"]);
    for (const p of paths) {
      expect(p).toHaveAttribute("pointer-events", "fill");
      expect(p.getAttribute("d")).toBe(PIECE_PATHS[Number(p.getAttribute("data-piece"))]);
    }
    // a tap on an open piece buys nothing
    fireEvent.click(paths[1]);
    expect(sink.buyPiece).not.toHaveBeenCalled();
  });
});
