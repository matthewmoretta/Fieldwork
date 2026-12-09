import { describe, expect, it, vi } from "vitest";
import endTurn from "./fixtures/research-sdr-end-turn.json";
import pauseTurn from "./fixtures/research-sdr-pause-turn.json";
import malformed from "./fixtures/research-malformed.json";
import type Anthropic from "@anthropic-ai/sdk";
import { researchProspect } from "@/lib/server/research";
import { createDeadline } from "@/lib/server/anthropic";
import { ProspectInputSchema } from "@/lib/schema";

const prospect = ProspectInputSchema.parse({
  mode: "sdr",
  fullName: "Priya Natarajan-Hale",
  roleCompany: "VP Engineering, Halden Analytics",
  pastedNotes: "Priya Natarajan-Hale · VP Engineering at Halden Analytics",
});

function fakeClient(responses: unknown[]) {
  const create = vi.fn(async () => {
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    return next;
  });
  return { client: { messages: { create } } as unknown as Anthropic, create };
}

describe("researchProspect (recorded responses, mocked client)", () => {
  it("builds a dossier and drops links that weren't in the search results", async () => {
    const { client, create } = fakeClient([structuredClone(endTurn)]);
    const d = await researchProspect({ client, model: "claude-sonnet-5-5", deadline: createDeadline() }, prospect);
    expect(create).toHaveBeenCalledTimes(1);
    const params = (create.mock.calls[0] as unknown[])[0] as { tools: { type: string; max_uses: number }[] };
    expect(params.tools[0]!.type).toBe("web_search_20250305");
    expect(params.tools[0]!.max_uses).toBe(5);

    expect(d.mode).toBe("sdr");
    // Hook 1 URL had www., a trailing slash and a utm param: still verified after normalising.
    expect(d.hooks[0]!.sourceVerified).toBe(true);
    expect(d.hooks[0]!.sourceDate).toBe("September 17, 2026");
    // Hook 3's made-up link is stripped.
    expect(d.hooks[2]!.sourceUrl).toBeNull();
    expect(d.hooks[2]!.sourceVerified).toBe(false);
    expect(d.meta.strippedHookLinks).toBe(1);
    // The made-up fact is downgraded to an inference; the pasted-notes fact stays.
    expect(d.verifiedFacts.map((f) => f.fact)).toEqual(["Raised a £28m Series B.", "VP Engineering since January 2025."]);
    expect(d.meta.downgradedFacts).toBe(1);
    expect(d.inferences.some((i) => i.inference === "Acquired a rival in October.")).toBe(true);
    expect(d.meta.searchCount).toBe(2);
    expect(d.meta.repaired).toBe(false);
  });

  it("continues a pause_turn by sending the assistant content back", async () => {
    const { client, create } = fakeClient(structuredClone(pauseTurn) as unknown[]);
    const d = await researchProspect({ client, model: "m", deadline: createDeadline() }, prospect);
    expect(create).toHaveBeenCalledTimes(2);
    const second = (create.mock.calls[1] as unknown[])[0] as { messages: { role: string; content: unknown[] }[] };
    expect(second.messages).toHaveLength(2);
    expect(second.messages[1]!.role).toBe("assistant");
    expect(second.messages[1]!.content).toHaveLength(3);
    expect(d.meta.searchCount).toBe(2);
    expect(d.meta.sources).toHaveLength(3);
  });

  it("makes one repair call (no tools) when the JSON is malformed", async () => {
    const repaired = structuredClone(endTurn);
    repaired.content = repaired.content.filter((b) => b.type === "text");
    const { client, create } = fakeClient([structuredClone(malformed), repaired]);
    const d = await researchProspect({ client, model: "m", deadline: createDeadline() }, prospect);
    expect(create).toHaveBeenCalledTimes(2);
    const repairParams = (create.mock.calls[1] as unknown[])[0] as { tools?: unknown };
    expect(repairParams.tools).toBeUndefined();
    expect(d.meta.repaired).toBe(true);
    // No search results this time, so every web link is untrusted.
    expect(d.hooks.every((h) => !h.sourceUrl)).toBe(true);
  });

  it("returns a typed parse_failed error when the repair also fails", async () => {
    const { client } = fakeClient([structuredClone(malformed), structuredClone(malformed)]);
    await expect(researchProspect({ client, model: "m", deadline: createDeadline() }, prospect)).rejects.toMatchObject({ code: "parse_failed" });
  });

  it("regenerates an over-long cold email once", async () => {
    const long = structuredClone(endTurn);
    const longEmail = Array.from({ length: 90 }, (_, i) => `word${i}`).join(" ");
    for (const b of long.content) {
      if (b.type === "text" && typeof b.text === "string") b.text = b.text.replace(/Fifteen hires usually means the rota doubles before the runbooks do\./, longEmail);
    }
    const tightened = { content: [{ type: "text", text: '{"coldEmail": "Hi Priya, congrats on the raise. Worth 15 minutes? [Your name]", "linkedinNote": "x"}' }], stop_reason: "end_turn" };
    const { client, create } = fakeClient([long, tightened]);
    const d = await researchProspect({ client, model: "m", deadline: createDeadline() }, prospect);
    expect(create).toHaveBeenCalledTimes(2);
    expect(d.meta.emailRegenerated).toBe(true);
    if (d.mode === "sdr") expect(d.scripts.coldEmail).toContain("Worth 15 minutes");
  });

  it("maps a timeout to a clear typed error", async () => {
    const { client } = fakeClient([]);
    const deadline = { remaining: () => 1000, elapsed: () => 0 };
    await expect(researchProspect({ client, model: "m", deadline }, prospect)).rejects.toMatchObject({ code: "timeout" });
  });
});

describe("contact redaction (v2)", () => {
  it("never sends pasted phone numbers or emails to the model", async () => {
    const { client, create } = fakeClient([structuredClone(endTurn)]);
    const p = ProspectInputSchema.parse({ ...prospect, pastedNotes: "Apollo\nMobile: 07700 900123\npriya@halden-analytics.example\nVP Engineering at Halden" });
    await researchProspect({ client, model: "m", deadline: createDeadline() }, p);
    const sent = JSON.stringify((create.mock.calls[0] as unknown[])[0]);
    expect(sent).not.toContain("07700 900123");
    expect(sent).not.toContain("priya@halden-analytics.example");
    expect(sent).toContain("VP Engineering at Halden");
  });
});
