import { describe, expect, it } from "vitest";
import { TOPICS } from "@/lib/content/schema";
import { TOPIC_LABEL_TH, topicLabel } from "./topics";

describe("topic labels (docs/VOCABULARY.md section 3)", () => {
  it("every topic of the schema has a Thai label", () => {
    expect(Object.keys(TOPIC_LABEL_TH).sort()).toEqual([...TOPICS].sort());
    for (const t of TOPICS) expect(TOPIC_LABEL_TH[t]).toMatch(/[฀-๿]/);
  });
  it("topicLabel: the Thai label, or the slug for an unknown value", () => {
    expect(topicLabel("food_drink")).toBe("อาหารและเครื่องดื่ม");
    expect(topicLabel("cars")).toBe("cars");
  });
});
