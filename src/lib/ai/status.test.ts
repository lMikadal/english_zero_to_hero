// The one quiet line on /settings that says whether the AI features are set up (Thai only: "AI" itself is rendered by the
// page inside lang="en").
import { describe, expect, it } from "vitest";
import type { AiFeatureState } from "./config";
import { aiStatusThai } from "./status";

const on: AiFeatureState = { on: true, model: "claude-haiku-5-5" };
const off = (reason: Extract<AiFeatureState, { on: false }>["reason"]): AiFeatureState => ({ on: false, reason });

describe("aiStatusThai", () => {
  it("no key: not set up yet", () => {
    expect(aiStatusThai({ hasKey: false, writing: off("no_key"), conversation: off("no_key") })).toBe("ยังไม่ได้ตั้งค่า ตรวจงานเขียนปิดอยู่ ฝึกสนทนาปิดอยู่");
  });
  it("says which of the two features is on", () => {
    expect(aiStatusThai({ hasKey: true, writing: on, conversation: on })).toBe("ตรวจงานเขียนเปิดอยู่ ฝึกสนทนาเปิดอยู่");
    expect(aiStatusThai({ hasKey: true, writing: on, conversation: off("disabled") })).toBe("ตรวจงานเขียนเปิดอยู่ ฝึกสนทนาปิดอยู่");
    expect(aiStatusThai({ hasKey: true, writing: off("disabled"), conversation: off("disabled") })).toBe("ตรวจงานเขียนปิดอยู่ ฝึกสนทนาปิดอยู่");
  });
  it("adds a short reason when a feature is off for lack of a model or a bad setting", () => {
    expect(aiStatusThai({ hasKey: true, writing: off("no_model"), conversation: off("unknown_model") })).toBe(
      "ตรวจงานเขียนปิดอยู่ (ยังไม่ได้เลือกโมเดล) ฝึกสนทนาปิดอยู่ (ค่าที่ตั้งไม่ถูกต้อง)",
    );
    expect(aiStatusThai({ hasKey: true, writing: off("invalid_setting"), conversation: on })).toBe("ตรวจงานเขียนปิดอยู่ (ค่าที่ตั้งไม่ถูกต้อง) ฝึกสนทนาเปิดอยู่");
  });
  it("never contains Latin letters (no model id, no key)", () => {
    const reasons = ["no_key", "disabled", "no_model", "unknown_model", "invalid_setting"] as const;
    expect(aiStatusThai({ hasKey: false, writing: off("no_key"), conversation: off("no_key") })).not.toMatch(/[A-Za-z]/);
    for (const a of reasons) for (const b of reasons) {
      expect(aiStatusThai({ hasKey: true, writing: off(a), conversation: off(b) })).not.toMatch(/[A-Za-z]/);
    }
    expect(aiStatusThai({ hasKey: true, writing: on, conversation: on })).not.toMatch(/[A-Za-z]/);
  });
});
