// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SpeakButton } from "@/components/ui/SpeakButton";

type Utterance = { text: string; voice?: unknown; lang?: string; rate?: number };

function installSpeech(voices: { name: string; lang: string; localService: boolean; default: boolean }[]) {
  const spoken: Utterance[] = [];
  const synth = {
    getVoices: () => voices,
    speak: vi.fn((utterance: Utterance) => spoken.push(utterance)),
    cancel: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  Object.defineProperty(window, "SpeechSynthesisUtterance", {
    value: class {
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    },
    configurable: true,
  });
  return spoken;
}

afterEach(() => {
  cleanup();
  delete (window as { speechSynthesis?: unknown }).speechSynthesis;
  delete (window as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
});

describe("SpeakButton", () => {
  it("speaks the word with an on-device voice", async () => {
    const spoken = installSpeech([{ name: "Tingting", lang: "zh-CN", localService: true, default: false }]);
    render(<SpeakButton text="茶" language="zh" />);

    await userEvent.setup().click(screen.getByRole("button", { name: "Pronounce 茶 in Chinese" }));
    expect(spoken).toHaveLength(1);
    expect(spoken[0]).toMatchObject({ text: "茶", lang: "zh-CN" });
  });

  it("is hidden when the device has no voice for the language", () => {
    installSpeech([{ name: "Kyoko", lang: "ja-JP", localService: true, default: false }]);
    render(<SpeakButton text="차" language="ko" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("is hidden where speech is not supported", () => {
    render(<SpeakButton text="茶" language="zh" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
