import { describe, expect, it } from "vitest";
import { BACKUP_FORMAT, SCHEMA_VERSION, createBackup, emptyBackup, parseBackup } from "@/domain/backup";
import { newReviewState } from "@/domain/review";
import type { Backup } from "@/domain/backup";
import {
  AT,
  CONCEPT,
  DUE,
  ENTRIES,
  ENTRY_ZH,
  EXAMPLE_ZH,
  EXAMPLE_ZH_SECOND,
  LIST,
  MEMBERSHIP,
} from "../../fixtures/vocabulary";

const LEGACY = {
  recordId: "legacy-17",
  source: "legacy-csv",
  fields: { "Column 12": "unmapped value" },
};

function validBackup(): Backup {
  return createBackup({
    exportedAt: AT,
    applicationVersion: "0.1.0",
    concepts: [CONCEPT],
    languageEntries: [...ENTRIES],
    examples: [EXAMPLE_ZH, EXAMPLE_ZH_SECOND],
    relationships: [],
    reviewStates: ENTRIES.map((entry) => newReviewState(entry.id, DUE)),
    captureItems: [],
    lists: [LIST],
    listMemberships: [MEMBERSHIP],
    legacyFieldSets: [LEGACY],
  });
}

function parse(value: unknown) {
  return parseBackup(value);
}

describe("backup envelope", () => {
  it("carries the format, the schema version and the export time", () => {
    const backup = validBackup();
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.schemaVersion).toBe(SCHEMA_VERSION);
    expect(backup.exportedAt).toBe(AT);
  });

  it("round trips through JSON without losing anything", () => {
    const backup = validBackup();
    const result = parse(JSON.parse(JSON.stringify(backup)));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual(backup);
    }
  });

  it("round trips an empty collection", () => {
    const result = parse(emptyBackup(AT, "0.1.0"));
    expect(result.ok).toBe(true);
  });

  it("keeps unmapped legacy columns", () => {
    const result = parse(validBackup());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.legacyFieldSets[0]?.fields["Column 12"]).toBe("unmapped value");
    }
  });

  it("preserves every language review state independently", () => {
    const result = parse(validBackup());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.reviewStates.map((state) => state.languageEntryId).sort()).toEqual(
        ENTRIES.map((entry) => entry.id).sort(),
      );
    }
  });
});

describe("backup rejection", () => {
  it("rejects a value that is not an object", () => {
    const result = parse("not a backup");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-001");
    }
  });

  it("rejects an unknown format", () => {
    const result = parse({ ...validBackup(), format: "anki-deck" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-001");
    }
  });

  it("rejects an unsupported schema version", () => {
    const result = parse({ ...validBackup(), schemaVersion: 2 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-002");
      expect(result.issues[0]?.path).toBe("backup.schemaVersion");
    }
  });

  it("rejects a missing export time", () => {
    const { exportedAt: _dropped, ...withoutTimestamp } = validBackup();
    const result = parse(withoutTimestamp);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-001");
    }
  });

  it("rejects an empty application version", () => {
    const result = parse({ ...validBackup(), applicationVersion: "" });
    expect(result.ok).toBe(false);
  });

  it("rejects a collection that is not an array", () => {
    const result = parse({ ...validBackup(), concepts: {} });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.path === "backup.concepts")).toBe(true);
    }
  });

  it("rejects an unsupported language code", () => {
    const backup = validBackup();
    const result = parse({
      ...backup,
      languageEntries: [{ ...ENTRY_ZH, language: "en" }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-JSON-001");
    }
  });

  it("rejects duplicate concept identifiers", () => {
    const backup = validBackup();
    const result = parse({ ...backup, concepts: [CONCEPT, CONCEPT] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.message.includes("Duplicate identifier"))).toBe(true);
    }
  });

  it("rejects two review states for one language entry", () => {
    const backup = validBackup();
    const state = newReviewState(ENTRY_ZH.id, DUE);
    const result = parse({ ...backup, reviewStates: [state, state] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.message.includes("Duplicate review state"))).toBe(true);
    }
  });
});

describe("backup reference integrity", () => {
  it("rejects a language entry whose concept is missing", () => {
    const backup = validBackup();
    const result = parse({ ...backup, concepts: [] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-REF-001");
      expect(result.issues[0]?.message).toContain(CONCEPT.id);
    }
  });

  it("rejects an example whose language entry is missing", () => {
    const backup = validBackup();
    const result = parse({ ...backup, languageEntries: [] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.code === "LEXI-REF-001")).toBe(true);
    }
  });

  it("rejects a review state whose language entry is missing", () => {
    const backup = validBackup();
    const result = parse({
      ...backup,
      reviewStates: [newReviewState("ent_missing", DUE)],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-REF-001");
    }
  });

  it("rejects a relationship pointing at an unknown concept", () => {
    const backup = validBackup();
    const result = parse({
      ...backup,
      relationships: [
        {
          id: "rel_1",
          sourceConceptId: CONCEPT.id,
          targetConceptId: "cpt_missing",
          type: "related",
          direction: "symmetric",
          note: "",
          createdAt: AT,
          updatedAt: AT,
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-REF-001");
    }
  });

  it("rejects a relationship whose direction contradicts its type", () => {
    const backup = validBackup();
    const result = parse({
      ...backup,
      concepts: [CONCEPT, { ...CONCEPT, id: "cpt_other", label: "other" }],
      relationships: [
        {
          id: "rel_2",
          sourceConceptId: CONCEPT.id,
          targetConceptId: "cpt_other",
          type: "collocation",
          direction: "symmetric",
          note: "",
          createdAt: AT,
          updatedAt: AT,
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.path.endsWith("direction"))).toBe(true);
    }
  });

  it("rejects a list membership for a missing list", () => {
    const backup = validBackup();
    const result = parse({ ...backup, lists: [] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-REF-001");
    }
  });

  it("rejects a list membership whose target is missing", () => {
    const backup = validBackup();
    const result = parse({
      ...backup,
      listMemberships: [{ listId: LIST.id, targetId: "cpt_missing", targetType: "concept", position: 0 }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-REF-001");
    }
  });

  it("reports every broken reference in one pass", () => {
    const result = parse({
      ...validBackup(),
      concepts: [],
      lists: [],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.length).toBeGreaterThan(2);
      expect(result.issues.every((entry) => entry.code === "LEXI-REF-001")).toBe(true);
    }
  });
});
