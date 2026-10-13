import { describe, expect, it } from "vitest";
import {
  captureItemSchema,
  conceptSchema,
  exampleSchema,
  languageEntrySchema,
  legacyFieldSetSchema,
  listMembershipSchema,
  reviewStateSchema,
  validate,
} from "@/domain/entities";
import { CONCEPT, ENTRY_JA, ENTRY_KO, ENTRY_ZH, EXAMPLE_ZH } from "../../fixtures/vocabulary";

describe("concept schema", () => {
  it("accepts a well formed concept", () => {
    const result = validate(conceptSchema, CONCEPT, "LEXI-JSON-001", "concepts.0");
    expect(result.ok).toBe(true);
  });

  it("rejects an empty label", () => {
    const result = validate(conceptSchema, { ...CONCEPT, label: "" }, "LEXI-JSON-001", "concepts.0");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-001");
      expect(result.issues[0]?.path).toBe("concepts.0.label");
    }
  });

  it("rejects a non ISO timestamp", () => {
    const result = validate(
      conceptSchema,
      { ...CONCEPT, createdAt: "11 October 2026" },
      "LEXI-JSON-001",
      "concepts.0",
    );
    expect(result.ok).toBe(false);
  });

  it("rejects an empty tag", () => {
    const result = validate(conceptSchema, { ...CONCEPT, tags: [""] }, "LEXI-JSON-001", "concepts.0");
    expect(result.ok).toBe(false);
  });
});

describe("language entry schema", () => {
  it.each([ENTRY_ZH, ENTRY_JA, ENTRY_KO])("accepts $language", (entry) => {
    const result = validate(languageEntrySchema, entry, "LEXI-JSON-001", "languageEntries.0");
    expect(result.ok).toBe(true);
  });

  it("rejects an unsupported language code", () => {
    const result = validate(
      languageEntrySchema,
      { ...ENTRY_ZH, language: "en" },
      "LEXI-JSON-001",
      "languageEntries.0",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.message.includes("language"))).toBe(true);
    }
  });

  it("requires a written form", () => {
    const result = validate(
      languageEntrySchema,
      { ...ENTRY_ZH, writtenForm: "" },
      "LEXI-JSON-001",
      "languageEntries.0",
    );
    expect(result.ok).toBe(false);
  });

  it("requires a concept reference", () => {
    const { conceptId: _dropped, ...withoutConcept } = ENTRY_ZH;
    const result = validate(languageEntrySchema, withoutConcept, "LEXI-JSON-001", "languageEntries.0");
    expect(result.ok).toBe(false);
  });
});

describe("example schema", () => {
  it("accepts an example with an ordering position", () => {
    const result = validate(exampleSchema, EXAMPLE_ZH, "LEXI-JSON-001", "examples.0");
    expect(result.ok).toBe(true);
  });

  it("rejects a negative position", () => {
    const result = validate(
      exampleSchema,
      { ...EXAMPLE_ZH, position: -1 },
      "LEXI-JSON-001",
      "examples.0",
    );
    expect(result.ok).toBe(false);
  });
});

describe("review state schema", () => {
  const base = {
    languageEntryId: ENTRY_ZH.id,
    status: "new",
    mastery: 0,
    dueAt: "2026-10-12T09:00:00.000Z",
    interval: 0,
    repetitions: 0,
    lapses: 0,
    lastReviewedAt: null,
  };

  it("accepts a fresh state", () => {
    const result = validate(reviewStateSchema, base, "LEXI-REVIEW-001", "reviewStates.0");
    expect(result.ok).toBe(true);
  });

  it("rejects mastery above 100", () => {
    const result = validate(
      reviewStateSchema,
      { ...base, mastery: 101 },
      "LEXI-REVIEW-001",
      "reviewStates.0",
    );
    expect(result.ok).toBe(false);
  });

  it("accepts every status on the review ladder", () => {
    for (const status of ["new", "learning", "familiar", "review", "relearning", "mastered"]) {
      const result = validate(reviewStateSchema, { ...base, status }, "LEXI-REVIEW-001", "reviewStates.0");
      expect(result.ok).toBe(true);
    }
  });

  it("rejects an unknown status", () => {
    const result = validate(
      reviewStateSchema,
      { ...base, status: "done" },
      "LEXI-REVIEW-001",
      "reviewStates.0",
    );
    expect(result.ok).toBe(false);
  });

  it("rejects the legacy CSV wording for a status", () => {
    const result = validate(
      reviewStateSchema,
      { ...base, status: "Mastered" },
      "LEXI-REVIEW-001",
      "reviewStates.0",
    );
    expect(result.ok).toBe(false);
  });

  it("rejects a fractional repetition count", () => {
    const result = validate(
      reviewStateSchema,
      { ...base, repetitions: 1.5 },
      "LEXI-REVIEW-001",
      "reviewStates.0",
    );
    expect(result.ok).toBe(false);
  });
});

describe("capture item schema", () => {
  const base = {
    id: "cap_1",
    sourceText: "空调",
    language: "zh",
    notes: "",
    tags: ["home"],
    status: "captured",
    batchId: null,
    createdAt: "2026-10-11T09:00:00.000Z",
    updatedAt: "2026-10-11T09:00:00.000Z",
  };

  it.each(["captured", "selected", "enriched", "converted", "needs_review", "archived"])(
    "accepts the %s status",
    (status) => {
      const result = validate(
        captureItemSchema,
        { ...base, status },
        "LEXI-JSON-001",
        "captureItems.0",
      );
      expect(result.ok).toBe(true);
    },
  );

  it("rejects an unknown status", () => {
    const result = validate(
      captureItemSchema,
      { ...base, status: "inbox" },
      "LEXI-JSON-001",
      "captureItems.0",
    );
    expect(result.ok).toBe(false);
  });

  it("accepts a batch identifier", () => {
    const result = validate(
      captureItemSchema,
      { ...base, batchId: "batch-2026-10-11" },
      "LEXI-JSON-001",
      "captureItems.0",
    );
    expect(result.ok).toBe(true);
  });
});

describe("list membership schema", () => {
  it("accepts a concept membership", () => {
    const result = validate(
      listMembershipSchema,
      { listId: "lst_drinks", targetId: "cpt_tea", targetType: "concept", position: 0 },
      "LEXI-JSON-001",
      "listMemberships.0",
    );
    expect(result.ok).toBe(true);
  });

  it("rejects an unknown target type", () => {
    const result = validate(
      listMembershipSchema,
      { listId: "lst_drinks", targetId: "cpt_tea", targetType: "word", position: 0 },
      "LEXI-JSON-001",
      "listMemberships.0",
    );
    expect(result.ok).toBe(false);
  });
});

describe("legacy field set schema", () => {
  it("keeps unmapped columns with their original headers", () => {
    const result = validate(
      legacyFieldSetSchema,
      {
        recordId: "legacy-17",
        source: "legacy-csv",
        fields: { "Column 12": "unmapped value", "Column 13": "" },
      },
      "LEXI-JSON-001",
      "legacyFieldSets.0",
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.fields["Column 12"]).toBe("unmapped value");
      expect(result.value.fields["Column 13"]).toBe("");
    }
  });

  it("rejects a non string value", () => {
    const result = validate(
      legacyFieldSetSchema,
      { recordId: "legacy-17", source: "legacy-csv", fields: { "Column 12": 42 } },
      "LEXI-JSON-001",
      "legacyFieldSets.0",
    );
    expect(result.ok).toBe(false);
  });
});
