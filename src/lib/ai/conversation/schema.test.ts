import { describe, expect, it } from "vitest";
import { CONVERSATION_REPLY_FORMAT, MAX_TIPS, parseConversationReply } from "./schema";

const MESSAGE = "Yesterday I go to the market with my sister.";
const good = { correction: null, reply: "That sounds fun! What did you buy?", replyTh: "ฟังดูสนุกนะ คุณซื้ออะไรบ้าง", tipsTh: [] as string[] };
const fix = { original: "I go", fix: "I went", explainTh: "เมื่อวาน ใช้ went ไม่ใช่ go" };
const parse = (raw: unknown, lastTurn = false) => parseConversationReply(raw, { learnerMessage: MESSAGE, lastTurn });

describe("CONVERSATION_REPLY_FORMAT: the JSON schema sent as output_config.format", () => {
  it("is a strict object with every property required, the correction first, and no length constraints", () => {
    const s = CONVERSATION_REPLY_FORMAT.schema as Record<string, unknown> & { properties: Record<string, unknown>; required: string[] };
    expect(CONVERSATION_REPLY_FORMAT.type).toBe("json_schema");
    expect(s.additionalProperties).toBe(false);
    expect(Object.keys(s.properties)).toEqual(["correction", "reply", "replyTh", "tipsTh"]);
    expect(s.required).toEqual(["correction", "reply", "replyTh", "tipsTh"]);
    const text = JSON.stringify(s);
    for (const unsupported of ["minLength", "maxLength", "minItems", "maxItems", "minimum", "maximum"]) expect(text).not.toContain(unsupported);
  });

  it("the correction is null or a strict object of original, fix and explainTh", () => {
    const c = (CONVERSATION_REPLY_FORMAT.schema as { properties: { correction: { anyOf: Array<Record<string, unknown>> } } }).properties.correction;
    expect(c.anyOf[0]).toEqual({ type: "null" });
    expect(c.anyOf[1]).toMatchObject({ type: "object", required: ["original", "fix", "explainTh"], additionalProperties: false });
  });
});

describe("parseConversationReply", () => {
  it("a valid reply without a correction", () => {
    expect(parse(good)).toEqual({ ok: true, reply: good });
  });

  it("a valid reply with one gentle correction of the learner's last message (case and spacing ignored)", () => {
    expect(parse({ ...good, correction: fix })).toEqual({ ok: true, reply: { ...good, correction: fix } });
    expect(parse({ ...good, correction: { ...fix, original: "i  GO" } }).ok).toBe(true);
  });

  it("trims the text fields", () => {
    const r = parse({ ...good, reply: `  ${good.reply} ` });
    expect(r).toEqual({ ok: true, reply: good });
  });

  it.each([
    ["not an object", "hello"],
    ["a missing field", { ...good, replyTh: undefined }],
    ["an extra field", { ...good, done: true }],
    ["an empty reply", { ...good, reply: "  " }],
    ["a reply over 200 characters", { ...good, reply: `${"a ".repeat(100)}b` }],
    ["a reply in Thai", { ...good, reply: "สวัสดี คุณชอบอะไร" }],
    ["a reply that mixes Thai in", { ...good, reply: "Nice! อร่อยไหม?" }],
    ["a reply without any letter", { ...good, reply: "?!" }],
    ["a replyTh without Thai", { ...good, replyTh: "That sounds fun!" }],
    ["a replyTh over 400 characters", { ...good, replyTh: "ก".repeat(401) }],
    ["a correction whose original is not in the learner's message", { ...good, correction: { ...fix, original: "she goes" } }],
    ["a correction that changes nothing", { ...good, correction: { ...fix, fix: "I go" } }],
    ["a correction explained in English", { ...good, correction: { ...fix, explainTh: "use the past" } }],
    ["a correction with an empty original", { ...good, correction: { ...fix, original: "" } }],
    ["a correction with an extra field", { ...good, correction: { ...fix, type: "grammar" } }],
  ])("refuses %s", (_n, raw) => {
    expect(parse(raw).ok).toBe(false);
  });

  it("the last turn keeps up to 3 Thai tips; each must be Thai and short", () => {
    const tips = ["ใช้ past simple เมื่อเล่าเรื่องเมื่อวาน", "ขึ้นต้นประโยคด้วยตัวพิมพ์ใหญ่"];
    expect(parse({ ...good, tipsTh: tips }, true)).toEqual({ ok: true, reply: { ...good, tipsTh: tips } });
    expect(MAX_TIPS).toBe(3);
    expect(parse({ ...good, tipsTh: ["ก", "ข", "ค", "ง"] }, true).ok).toBe(false);
    expect(parse({ ...good, tipsTh: ["use the past"] }, true).ok).toBe(false);
    expect(parse({ ...good, tipsTh: ["ก".repeat(201)] }, true).ok).toBe(false);
    // no tip at the end is accepted (the summary is a bonus, not worth losing the closing reply)
    expect(parse(good, true).ok).toBe(true);
  });

  it("before the last turn, tips are dropped (not shown, not checked)", () => {
    expect(parse({ ...good, tipsTh: ["anything", "x"] })).toEqual({ ok: true, reply: good });
  });
});
