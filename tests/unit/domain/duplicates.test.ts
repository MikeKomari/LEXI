import { describe, expect, it } from "vitest";
import { findSharedForms } from "@/domain/duplicates";
import type { LanguageEntry } from "@/domain/entities";

const AT = "2026-10-21T09:00:00.000Z";

function entry(id: string, conceptId: string, language: LanguageEntry["language"], writtenForm: string): LanguageEntry {
  return { id, conceptId, language, writtenForm, reading: "", meaning: "", notes: "", createdAt: AT, updatedAt: AT };
}

describe("finding shared written forms", () => {
  it("pairs words with the same form in the same language, ignoring spaces around it", () => {
    const shared = findSharedForms([
      entry("e1", "a", "zh", "学生"),
      entry("e2", "b", "zh", " 学生 "),
      entry("e3", "c", "zh", "茶"),
    ]);
    expect([...shared.keys()].sort()).toEqual(["a", "b"]);
    expect(shared.get("a")).toEqual({ forms: [{ language: "zh", writtenForm: "学生" }], others: new Set(["b"]) });
  });

  it("does not pair the same characters in different languages", () => {
    // 学生 is written the same in Chinese and Japanese, but that is the one word in two languages.
    expect(findSharedForms([entry("e1", "a", "zh", "学生"), entry("e2", "b", "ja", "学生")]).size).toBe(0);
  });

  it("collects every word that shares a form, and every form a word shares", () => {
    const shared = findSharedForms([
      entry("e1", "a", "zh", "学生"),
      entry("e2", "b", "zh", "学生"),
      entry("e3", "c", "zh", "学生"),
      entry("e4", "a", "ja", "学生"),
      entry("e5", "b", "ja", "学生"),
    ]);
    expect(shared.get("a")?.others).toEqual(new Set(["b", "c"]));
    expect(shared.get("b")?.forms).toHaveLength(2);
    expect(shared.get("c")?.forms).toEqual([{ language: "zh", writtenForm: "学生" }]);
  });
});
