import { describe, expect, it } from "vitest";
import { clozeFor } from "@/domain/cloze";

describe("clozeFor", () => {
  it("blanks a Chinese word where it appears", () => {
    expect(clozeFor("我们需要解决这个问题。", "解决", "zh")).toEqual({
      before: "我们需要",
      hidden: "解决",
      after: "这个问题。",
    });
  });

  it("finds a conjugated Japanese verb by its stem", () => {
    expect(clozeFor("毎日日本語を学習しています。", "学習する", "ja")?.hidden).toBe("学習");
  });

  it("finds a conjugated Korean verb by its stem", () => {
    expect(clozeFor("이 문제를 해결해야 해요.", "해결하다", "ko")?.hidden).toBe("해결");
    expect(clozeFor("정말 기뻐요.", "기쁘다", "ko")).toBeUndefined();
  });

  it("returns undefined when the word is not in the sentence", () => {
    expect(clozeFor("我喜欢喝茶。", "咖啡", "zh")).toBeUndefined();
  });
});
