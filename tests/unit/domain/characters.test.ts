import { describe, expect, it } from "vitest";
import { buildCharacterIndex, characterLinksFor, hanCharacters } from "@/domain/characters";
import type { LanguageEntry } from "@/domain/entities";
import type { LanguageCode } from "@/domain/language";

const AT = "2026-10-14T10:00:00.000Z";

function entry(conceptId: string, language: LanguageCode, writtenForm: string, archived = false): LanguageEntry {
  return {
    id: `${conceptId}-${language}`,
    conceptId,
    language,
    writtenForm,
    reading: "",
    meaning: "",
    notes: "",
    createdAt: AT,
    updatedAt: AT,
    ...(archived ? { archivedAt: AT } : {}),
  };
}

describe("Han characters", () => {
  it("keeps Han characters only, once each", () => {
    expect(hanCharacters("学生学习")).toEqual(["学", "生", "习"]);
    expect(hanCharacters("お茶")).toEqual(["茶"]);
    expect(hanCharacters("학생")).toEqual([]);
  });
});

describe("character links", () => {
  const entries = [
    entry("study", "zh", "学习"),
    entry("study", "ja", "学習"),
    entry("student", "zh", "学生"),
    entry("student", "ko", "학생"),
    entry("school", "zh", "学校"),
    entry("life", "zh", "生活"),
    entry("tea", "zh", "茶"),
    entry("gone", "zh", "学期", true),
  ];

  it("links concepts that share a character, most shared first", () => {
    const links = characterLinksFor(buildCharacterIndex(entries), "student");
    expect(links.map((link) => link.conceptId).sort()).toEqual(["life", "school", "study"]);
    expect(links.find((link) => link.conceptId === "life")?.shared).toEqual(["生"]);
    expect(links.find((link) => link.conceptId === "study")?.forms).toEqual(["学习", "学習"]);
  });

  it("ignores archived entries and Korean spelling", () => {
    const links = characterLinksFor(buildCharacterIndex(entries), "study");
    expect(links.map((link) => link.conceptId)).not.toContain("gone");
    expect(links.map((link) => link.conceptId).sort()).toEqual(["school", "student"]);
  });

  it("skips characters that nearly everything shares", () => {
    const crowded = [
      entry("target", "zh", "人口"),
      ...Array.from({ length: 5 }, (_, index) => entry(`p${index}`, "zh", `人${index}`)),
      entry("mouth", "zh", "口语"),
    ];
    const links = characterLinksFor(buildCharacterIndex(crowded), "target", { maxOwners: 3 });
    expect(links.map((link) => link.conceptId)).toEqual(["mouth"]);
  });

  it("returns nothing for a concept with no Han characters", () => {
    expect(characterLinksFor(buildCharacterIndex(entries), "nobody")).toEqual([]);
  });
});
