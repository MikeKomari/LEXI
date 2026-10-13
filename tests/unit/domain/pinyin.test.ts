import { describe, expect, it } from "vitest";
import { hasNumberedTones, normalizePinyin, numberedToDiacritics } from "@/domain/pinyin";

describe("numberedToDiacritics", () => {
  it("converts the tone number placed after the vowel", () => {
    expect(numberedToDiacritics("a1n jia3n")).toBe("ān jiǎn");
  });

  it("converts the tone number placed at the end of the syllable", () => {
    expect(numberedToDiacritics("an1 jian3")).toBe("ān jiǎn");
  });

  it("converts a syllable ending in a vowel", () => {
    expect(numberedToDiacritics("ba4 le")).toBe("bà le");
    expect(numberedToDiacritics("ni3 hao3")).toBe("nǐ hǎo");
  });

  it("marks a before o and e", () => {
    expect(numberedToDiacritics("hao3")).toBe("hǎo");
    expect(numberedToDiacritics("xue2")).toBe("xué");
  });

  it("marks the last vowel when there is no a, o or e", () => {
    expect(numberedToDiacritics("liu2")).toBe("liú");
    expect(numberedToDiacritics("gui4")).toBe("guì");
  });

  it("treats tone 5 as neutral", () => {
    expect(numberedToDiacritics("de5")).toBe("de");
    expect(numberedToDiacritics("ma5")).toBe("ma");
  });

  it("converts the u: and v spellings of ü", () => {
    expect(numberedToDiacritics("nu:3")).toBe("nǚ");
    expect(numberedToDiacritics("lv4")).toBe("lǜ");
    expect(numberedToDiacritics("lu:4")).toBe("lǜ");
  });

  it("leaves text that has no tone number alone", () => {
    expect(numberedToDiacritics("jiějué")).toBe("jiějué");
    expect(numberedToDiacritics("Bèifèn")).toBe("Bèifèn");
    expect(numberedToDiacritics("le")).toBe("le");
  });

  it("preserves the spacing between syllables", () => {
    expect(numberedToDiacritics("wo3 men5")).toBe("wǒ men");
  });
});

describe("hasNumberedTones", () => {
  it("detects numbered pinyin", () => {
    expect(hasNumberedTones("a1n jia3n")).toBe(true);
    expect(hasNumberedTones("ba4 le")).toBe(true);
  });

  it("does not fire on diacritic pinyin", () => {
    expect(hasNumberedTones("jiějué")).toBe(false);
    expect(hasNumberedTones("Bèifèn")).toBe(false);
  });
});

describe("normalizePinyin", () => {
  it("reports when it converted a value", () => {
    const result = normalizePinyin("ba4 le");
    expect(result.converted).toBe(true);
    expect(result.value).toBe("bà le");
    expect(result.raw).toBe("ba4 le");
  });

  it("reports when it changed nothing", () => {
    const result = normalizePinyin("jiějué");
    expect(result.converted).toBe(false);
    expect(result.value).toBe("jiějué");
  });

  it("collapses repeated whitespace and trims", () => {
    expect(normalizePinyin("  tí  gōng ").value).toBe("tí gōng");
  });
});
