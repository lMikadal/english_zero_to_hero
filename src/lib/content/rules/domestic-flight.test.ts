// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkDomesticFlight } from "./domestic-flight";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const say = (text: string): Exercise => ({ id: exId(128, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkDomesticFlight(buildContext(data([lessonFile(128, [], [say(text)])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("domestic-flight (warning): a flight inside Thailand needs no passport and no visa", () => {
  it("warns for a passport or a visa on a flight to a Thai place", () => {
    for (const t of ["Nan is at the airport. She is going to Chiang Mai. She forgot her passport.", "We will fly to Chiang Mai. You must show your passport.", "The flight to Chiang Mai is late. Do you need a visa?", "Nan lost her passport at the airport. The plane goes to Bangkok.", "Nan is going to Chiang Mai by plane. Dan has the passport.", "The plane to Chiang Mai is late. The passport is on the desk."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "domestic-flight", severity: "warning" });
    }
  });
  it("is quiet for England or abroad, for Thailand named as the reason, and without a flight", () => {
    for (const t of ["Dan wants to travel to England. He will need a visa and a passport.", "Dan will fly to England. Dan must show his passport.", "Nan is at the airport. She is going to Chiang Mai. She needs her boarding pass.", "Don't forget your passport.", "Do you need a visa? No, I don't. Chiang Mai is in Thailand.", "The plane will land in Chiang Mai. Wear your seat belt."]) expect(run(t), t).toEqual([]);
  });
});
