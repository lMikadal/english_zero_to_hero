import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeAudio } from "@/components/exercises/test-helpers";
import { AudioProvider, useAudio, type AudioValue } from "@/lib/audio/context";
import { PlaybackScope, usePlaybackScope, type PlaybackScopeValue } from "./playback-scope";

function Probe({ got }: { got: (audio: AudioValue, scope: PlaybackScopeValue | null) => void }) {
  got(useAudio(), usePlaybackScope());
  return null;
}

describe("PlaybackScope", () => {
  it("no scope outside it", () => {
    let scope: PlaybackScopeValue | null | undefined;
    render(<Probe got={(_, s) => (scope = s)} />);
    expect(scope).toBeNull();
  });

  it("tells its listeners before the original plays, then plays it through the real source with the same accent", async () => {
    const source = fakeAudio();
    let audio!: AudioValue;
    let scope!: PlaybackScopeValue | null;
    render(<AudioProvider source={source} accent="uk"><PlaybackScope><Probe got={(a, s) => { audio = a; scope = s; }} /></PlaybackScope></AudioProvider>);
    const order: string[] = [];
    const listener = vi.fn(() => order.push("listener"));
    source.play.mockImplementation(async () => void order.push("play"));
    const off = scope!.onOriginalPlay(listener);
    await act(() => audio.source.play("Hello.", { rate: 1 }));
    expect(order).toEqual(["listener", "play"]);
    expect(source.play).toHaveBeenCalledWith("Hello.", { rate: 1 });
    expect(audio.accent).toBe("uk");
    off();
    await act(() => audio.source.play("Hi."));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("stop and canPlay go straight to the real source (stop tells no listener)", async () => {
    const source = fakeAudio();
    let audio!: AudioValue;
    let scope!: PlaybackScopeValue | null;
    render(<AudioProvider source={source}><PlaybackScope><Probe got={(a, s) => { audio = a; scope = s; }} /></PlaybackScope></AudioProvider>);
    const listener = vi.fn();
    scope!.onOriginalPlay(listener);
    audio.source.stop();
    expect(source.stop).toHaveBeenCalled();
    expect(await audio.source.canPlay("x")).toBe(true);
    expect(audio.source.kind).toBe("speech");
    expect(listener).not.toHaveBeenCalled();
  });
});
