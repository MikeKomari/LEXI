import { describe, expect, it } from "vitest";
import { isChineseWord, isCjkWord, splitPastedWords } from "@/domain/pasted-words";

describe("pasted word lists", () => {
  it("splits a typical HSK list into its tokens, once each", () => {
    const text = "1. 爱情 àiqíng love\n2. 安排 ānpái (to) arrange\n3、爱情；安全【形】";
    expect(splitPastedWords(text)).toEqual(["1", "爱情", "àiqíng", "love", "2", "安排", "ānpái", "to", "arrange", "3", "安全", "形"]);
  });

  it("splits on commas, tabs and full-width punctuation", () => {
    expect(splitPastedWords("茶，水、饭\t面;  米")).toEqual(["茶", "水", "饭", "面", "米"]);
  });

  it("returns nothing for blank text", () => {
    expect(splitPastedWords("  \n\t ")).toEqual([]);
  });

  it("recognises Chinese, Japanese and Korean script only", () => {
    expect(isCjkWord("爱情")).toBe(true);
    expect(isCjkWord("たべる")).toBe(true);
    expect(isCjkWord("カタカナ")).toBe(true);
    expect(isCjkWord("사랑")).toBe(true);
    expect(isCjkWord("àiqíng")).toBe(false);
    expect(isCjkWord("42")).toBe(false);
  });

  it("accepts only Han words as Chinese captures", () => {
    expect(isChineseWord("爱情")).toBe(true);
    expect(isChineseWord("食べる")).toBe(false);
    expect(isChineseWord("사랑")).toBe(false);
    expect(isChineseWord("love")).toBe(false);
  });
});
