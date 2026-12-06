import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlayButtons, useExerciseAudio } from "@/components/audio/AudioControls";
import { missingLangEn } from "@/components/exercises/a11y-check";
import { fakeAudio } from "@/components/exercises/test-helpers";
import { smallTargets } from "@/components/exercises/touch-target-check";
import { AudioProvider } from "@/lib/audio/context";
import { PlaybackScope } from "@/lib/recording/playback-scope";
import { MAX_RECORDING_SECONDS } from "@/lib/recording/state";
import { FakeMediaRecorder, installFakeMedia, type FakeMedia } from "@/lib/recording/test-media";
import { PRIVACY_NOTE, RecordCompare } from "./RecordCompare";

let media: FakeMedia;
afterEach(() => {
  media?.restore();
  vi.useRealTimers();
});

function Host({ text, compare }: { text: string; compare?: boolean }) {
  const audio = useExerciseAudio(text);
  return (
    <PlaybackScope>
      <PlayButtons audio={audio} text={text} />
      <RecordCompare resetKey={text} compare={compare} />
    </PlaybackScope>
  );
}

function setup(opts: Parameters<typeof installFakeMedia>[0] = {}, text = "I like tea.") {
  media = installFakeMedia(opts);
  const source = fakeAudio();
  const view = render(<AudioProvider source={source}><Host text={text} /></AudioProvider>);
  const rerender = (t: string) => view.rerender(<AudioProvider source={source}><Host text={t} /></AudioProvider>);
  return { source, ...view, rerender };
}

const settle = () => act(async () => {});
const status = () => screen.getByRole("status");
const button = (name: string | RegExp) => screen.getByRole("button", { name });

async function recordOnce() {
  await userEvent.click(button("อัดเสียง"));
  await settle();
  await userEvent.click(button("หยุด"));
  await settle();
}

describe("RecordCompare", () => {
  it("a labelled block with the record button and the privacy line, all Thai, all targets 44px", () => {
    const { container } = setup();
    expect(screen.getByRole("region", { name: "อัดเสียงของฉัน" })).toBeInTheDocument();
    expect(button("อัดเสียง")).toBeEnabled();
    expect(screen.getByText(PRIVACY_NOTE)).toBeInTheDocument();
    expect(PRIVACY_NOTE).toBe("เสียงที่อัดอยู่ในเครื่องนี้เท่านั้น ไม่ถูกบันทึก");
    expect(smallTargets(container)).toEqual([]);
    expect(missingLangEn(container)).toEqual([]);
  });

  it("renders nothing outside a PlaybackScope (it could not keep the two sounds apart)", () => {
    media = installFakeMedia();
    const { container } = render(<RecordCompare resetKey="x" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("record: asking (button disabled), then recording with the time and หยุด; the original is stopped first", async () => {
    media = installFakeMedia({ mic: "pending" });
    const source = fakeAudio();
    render(<AudioProvider source={source}><Host text="I like tea." /></AudioProvider>);
    await userEvent.click(button("อัดเสียง"));
    expect(source.stop).toHaveBeenCalled();
    expect(status()).toHaveTextContent("กำลังขอใช้ไมโครโฟน");
    // aria-disabled, not disabled: a disabled button drops the keyboard focus in real browsers
    expect(button("อัดเสียง")).toHaveAttribute("aria-disabled", "true");
    expect(button("อัดเสียง")).not.toBeDisabled();
    await act(async () => void media.answer("grant"));
    expect(status()).toHaveTextContent("กำลังอัดเสียง");
    expect(screen.getByRole("timer")).toHaveTextContent(`0:00 / 0:${MAX_RECORDING_SECONDS}`);
    expect(button("หยุด")).toBeEnabled();
  });

  it("the main button keeps focus through record → stop → listen (one button, its label changes)", async () => {
    setup();
    const main = button("อัดเสียง");
    await userEvent.click(main);
    await settle();
    expect(button("หยุด")).toBe(main);
    expect(main).toHaveFocus();
    await userEvent.click(main);
    await settle();
    expect(button("ฟังเสียงของฉัน")).toBe(main);
  });

  it("the time counts up and the recording stops by itself at the limit", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(button("อัดเสียง"));
    await settle();
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByRole("timer")).toHaveTextContent(`0:05 / 0:${MAX_RECORDING_SECONDS}`);
    act(() => vi.advanceTimersByTime(MAX_RECORDING_SECONDS * 1000));
    await settle();
    expect(button("ฟังเสียงของฉัน")).toBeInTheDocument();
  });

  it("after stopping: ฟังเสียงของฉัน and อัดใหม่ beside the original's buttons", async () => {
    setup();
    await recordOnce();
    expect(status()).toHaveTextContent("อัดแล้ว");
    expect(status()).toHaveTextContent("ต้นฉบับ");
    expect(button("ฟังเสียงของฉัน")).toBeEnabled();
    expect(button("อัดใหม่")).toBeEnabled();
    expect(button("ฟัง")).toBeInTheDocument();
    expect(media.streams[0].live).toBe(false);
  });

  it("without an original to compare with, the recorded line does not mention one", async () => {
    media = installFakeMedia();
    render(<AudioProvider source={fakeAudio()}><PlaybackScope><RecordCompare resetKey="x" compare={false} /></PlaybackScope></AudioProvider>);
    await recordOnce();
    expect(status()).toHaveTextContent("อัดแล้ว");
    expect(status()).not.toHaveTextContent("ต้นฉบับ");
  });

  it("mine stops the original; the original stops mine (never two sounds at once)", async () => {
    const { source } = setup();
    await recordOnce();
    source.stop.mockClear();
    await userEvent.click(button("ฟังเสียงของฉัน"));
    expect(source.stop).toHaveBeenCalled();
    expect(media.audio?.paused).toBe(false);
    expect(status()).toHaveTextContent("กำลังเล่นเสียงของฉัน");
    expect(button("หยุดฟัง")).toBeInTheDocument();
    await userEvent.click(button("ฟัง"));
    expect(media.audio?.paused).toBe(true);
    expect(source.play).toHaveBeenCalled();
    expect(button("ฟังเสียงของฉัน")).toBeInTheDocument();
  });

  it("playing the original while recording stops the recording", async () => {
    setup();
    await userEvent.click(button("อัดเสียง"));
    await settle();
    await userEvent.click(button("ฟังช้า 0.75×"));
    await settle();
    expect(media.streams[0].live).toBe(false);
    expect(button("ฟังเสียงของฉัน")).toBeInTheDocument();
  });

  it("อัดใหม่ throws the old recording away and focus stays on the main button", async () => {
    setup();
    await recordOnce();
    await userEvent.click(button("อัดใหม่"));
    expect(media.revoked).toEqual([media.created[0]]);
    await settle();
    expect(button("หยุด")).toHaveFocus();
    expect(screen.queryByRole("button", { name: "อัดใหม่" })).toBeNull();
  });

  it("a new text (the next exercise or word) discards the recording and releases everything", async () => {
    const { rerender } = setup();
    await recordOnce();
    rerender("You like coffee.");
    expect(media.revoked).toEqual(media.created);
    expect(button("อัดเสียง")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ฟังเสียงของฉัน" })).toBeNull();
  });

  it("a new text while recording stops the microphone", async () => {
    const { rerender } = setup();
    await userEvent.click(button("อัดเสียง"));
    await settle();
    rerender("You like coffee.");
    await settle();
    expect(media.streams[0].live).toBe(false);
    expect(media.created).toEqual([]);
  });

  it("unmount releases the microphone and the URL", async () => {
    const { unmount } = setup();
    await recordOnce();
    unmount();
    expect(media.revoked).toEqual(media.created);
  });

  describe("failures: plain Thai, never a dead button", () => {
    it("no MediaRecorder: อุปกรณ์นี้อัดเสียงไม่ได้, no button left", async () => {
      media = installFakeMedia({ noRecorder: true });
      vi.stubGlobal("MediaRecorder", undefined);
      render(<AudioProvider source={fakeAudio()}><Host text="I like tea." /></AudioProvider>);
      await userEvent.click(button("อัดเสียง"));
      expect(status()).toHaveTextContent("อุปกรณ์นี้อัดเสียงไม่ได้");
      expect(screen.queryByRole("button", { name: /อัด|ลองอีกครั้ง/ })).toBeNull();
      expect(button("ฟัง")).toBeEnabled();
    });

    it("no mediaDevices: the same message", async () => {
      setup({ noMediaDevices: true });
      await userEvent.click(button("อัดเสียง"));
      expect(status()).toHaveTextContent("อุปกรณ์นี้อัดเสียงไม่ได้");
    });

    it("insecure page: says the page is not opened securely, no button", async () => {
      setup({ insecure: true, noMediaDevices: true });
      await userEvent.click(button("อัดเสียง"));
      expect(status()).toHaveTextContent("ไม่ปลอดภัย");
      expect(screen.queryByRole("button", { name: "ลองอีกครั้ง" })).toBeNull();
    });

    it("permission denied: how to allow it, and ลองอีกครั้ง asks again", async () => {
      setup({ mic: "deny" });
      await userEvent.click(button("อัดเสียง"));
      await settle();
      expect(status()).toHaveTextContent("ยังไม่ได้อนุญาตให้ใช้ไมโครโฟน");
      expect(status()).toHaveTextContent("แม่กุญแจ");
      await userEvent.click(button("ลองอีกครั้ง"));
      expect(media.getUserMedia).toHaveBeenCalledTimes(2);
    });

    it("no microphone found", async () => {
      setup({ mic: "missing" });
      await userEvent.click(button("อัดเสียง"));
      await settle();
      expect(status()).toHaveTextContent("ไม่พบไมโครโฟน");
      expect(button("ลองอีกครั้ง")).toBeEnabled();
    });

    it("recorder error", async () => {
      setup();
      await userEvent.click(button("อัดเสียง"));
      await settle();
      act(() => media.recorder?.fail());
      expect(status()).toHaveTextContent("อัดเสียงไม่สำเร็จ");
      expect(button("ลองอีกครั้ง")).toBeEnabled();
    });

    it("nothing recorded is the recorder error", async () => {
      setup();
      await userEvent.click(button("อัดเสียง"));
      await settle();
      FakeMediaRecorder.deliversData = false;
      await userEvent.click(button("หยุด"));
      await settle();
      expect(status()).toHaveTextContent("อัดเสียงไม่สำเร็จ");
    });
  });
});
