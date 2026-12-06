import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeAudio } from "@/components/exercises/test-helpers";
import { AudioProvider } from "@/lib/audio/context";
import { installFakeMedia, type FakeMedia } from "@/lib/recording/test-media";
import { WordListen } from "./WordListen";

let media: FakeMedia;
beforeEach(() => {
  media = installFakeMedia();
});
afterEach(() => media.restore());

const settle = () => act(async () => {});

describe("WordListen (/words/[id])", () => {
  it("the listen buttons and the record block side by side; the original and mine never play together", async () => {
    const source = fakeAudio();
    render(<AudioProvider source={source}><WordListen word="ring" /></AudioProvider>);
    expect(screen.getByRole("button", { name: "ฟัง" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "อัดเสียงของฉัน" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "อัดเสียง" }));
    await settle();
    await userEvent.click(screen.getByRole("button", { name: "หยุด" }));
    await settle();
    await userEvent.click(screen.getByRole("button", { name: "ฟังเสียงของฉัน" }));
    expect(source.stop).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "ฟัง" }));
    expect(source.play).toHaveBeenCalledWith("ring", expect.anything());
    expect(media.audio?.paused).toBe(true);
  });

  it("another word discards the recording", async () => {
    const source = fakeAudio();
    const view = render(<AudioProvider source={source}><WordListen word="ring" /></AudioProvider>);
    await userEvent.click(screen.getByRole("button", { name: "อัดเสียง" }));
    await settle();
    await userEvent.click(screen.getByRole("button", { name: "หยุด" }));
    await settle();
    view.rerender(<AudioProvider source={source}><WordListen word="bell" /></AudioProvider>);
    expect(media.revoked).toEqual(media.created);
    expect(screen.getByRole("button", { name: "อัดเสียง" })).toBeInTheDocument();
  });
});
