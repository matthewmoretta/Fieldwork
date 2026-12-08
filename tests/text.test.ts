import { describe, expect, it } from "vitest";
import { countChars, countWords, extractUrls, findBannedPhrases, formatUkDate, isStale, normaliseUrl, parseLooseDate, truncatePaste } from "@/lib/text";

describe("word and character counting", () => {
  it("counts words like a person would", () => {
    expect(countWords("Hi Priya,\n\nIt's a 15-minute call — worth it? [Your name]")).toBe(10);
    expect(countWords("")).toBe(0);
    expect(countWords("£28m Series B.")).toBe(3);
  });
  it("counts characters by code point", () => {
    expect(countChars("café 👋")).toBe(6);
  });
});

describe("banned phrases", () => {
  it("catches each phrase and common variants", () => {
    expect(findBannedPhrases("I hope this finds you well.")).toEqual(["I hope this finds you well"]);
    expect(findBannedPhrases("Let's delve into it")).toEqual(["delve"]);
    expect(findBannedPhrases("Delving deeper")).toEqual(["delve"]);
    expect(findBannedPhrases("Just reaching out")).toEqual(["reaching out"]);
    expect(findBannedPhrases("I reached out last week")).toEqual(["reaching out"]);
    expect(findBannedPhrases("We'll circle back")).toEqual(["circle back"]);
    expect(findBannedPhrases("a real game changer")).toEqual(["game-changer"]);
    expect(findBannedPhrases("great synergies")).toEqual(["synergy"]);
    expect(findBannedPhrases("a testament to the team")).toEqual(["testament to"]);
    expect(findBannedPhrases("a dynamic leader")).toEqual(["dynamic leader"]);
    expect(findBannedPhrases("I wanted to touch base")).toEqual(["I wanted to touch base"]);
  });
  it("leaves clean copy alone", () => {
    expect(findBannedPhrases("Congrats on the Series B. Worth a 15-minute call?")).toEqual([]);
    expect(findBannedPhrases("The delivery team")).toEqual([]);
  });
});

describe("URLs", () => {
  it("normalises for comparison", () => {
    expect(normaliseUrl("https://www.Example.com/a/b/?utm_source=x#top")).toBe("example.com/a/b");
    expect(normaliseUrl("http://example.com/a?id=2")).toBe("example.com/a?id=2");
    expect(normaliseUrl("javascript:alert(1)")).toBeNull();
    expect(normaliseUrl("not a url")).toBeNull();
  });
  it("extracts URLs from pasted text", () => {
    expect(extractUrls("Talk: https://northdevops.example/talk. And (https://x.example/y)")).toEqual(["https://northdevops.example/talk", "https://x.example/y"]);
  });
});

describe("dates", () => {
  const now = new Date(Date.UTC(2026, 11, 8));
  it("parses loose formats, UK order for slashes", () => {
    expect(parseLooseDate("2026-03-12")?.toISOString().slice(0, 10)).toBe("2026-03-12");
    expect(parseLooseDate("12/03/2026")?.toISOString().slice(0, 10)).toBe("2026-03-12");
    expect(parseLooseDate("March 12, 2026")?.toISOString().slice(0, 10)).toBe("2026-03-12");
    expect(parseLooseDate("12 March 2026")?.toISOString().slice(0, 10)).toBe("2026-03-12");
    expect(parseLooseDate("3 days ago", now)?.toISOString().slice(0, 10)).toBe("2026-12-05");
    expect(parseLooseDate(null)).toBeNull();
  });
  it("flags anything older than 12 months as stale", () => {
    expect(isStale(parseLooseDate("June 20, 2025"), now)).toBe(true);
    expect(isStale(parseLooseDate("2026-01-10"), now)).toBe(false);
    expect(isStale(null, now)).toBe(false);
  });
  it("formats DD/MM/YYYY", () => {
    expect(formatUkDate(new Date(2026, 2, 9))).toBe("09/03/2026");
  });
});

describe("paste truncation", () => {
  it("keeps short pastes and truncates long ones", () => {
    expect(truncatePaste("short", 100).truncated).toBeNull();
    const r = truncatePaste("x".repeat(31_000), 30_000);
    expect(r.text.length).toBe(30_000);
    expect(r.truncated).toEqual({ originalChars: 31_000, keptChars: 30_000 });
  });
});
