import { describe, expect, it } from "vitest";
import { formatPinyin, loadPinyin } from "@/lib/generated-pinyin";

describe("generated pinyin", () => {
  it("writes a word's syllables together", async () => {
    const module = await loadPinyin();
    expect(formatPinyin(module, "特性", "word")).toBe("tèxìng");
  });

  it("reads a sentence a syllable at a time with Western punctuation and a capital", async () => {
    const module = await loadPinyin();
    expect(formatPinyin(module, "这个软件有很多功能。", "sentence")).toBe("Zhè ge ruǎn jiàn yǒu hěn duō gōng néng.");
    expect(formatPinyin(module, "他走了，我还没走！", "sentence")).toBe("Tā zǒu le, wǒ hái méi zǒu!");
  });

  it("picks the reading a character has in its word", async () => {
    const module = await loadPinyin();
    expect(formatPinyin(module, "银行", "word")).toBe("yínháng");
    expect(formatPinyin(module, "行人", "word")).toBe("xíngrén");
  });
});
