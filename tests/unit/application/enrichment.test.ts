import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LexiDatabase } from "@/application/repositories";
import { createCaptureItem, listCaptureItems } from "@/application/capture";
import {
  applyEnrichment,
  buildEnrichmentPrompt,
  isEnrichable,
  summarizeEnrichment,
} from "@/application/enrichment";
import {
  ENRICHMENT_FORMAT,
  ENRICHMENT_VERSION,
  parseEnrichmentResponse,
} from "@/domain/enrichment";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

let databaseName: string;
let db: LexiDatabase;

const CLOCK = () => new Date("2026-10-12T09:00:00.000Z");
let counter = 0;
const ids = () => `uuid-${++counter}`;

beforeEach(async () => {
  counter = 0;
  databaseName = `lexi-enrich-${crypto.randomUUID()}`;
  db = await openLexiDatabase({ name: databaseName });
});

afterEach(async () => {
  db.close();
  await deleteLexiDatabase(databaseName);
});

async function seedCaptures(texts: readonly string[]) {
  const created = [];
  for (const text of texts) {
    const result = await createCaptureItem(db, { sourceText: text }, { clock: CLOCK, idSource: ids });
    if (!result.ok) throw new Error("fixture capture failed");
    created.push(result.value);
  }
  return created;
}

function responseFor(
  captureIds: readonly string[],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    format: ENRICHMENT_FORMAT,
    schemaVersion: ENRICHMENT_VERSION,
    results: captureIds.map((captureId) => ({
      captureId,
      label: "air conditioner",
      entries: [
        { language: "zh", writtenForm: "空调", reading: "kōngtiáo", meaning: "air conditioner" },
      ],
      ...overrides,
    })),
  };
}

describe("building the enrichment prompt", () => {
  it("is readable text, not a JSON payload", async () => {
    const captures = await seedCaptures(["空调", "排队"]);

    const result = await buildEnrichmentPrompt(
      db,
      captures.map((item) => item.id),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const text = result.value.text;
    expect(result.value.itemCount).toBe(2);
    expect(text.trimStart().startsWith("{")).toBe(false);
    expect(text).toMatch(/WORDS TO ENRICH \(2\)/);
    expect(text).toContain(captures[0]!.id);
    expect(text).toContain(captures[1]!.id);
    expect(text).toContain("空调");
    expect(text).toContain("排队");
  });

  it("asks for all three languages with their own pronunciation rules", async () => {
    const captures = await seedCaptures(["空调"]);
    const result = await buildEnrichmentPrompt(db, [captures[0]!.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const text = result.value.text;
    expect(text).toMatch(/zh, ja and ko/);
    expect(text).toMatch(/Japanese or Korean equivalent/);
    expect(text).toMatch(/kana/);
    expect(text).toMatch(/Revised Romanisation/);
    expect(text).toMatch(/tone marks/);
    expect(text).toMatch(/never bei4/);
  });

  it("asks for examples and typed relationships", async () => {
    const captures = await seedCaptures(["空调"]);
    const result = await buildEnrichmentPrompt(db, [captures[0]!.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const text = result.value.text;
    expect(text).toMatch(/at least one sentence for each language/i);
    expect(text).toMatch(/translation/);
    expect(text).toMatch(/collocation/);
    expect(text).toMatch(/targetWrittenForm/);
  });

  it("tells the model to flag uncertainty instead of guessing", async () => {
    const captures = await seedCaptures(["空调"]);
    const result = await buildEnrichmentPrompt(db, [captures[0]!.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const text = result.value.text;
    expect(text).toMatch(/uncertain/);
    expect(text).toMatch(/Never invent a meaning/i);
    expect(text).toMatch(/Leaving one out is better than inventing one/i);
  });

  it("keeps the JSON format in the response instructions only", async () => {
    const captures = await seedCaptures(["空调"]);
    const result = await buildEnrichmentPrompt(db, [captures[0]!.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const text = result.value.text;
    expect(text).toMatch(/HOW TO REPLY/);
    expect(text).toContain(ENRICHMENT_FORMAT);
    expect(text).toMatch(/schemaVersion/);
    const beforeWords = text.slice(0, text.indexOf("WORDS TO ENRICH"));
    expect(beforeWords).not.toMatch(/"results":/);
  });

  it("skips archived captures", async () => {
    const captures = await seedCaptures(["空调", "排队"]);
    await db.run((stores) => stores.captureItems.archive(captures[0]!.id, "2026-10-12T10:00:00.000Z"));

    const result = await buildEnrichmentPrompt(
      db,
      captures.map((item) => item.id),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.itemCount).toBe(1);
    expect(result.value.captureIds).toEqual([captures[1]!.id]);
  });

  it("refuses when there is nothing to enrich", async () => {
    const result = await buildEnrichmentPrompt(db, ["cap_missing"]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-001");
    }
  });
});

describe("validating the pasted response", () => {
  async function knownIds() {
    const captures = await seedCaptures(["空调"]);
    return new Set(captures.map((item) => item.id));
  }

  it("accepts a well formed response", async () => {
    const captures = await seedCaptures(["空调"]);
    const known = new Set(captures.map((item) => item.id));
    const result = parseEnrichmentResponse(responseFor([captures[0]!.id]), known);
    expect(result.ok).toBe(true);
  });

  it("rejects an unsupported schema version", async () => {
    const known = await knownIds();
    const raw = { ...responseFor([...known]), schemaVersion: 99 };
    const result = parseEnrichmentResponse(raw, known);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-002");
    }
  });

  it("rejects the wrong format", async () => {
    const known = await knownIds();
    const raw = { ...responseFor([...known]), format: "something-else" };
    const result = parseEnrichmentResponse(raw, known);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-001");
    }
  });

  it("rejects a duplicate captureId", async () => {
    const captures = await seedCaptures(["空调"]);
    const id = captures[0]!.id;
    const raw = {
      format: ENRICHMENT_FORMAT,
      schemaVersion: ENRICHMENT_VERSION,
      results: [
        { captureId: id, entries: [{ language: "zh", writtenForm: "空调", reading: "", meaning: "" }] },
        { captureId: id, entries: [{ language: "zh", writtenForm: "空调", reading: "", meaning: "" }] },
      ],
    };
    const result = parseEnrichmentResponse(raw, new Set([id]));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.message.includes("Duplicate"))).toBe(true);
    }
  });

  it("rejects a captureId that was not supplied", async () => {
    const known = await knownIds();
    const raw = responseFor(["cap_invented"]);
    const result = parseEnrichmentResponse(raw, known);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-REF-001");
    }
  });

  it("rejects an unsupported language code", async () => {
    const captures = await seedCaptures(["空调"]);
    const raw = responseFor([captures[0]!.id], {
      entries: [{ language: "en", writtenForm: "aircon", reading: "", meaning: "" }],
    });
    const result = parseEnrichmentResponse(raw, new Set([captures[0]!.id]));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-001");
    }
  });

  it("rejects an unknown relationship type", async () => {
    const captures = await seedCaptures(["空调"]);
    const raw = responseFor([captures[0]!.id], {
      relationships: [{ type: "homophone", targetWrittenForm: "空气" }],
    });
    const result = parseEnrichmentResponse(raw, new Set([captures[0]!.id]));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.message.includes("relationship"))).toBe(true);
    }
  });

  it("rejects an example with no matching language entry", async () => {
    const captures = await seedCaptures(["空调"]);
    const raw = responseFor([captures[0]!.id], {
      examples: [{ language: "ko", text: "에어컨" }],
    });
    const result = parseEnrichmentResponse(raw, new Set([captures[0]!.id]));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-REF-001");
    }
  });

  it("rejects a result with no entries", async () => {
    const captures = await seedCaptures(["空调"]);
    const raw = responseFor([captures[0]!.id], { entries: [] });
    const result = parseEnrichmentResponse(raw, new Set([captures[0]!.id]));
    expect(result.ok).toBe(false);
  });

  it("rejects an empty results array", async () => {
    const result = parseEnrichmentResponse(
      { format: ENRICHMENT_FORMAT, schemaVersion: ENRICHMENT_VERSION, results: [] },
      new Set(),
    );
    expect(result.ok).toBe(false);
  });
});

describe("tolerating how models actually reply", () => {
  it("accepts null in every optional field", async () => {
    const captures = await seedCaptures(["空调"]);
    const known = new Set([captures[0]!.id]);
    const raw = responseFor([captures[0]!.id], {
      label: null,
      tags: null,
      uncertain: null,
      relationships: null,
      examples: [
        { language: "zh", text: "空调坏了。", translation: null, notes: null },
        { language: "zh", text: "空调很吵。", translation: "The aircon is loud.", notes: null },
      ],
      entries: [
        { language: "zh", writtenForm: "空调", reading: "kōngtiáo", meaning: null, notes: null },
      ],
    });

    const result = parseEnrichmentResponse(raw, known);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const parsed = result.value.results[0]!;
    expect(parsed.examples?.[0]?.notes).toBeUndefined();
    expect(parsed.examples?.[0]?.translation).toBeUndefined();
    expect(parsed.entries[0]?.notes).toBeUndefined();
  });

  it("reads a null optional field as absent, never as the text null", async () => {
    const captures = await seedCaptures(["空调"]);
    const known = new Set([captures[0]!.id]);
    const raw = responseFor([captures[0]!.id], {
      examples: [{ language: "zh", text: "空调坏了。", translation: null, notes: null }],
    });

    const result = await parseEnrichmentResponse(raw, known);
    if (!result.ok) return;
    expect(result.value.results[0]?.examples?.[0]?.notes).not.toBe("null");
  });

  it("still requires the fields that carry meaning", async () => {
    const captures = await seedCaptures(["空调"]);
    const known = new Set([captures[0]!.id]);

    const emptyWrittenForm = responseFor([captures[0]!.id], {
      entries: [{ language: "zh", writtenForm: null, reading: "kōngtiáo", meaning: "aircon" }],
    });
    const emptyExampleText = responseFor([captures[0]!.id], {
      examples: [{ language: "zh", text: null, translation: "It broke." }],
    });

    const first = parseEnrichmentResponse(emptyWrittenForm, known);
    const second = parseEnrichmentResponse(emptyExampleText, known);

    expect(first.ok).toBe(false);
    expect(second.ok).toBe(false);
    if (!first.ok) {
      expect(first.issues.some((entry) => entry.message === "Required")).toBe(true);
    }
  });

  it("accepts an empty string where a model has nothing to add", async () => {
    const captures = await seedCaptures(["空调"]);
    const known = new Set([captures[0]!.id]);
    const raw = responseFor([captures[0]!.id], {
      examples: [{ language: "zh", text: "空调坏了。", translation: "", notes: "" }],
    });

    expect(parseEnrichmentResponse(raw, known).ok).toBe(true);
  });

  it("accepts a batch where every example has a null notes field", async () => {
    // Regression: a model that writes "notes": null on each example produced one
    // LEXI-JSON-001 per example and rejected the entire batch, so nothing could be
    // applied. The field carries no information either way, so it must not be fatal.
    const words = ["空调", "排队", "提高"];
    const captures = await seedCaptures(words);
    const known = new Set(captures.map((item) => item.id));

    const raw = {
      format: ENRICHMENT_FORMAT,
      schemaVersion: ENRICHMENT_VERSION,
      results: captures.map((capture, index) => ({
        captureId: capture.id,
        label: `word ${index}`,
        entries: [
          {
            language: "zh",
            writtenForm: words[index],
            reading: null,
            meaning: null,
            notes: null,
          },
        ],
        examples: [0, 1, 2].map((n) => ({
          language: "zh",
          text: `例句 ${n}`,
          translation: null,
          notes: null,
        })),
      })),
    };

    const result = parseEnrichmentResponse(raw, known);
    if (!result.ok) {
      throw new Error(result.issues.map((entry) => `${entry.path}: ${entry.message}`).join("; "));
    }
    expect(result.value.results).toHaveLength(3);
    expect(result.value.results.flatMap((item) => item.examples ?? [])).toHaveLength(9);
  });
});

describe("summarising a response", () => {
  it("counts entries per language and collects the uncertain notes", async () => {
    const captures = await seedCaptures(["空调"]);
    const known = new Set(captures.map((item) => item.id));
    const raw = responseFor([captures[0]!.id], {
      entries: [
        { language: "zh", writtenForm: "空调", reading: "kōngtiáo", meaning: "air conditioner" },
        { language: "ja", writtenForm: "エアコン", reading: "えあこん", meaning: "air conditioner" },
      ],
      examples: [{ language: "zh", text: "空调坏了。", translation: "The air conditioner is broken." }],
      relationships: [{ type: "related", targetWrittenForm: "空气" }],
      uncertain: ["Korean equivalent unclear"],
    });

    const parsed = parseEnrichmentResponse(raw, known);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const preview = summarizeEnrichment(parsed.value, known);
    expect(preview.entryCount).toBe(2);
    expect(preview.byLanguage.zh).toBe(1);
    expect(preview.byLanguage.ja).toBe(1);
    expect(preview.byLanguage.ko).toBe(0);
    expect(preview.exampleCount).toBe(1);
    expect(preview.relationshipCount).toBe(1);
    expect(preview.uncertain[0]).toContain("Korean equivalent unclear");
    expect(preview.labels).toContain("空气");
  });
});

describe("applying a response", () => {
  it("writes concepts, entries, examples, relationships and review states", async () => {
    const captures = await seedCaptures(["空调"]);
    const id = captures[0]!.id;
    const parsed = parseEnrichmentResponse(
      responseFor([id], {
        entries: [
          { language: "zh", writtenForm: "空调", reading: "kōngtiáo", meaning: "air conditioner" },
          { language: "ja", writtenForm: "エアコン", reading: "えあこん", meaning: "air conditioner" },
        ],
        examples: [
          { language: "zh", text: "空调坏了。", translation: "The air conditioner is broken." },
          { language: "zh", text: "开空调吧。", translation: "Let us turn on the air conditioner." },
        ],
        relationships: [{ type: "related", targetWrittenForm: "空气" }],
      }),
      new Set([id]),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const applied = await applyEnrichment(db, parsed.value, { clock: CLOCK, idSource: ids });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    expect(applied.value.concepts).toBe(2);
    expect(applied.value.entries).toBe(2);
    expect(applied.value.examples).toBe(2);
    expect(applied.value.relationships).toBe(1);
    expect(applied.value.reviewStates).toBe(2);
    expect(applied.value.capturesConverted).toBe(1);

    const stored = await db.run((stores) => stores.languageEntries.all());
    expect(stored).toHaveLength(2);
    expect(stored.map((entry) => entry.language).sort()).toEqual(["ja", "zh"]);

    const examples = await db.run((stores) => stores.examples.all());
    expect(examples.map((example) => example.position).sort()).toEqual([0, 1]);
    expect(new Set(examples.map((example) => example.languageEntryId)).size).toBe(1);

    const states = await db.run((stores) => stores.reviewStates.all());
    expect(states).toHaveLength(2);
    expect(states.every((state) => state.status === "new")).toBe(true);

    const relationships = await db.run((stores) => stores.relationships.all());
    expect(relationships).toHaveLength(1);
    expect(relationships[0]?.type).toBe("related");
    expect(relationships[0]?.direction).toBe("symmetric");
  });

  it("marks the capture as converted so it stops appearing in batches", async () => {
    const captures = await seedCaptures(["空调"]);
    const id = captures[0]!.id;
    const parsed = parseEnrichmentResponse(responseFor([id]), new Set([id]));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    await applyEnrichment(db, parsed.value, { clock: CLOCK, idSource: ids });

    const remaining = await listCaptureItems(db, { includeArchived: true });
    expect(remaining[0]?.status).toBe("converted");
    expect(remaining.filter(isEnrichable)).toHaveLength(0);

    const promptAgain = await buildEnrichmentPrompt(db, [id]);
    expect(promptAgain.ok).toBe(false);
  });

  it("reuses an existing concept instead of creating a duplicate", async () => {
    const captures = await seedCaptures(["空调"]);
    const id = captures[0]!.id;
    const first = parseEnrichmentResponse(responseFor([id]), new Set([id]));
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const appliedFirst = await applyEnrichment(db, first.value, { clock: CLOCK, idSource: ids });
    expect(appliedFirst.ok).toBe(true);
    if (!appliedFirst.ok) return;

    const second = await seedCaptures(["空调"]);
    const parsedSecond = parseEnrichmentResponse(responseFor([second[0]!.id]), new Set([second[0]!.id]));
    expect(parsedSecond.ok).toBe(true);
    if (!parsedSecond.ok) return;

    const appliedSecond = await applyEnrichment(db, parsedSecond.value, {
      clock: CLOCK,
      idSource: ids,
    });
    expect(appliedSecond.ok).toBe(true);
    if (!appliedSecond.ok) return;

    expect(appliedSecond.value.concepts).toBe(0);
    const concepts = await db.run((stores) => stores.concepts.all());
    expect(concepts).toHaveLength(1);
  });

  it("writes nothing when one result is broken", async () => {
    const captures = await seedCaptures(["空调"]);
    const known = new Set(captures.map((item) => item.id));
    const parsed = parseEnrichmentResponse(responseFor([captures[0]!.id]), known);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const broken = {
      ...parsed.value,
      results: [
        ...parsed.value.results,
        {
          captureId: "cap_missing",
          entries: [{ language: "zh" as const, writtenForm: "无", reading: "", meaning: "" }],
        },
      ],
    };

    const applied = await applyEnrichment(db, broken, { clock: CLOCK, idSource: ids });
    expect(applied.ok).toBe(false);
    if (!applied.ok) {
      expect(applied.issues[0]?.code).toBe("LEXI-REF-001");
    }

    expect(await db.run((stores) => stores.concepts.all())).toHaveLength(0);
    expect(await db.run((stores) => stores.languageEntries.all())).toHaveLength(0);
    expect(await db.run((stores) => stores.reviewStates.all())).toHaveLength(0);

    const stillEnrichable = await listCaptureItems(db, { includeArchived: true });
    expect(stillEnrichable[0]?.status).toBe("captured");
  });

  it("does not create a relationship from a concept to itself", async () => {
    const captures = await seedCaptures(["空调"]);
    const id = captures[0]!.id;
    const parsed = parseEnrichmentResponse(
      responseFor([id], {
        relationships: [{ type: "related", targetWrittenForm: "空调" }],
      }),
      new Set([id]),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const applied = await applyEnrichment(db, parsed.value, { clock: CLOCK, idSource: ids });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.value.relationships).toBe(0);
    expect(await db.run((stores) => stores.relationships.all())).toHaveLength(0);
  });
});

describe("linking across batches", () => {
  async function enrich(text: string, result: Record<string, unknown>) {
    const [capture] = await seedCaptures([text]);
    const id = capture!.id;
    const parsed = parseEnrichmentResponse(
      { format: ENRICHMENT_FORMAT, schemaVersion: ENRICHMENT_VERSION, results: [{ captureId: id, ...result }] },
      new Set([id]),
    );
    if (!parsed.ok) throw new Error(parsed.issues.map((entry) => entry.message).join("; "));
    const applied = await applyEnrichment(db, parsed.value, { clock: CLOCK, idSource: ids });
    if (!applied.ok) throw new Error(applied.issues.map((entry) => entry.message).join("; "));
    return applied.value;
  }

  it("turns an earlier link target into the real concept once that word is enriched", async () => {
    await enrich("空调", {
      label: "air conditioner",
      entries: [{ language: "zh", writtenForm: "空调", reading: "kōngtiáo", meaning: "air conditioner" }],
      relationships: [{ type: "related", targetWrittenForm: "空气" }],
    });

    const second = await enrich("空气", {
      label: "air",
      entries: [{ language: "zh", writtenForm: "空气", reading: "kōngqì", meaning: "air" }],
    });
    expect(second.concepts).toBe(0);

    const concepts = await db.run((stores) => stores.concepts.all());
    expect(concepts.map((concept) => concept.label).sort()).toEqual(["air", "air conditioner"]);

    const [relationship] = await db.run((stores) => stores.relationships.all());
    const air = concepts.find((concept) => concept.label === "air");
    expect(relationship?.targetConceptId).toBe(air?.id);
  });

  it("does not add a second entry in a language the concept already has", async () => {
    const entries = [{ language: "zh", writtenForm: "空调", reading: "kōngtiáo", meaning: "air conditioner" }];
    await enrich("空调", { label: "air conditioner", entries });
    const again = await enrich("空调", {
      label: "air conditioner",
      entries,
      examples: [{ language: "zh", text: "空调开着。", translation: "The AC is on." }],
    });

    expect(again.entries).toBe(0);
    expect(again.reviewStates).toBe(0);
    expect(again.examples).toBe(1);
    expect(await db.run((stores) => stores.languageEntries.all())).toHaveLength(1);
  });

  it("lists the words already stored so the AI can link to them", async () => {
    await enrich("空调", {
      label: "air conditioner",
      entries: [{ language: "zh", writtenForm: "空调", reading: "kōngtiáo", meaning: "air conditioner" }],
    });
    const [fresh] = await seedCaptures(["冰箱"]);
    const prompt = await buildEnrichmentPrompt(db, [fresh!.id]);
    expect(prompt.ok).toBe(true);
    if (!prompt.ok) return;
    expect(prompt.value.text).toContain("WORDS I ALREADY HAVE");
    expect(prompt.value.text).toContain("空调");
  });
});

describe("matching words to concepts", () => {
  async function enrich(text: string, result: Record<string, unknown>) {
    const [capture] = await seedCaptures([text]);
    const id = capture!.id;
    const parsed = parseEnrichmentResponse(
      { format: ENRICHMENT_FORMAT, schemaVersion: ENRICHMENT_VERSION, results: [{ captureId: id, ...result }] },
      new Set([id]),
    );
    if (!parsed.ok) throw new Error(parsed.issues.map((entry) => entry.message).join("; "));
    const applied = await applyEnrichment(db, parsed.value, { clock: CLOCK, idSource: ids });
    if (!applied.ok) throw new Error(applied.issues.map((entry) => entry.message).join("; "));
    return applied.value;
  }

  it("keeps two synonyms that share an English label apart", async () => {
    await enrich("知道", {
      label: "to know",
      entries: [{ language: "zh", writtenForm: "知道", reading: "zhīdào", meaning: "to know" }],
    });
    const second = await enrich("认识", {
      label: "to know",
      entries: [{ language: "zh", writtenForm: "认识", reading: "rènshi", meaning: "to know (a person)" }],
    });

    expect(second.entries).toBe(1);
    const forms = (await db.run((stores) => stores.languageEntries.all())).map((entry) => entry.writtenForm);
    expect(forms.sort()).toEqual(["知道", "认识"].sort());
    expect(await db.run((stores) => stores.concepts.all())).toHaveLength(2);
  });

  it("does not match a Japanese form against a different Chinese word", async () => {
    await enrich("丈夫", {
      label: "husband",
      entries: [{ language: "zh", writtenForm: "丈夫", reading: "zhàngfu", meaning: "husband" }],
    });
    await enrich("结实", {
      label: "sturdy",
      entries: [
        { language: "zh", writtenForm: "结实", reading: "jiēshi", meaning: "sturdy" },
        { language: "ja", writtenForm: "丈夫", reading: "じょうぶ", meaning: "sturdy" },
      ],
    });

    const concepts = await db.run((stores) => stores.concepts.all());
    const sturdy = concepts.find((concept) => concept.label === "sturdy");
    const entries = await db.run((stores) => stores.languageEntries.all());
    expect(entries.filter((entry) => entry.conceptId === sturdy?.id).map((entry) => entry.language).sort()).toEqual(["ja", "zh"]);
  });

  it("numbers examples after the ones already stored", async () => {
    const entries = [{ language: "zh", writtenForm: "空调", reading: "kōngtiáo", meaning: "air conditioner" }];
    await enrich("空调", { label: "air conditioner", entries, examples: [{ language: "zh", text: "一" }, { language: "zh", text: "二" }] });
    await enrich("空调", { label: "air conditioner", entries, examples: [{ language: "zh", text: "三" }] });
    const positions = (await db.run((stores) => stores.examples.all())).map((example) => example.position).sort();
    expect(positions).toEqual([0, 1, 2]);
  });

  it("keeps the pinyin of a Chinese example and ignores one sent for another language", async () => {
    const entries = [
      { language: "zh", writtenForm: "功能", reading: "gōngnéng", meaning: "function" },
      { language: "ja", writtenForm: "機能", reading: "きのう", meaning: "function" },
    ];
    await enrich("功能", {
      label: "function",
      entries,
      examples: [
        { language: "zh", text: "这个软件有很多功能。", reading: " Zhège ruǎnjiàn yǒu hěn duō gōngnéng. " },
        { language: "ja", text: "便利な機能です。", reading: "bogus" },
      ],
    });
    const examples = await db.run((stores) => stores.examples.all());
    const zh = examples.find((example) => example.text.startsWith("这个"));
    const ja = examples.find((example) => example.text.startsWith("便利"));
    expect(zh?.reading).toBe("Zhège ruǎnjiàn yǒu hěn duō gōngnéng.");
    expect(ja && "reading" in ja).toBe(false);
  });

  it("asks for the pinyin of Chinese example sentences", async () => {
    const captures = await seedCaptures(["功能"]);
    const result = await buildEnrichmentPrompt(db, [captures[0]!.id]);
    expect(result.ok && result.value.text).toMatch(/zh only: the whole sentence in Hanyu Pinyin/);
  });
});
