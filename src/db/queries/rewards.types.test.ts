// getRewards has no default picture collection: every caller chooses (the handlers pass the collection they read, check-in
// passes [] because totals never need pictures). A default that reads content/jigsaw/ would let a page that forgot the
// argument break whenever one picture file is broken. Checked by tsc (make typecheck); the run-time test is a no-op.
import { describe, expectTypeOf, it } from "vitest";
import type { PictureMeta } from "@/lib/rewards/pictures";
import type { DbOrTx } from "../types";
import type { getRewards } from "./rewards";

describe("getRewards signature", () => {
  it("takes the picture collection as a required fourth argument", () => {
    expectTypeOf<Parameters<typeof getRewards>>().toEqualTypeOf<[DbOrTx, string, Date, readonly PictureMeta[]]>();
  });
});
