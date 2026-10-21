import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsvRows, readCsv } from "@/domain/csv";
import {
  labelFromMeaning,
  readLegacyCsv,
  splitCollocations,
  splitTags,
} from "@/domain/legacy-csv";

const fixture = (name: string) =>
  readFileSync(new URL(`../../fixtures/legacy-import/${name}`, import.meta.url), "utf8");

describe("parseCsvRows", () => {
  it("keeps commas, doubled quotes and line breaks inside quoted fields", () => {
    expect(parseCsvRows('a,"b, c","say ""hi""","one\ntwo"\r\nx,y,z,w')).toEqual([
      ["a", "b, c", 'say "hi"', "one\ntwo"],
      ["x", "y", "z", "w"],
    ]);
  });

  it("drops a byte order mark and keeps empty fields", () => {
    expect(parseCsvRows("﻿a,,c\n")).toEqual([["a", "", "c"]]);
  });

  it("treats a lone CR as a line break", () => {
    expect(parseCsvRows("a\rb")).toEqual([["a"], ["b"]]);
  });
});

describe("readCsv", () => {
  it("detects semicolon and tab delimiters from the header", () => {
    expect(readCsv("a;b;c\n1;2;3").delimiter).toBe(";");
    expect(readCsv("a\tb\n1\t2").delimiter).toBe("\t");
    expect(readCsv("a,b\n1,2").delimiter).toBe(",");
  });
});

describe("helpers", () => {
  it("splits collocations on both slash and ideographic comma", () => {
    expect(splitCollocations("解决问题/解决困难")).toEqual(["解决问题", "解决困难"]);
    expect(splitCollocations("提供服务、提供方案")).toEqual(["提供服务", "提供方案"]);
    expect(splitCollocations(" a / a 、b ")).toEqual(["a", "b"]);
  });

  it("splits tags on commas and semicolons", () => {
    expect(splitTags("General, Business")).toEqual(["General", "Business"]);
    expect(splitTags("School; Daily")).toEqual(["School", "Daily"]);
  });

  it("labels a concept with the first sense of its meaning", () => {
    expect(labelFromMeaning("to solve; resolve", "解决")).toBe("to solve");
    expect(labelFromMeaning("", "解决")).toBe("解决");
  });
});

describe("readLegacyCsv on a 17-column file", () => {
  // Invented rows with the same edge cases as the real file (legacy-csv/SHAPE.md),
  // which stays out of the repository.
  const reading = readLegacyCsv(fixture("seventeen-columns.csv"));

  it("reads every row with no problems", () => {
    expect(reading.problems).toEqual([]);
    expect(reading.rows).toHaveLength(6);
    expect(reading.unknownColumns).toEqual([]);
  });

  it("maps one row to a concept with up to three entries", () => {
    const first = reading.rows[0]!;
    expect(first.label).toBe("to study");
    expect(first.zh).toEqual({
      writtenForm: "学习",
      reading: "xuéxí",
      meaning: "to study; to learn",
      notes: "Takes a subject as object.",
    });
    expect(first.ja?.writtenForm).toBe("学習する");
    expect(first.ko?.reading).toBe("hakseup-hada");
    expect(first.tags).toEqual(["School", "Daily"]);
    expect(first.status).toBe("learning");
    expect(first.collocations).toEqual(["学习中文", "学习方法"]);
    expect(first.conceptNotes).toBe("Same root in all three.");
  });

  it("converts numbered pinyin and keeps the raw value (D-012)", () => {
    const library = reading.rows.find((row) => row.zh.writtenForm === "图书馆")!;
    expect(library.zh.reading).toBe("tú shū guǎn");
    expect(library.legacyFields.Pinyin).toBe("tu2 shu1 gua3n");
  });

  it("keeps unmapped columns as legacy fields and repairs nothing (D-014)", () => {
    const like = reading.rows.find((row) => row.zh.writtenForm === "喜欢")!;
    expect(like.legacyFields["Part of Speech"]).toBe("Verb");
    expect(like.legacyFields["Register / Tone"]).toBe("Casual");
    expect(like.legacyFields["Difficulty Rating (1-5)"]).toBe("1");
    // The Kangxi radical stays as written.
    expect(like.collocations[1]).toBe("喜欢\u2F3C情");
    expect(like.status).toBe("mastered");
  });

  it("splits collocations written with the ideographic comma", () => {
    const prepare = reading.rows.find((row) => row.zh.writtenForm === "准备")!;
    expect(prepare.collocations).toEqual(["准备工作", "准备材料"]);
    expect(prepare.status).toBe("familiar");
  });

  it("leaves out the Korean entry when the row has none", () => {
    const library = reading.rows.find((row) => row.zh.writtenForm === "图书馆")!;
    expect(library.ja?.writtenForm).toBe("図書館");
    expect(library.ko).toBeUndefined();
    expect(library.example).toBeUndefined();
  });

  it("keeps a quoted meaning that contains commas whole", () => {
    const only = reading.rows.find((row) => row.zh.writtenForm === "而已")!;
    expect(only.zh.meaning).toBe("a particle meaning (only, merely, nothing more)");
  });
});

describe("readLegacyCsv on difficult rows (LEXI-011)", () => {
  const reading = readLegacyCsv(fixture("difficult-rows.csv"));

  it("reads a semicolon file with a byte order mark", () => {
    expect(reading.rows.map((row) => row.zh.writtenForm)).toEqual(["学习", "你好", "你好", "朋友"]);
  });

  it("keeps line breaks inside a quoted example", () => {
    expect(reading.rows[0]!.example).toEqual({
      text: "我每天学习中文。\n周末也学习。",
      translation: "I study Chinese every day.\nWeekends too.",
    });
  });

  it("reports a short row and an empty word instead of guessing", () => {
    expect(reading.problems).toEqual([
      { line: 4, message: expect.stringMatching(/5 fields where the header has 18/) },
      { line: 5, message: expect.stringMatching(/汉字 column is empty/) },
    ]);
  });

  it("keeps unknown columns", () => {
    expect(reading.unknownColumns).toEqual(["Source Book"]);
    expect(reading.rows[0]!.legacyFields["Source Book"]).toBe("HSK 1");
  });

  it("keeps a review status it does not know, and starts the word new", () => {
    const friend = reading.rows.find((row) => row.zh.writtenForm === "朋友")!;
    expect(friend.status).toBe("new");
    expect(friend.legacyFields["Review Status"]).toBe("Someday");
  });

  it("refuses a file with no 汉字 column", () => {
    const result = readLegacyCsv("word,meaning\n茶,tea");
    expect(result.rows).toEqual([]);
    expect(result.problems[0]!.message).toMatch(/no "汉字" column/);
  });
});
