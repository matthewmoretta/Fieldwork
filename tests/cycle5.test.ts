import { describe, expect, it } from "vitest";
import endTurn from "./fixtures/research-sdr-end-turn.json";
import { concatText, extractOutermostJson, type LooseBlock } from "@/lib/research/parse";
import { SdrModelOutputSchema, TelethonModelOutputSchema } from "@/lib/schema";

type Obj = Record<string, unknown> & { hooks: Record<string, unknown>[]; objections: unknown[]; verifiedFacts: unknown[]; landmines: Record<string, unknown> };
const base = extractOutermostJson(concatText(endTurn.content as unknown as LooseBlock[])) as Obj;
const variant = (f: (o: Obj) => void) => {
  const o = structuredClone(base);
  f(o);
  return SdrModelOutputSchema.safeParse(o);
};

describe("forgiving about format, strict about content (cycle 5)", () => {
  it("normalises casing on enums", () => {
    const r = variant((o) => {
      o.identityConfidence = "high";
      o.hooks[0]!.type = "business trigger";
      o.hooks[1]!.type = "Human_hook";
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.identityConfidence).toBe("High");
      expect(r.data.hooks.map((h) => h.type)).toEqual(["Business Trigger", "Human Hook", "Business Trigger"]);
    }
  });
  it("caps over-long lists instead of failing", () => {
    const r = variant((o) => (o.verifiedFacts = Array(13).fill(o.verifiedFacts[0])));
    expect(r.success && r.data.verifiedFacts.length).toBe(12);
  });
  it("accepts fewer than four objections", () => {
    expect(variant((o) => (o.objections = o.objections.slice(0, 3))).success).toBe(true);
  });
  it("turns nulls into empty values", () => {
    const r = variant((o) => {
      o.currentRole = null;
      o.landmines.sensitivities = null;
      o.inferences = null;
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.currentRole).toBe("");
      expect(r.data.landmines.sensitivities).toEqual([]);
    }
  });
  it("still rejects missing content", () => {
    expect(variant((o) => delete o.snapshot).success).toBe(false);
    expect(variant((o) => (o.objections = [])).success).toBe(false);
    expect(variant((o) => (o.identityConfidence = "certain")).success).toBe(false);
    expect(TelethonModelOutputSchema.safeParse(base).success).toBe(false);
  });
});
