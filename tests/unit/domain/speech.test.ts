import { describe, expect, it } from "vitest";
import { pickVoice, type VoiceLike } from "@/lib/speech";

function voice(name: string, lang: string, localService = true, isDefault = false): VoiceLike {
  return { name, lang, localService, default: isDefault };
}

describe("pickVoice", () => {
  it("prefers Mainland Mandarin for Chinese", () => {
    const voices = [voice("Taiwan", "zh-TW"), voice("Mainland", "zh-CN"), voice("HK", "zh-HK")];
    expect(pickVoice(voices, "zh")?.name).toBe("Mainland");
  });

  it("falls back to another Chinese variant", () => {
    expect(pickVoice([voice("Taiwan", "zh_TW")], "zh")?.name).toBe("Taiwan");
  });

  it("never picks a cloud voice", () => {
    expect(pickVoice([voice("Cloud", "ja-JP", false)], "ja")).toBeUndefined();
  });

  it("does not mistake one language for another", () => {
    expect(pickVoice([voice("Japanese", "ja-JP")], "ko")).toBeUndefined();
    expect(pickVoice([voice("Korean", "ko-KR")], "ko")?.name).toBe("Korean");
  });

  it("takes the device default among equal matches", () => {
    const voices = [voice("A", "ja-JP"), voice("B", "ja-JP", true, true)];
    expect(pickVoice(voices, "ja")?.name).toBe("B");
  });
});
