import { describe, expect, it } from "vitest";
import {
  RELATIONSHIP_TYPES,
  RELATIONSHIP_TYPE_NAMES,
  expectedDirection,
  inverseMissing,
  inverseOf,
  isRelationshipType,
  isSymmetric,
  requiresInverse,
  symmetryOf,
  validateRelationship,
  type RelationshipDraft,
} from "@/domain/relationships";
import { AT } from "../../fixtures/vocabulary";

const KNOWN = new Set(["cpt_tea", "cpt_coffee"]);

function draft(overrides: Partial<RelationshipDraft> = {}): RelationshipDraft {
  return {
    id: "rel_1",
    sourceConceptId: "cpt_tea",
    targetConceptId: "cpt_coffee",
    type: "related",
    note: "",
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  };
}

describe("relationship type registry", () => {
  it("covers the types named in the specification", () => {
    expect([...RELATIONSHIP_TYPE_NAMES].sort()).toEqual(
      [
        "antonym",
        "collocation",
        "compound",
        "contrast",
        "formal_variant",
        "informal_variant",
        "related",
        "synonym",
        "word_family",
      ].sort(),
    );
  });

  it("gives every type a label, a symmetry and a description", () => {
    for (const name of RELATIONSHIP_TYPE_NAMES) {
      const definition = RELATIONSHIP_TYPES[name];
      expect(definition.label.length).toBeGreaterThan(0);
      expect(definition.description.length).toBeGreaterThan(0);
      expect(["symmetric", "directed", "paired"]).toContain(definition.symmetry);
    }
  });

  it("pairs each variant type with the other", () => {
    expect(inverseOf("formal_variant")).toBe("informal_variant");
    expect(inverseOf("informal_variant")).toBe("formal_variant");
  });

  it("only gives paired types an inverse", () => {
    for (const name of RELATIONSHIP_TYPE_NAMES) {
      const hasInverse = inverseOf(name) !== undefined;
      expect(hasInverse).toBe(requiresInverse(name));
    }
  });

  it("keeps symmetry lookups consistent", () => {
    for (const name of RELATIONSHIP_TYPE_NAMES) {
      expect(isSymmetric(name)).toBe(symmetryOf(name) === "symmetric");
    }
  });

  it("rejects names outside the registry", () => {
    expect(isRelationshipType("related")).toBe(true);
    expect(isRelationshipType("homophone")).toBe(false);
    expect(isRelationshipType(7)).toBe(false);
  });
});

describe("expected direction", () => {
  it("is symmetric for symmetric types", () => {
    expect(expectedDirection("synonym")).toBe("symmetric");
    expect(expectedDirection("antonym")).toBe("symmetric");
    expect(expectedDirection("word_family")).toBe("symmetric");
    expect(expectedDirection("contrast")).toBe("symmetric");
  });

  it("is forward for directed and paired types", () => {
    expect(expectedDirection("collocation")).toBe("forward");
    expect(expectedDirection("compound")).toBe("forward");
    expect(expectedDirection("formal_variant")).toBe("forward");
  });
});

describe("validateRelationship", () => {
  it("accepts a symmetric relationship between two known concepts", () => {
    const result = validateRelationship(draft(), KNOWN);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.direction).toBe("symmetric");
    }
  });

  it("accepts a directed relationship between two known concepts", () => {
    const result = validateRelationship(draft({ type: "collocation" }), KNOWN);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.direction).toBe("forward");
    }
  });

  it("rejects an unknown type", () => {
    const result = validateRelationship(
      draft({ type: "homophone" as RelationshipDraft["type"] }),
      KNOWN,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues[0]?.code).toBe("LEXI-REF-001");
    }
  });

  it("rejects a self relationship", () => {
    const result = validateRelationship(draft({ targetConceptId: "cpt_tea" }), KNOWN);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.message.includes("itself"))).toBe(true);
    }
  });

  it("rejects an unknown source concept", () => {
    const result = validateRelationship(draft({ sourceConceptId: "cpt_missing" }), KNOWN);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.path.endsWith("sourceConceptId"))).toBe(true);
      expect(result.issues[0]?.code).toBe("LEXI-REF-001");
    }
  });

  it("rejects an unknown target concept", () => {
    const result = validateRelationship(draft({ targetConceptId: "cpt_missing" }), KNOWN);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.path.endsWith("targetConceptId"))).toBe(true);
    }
  });

  it("rejects a direction that contradicts the type", () => {
    const result = validateRelationship(draft({ type: "collocation", direction: "symmetric" }), KNOWN);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((entry) => entry.path.endsWith("direction"))).toBe(true);
    }
  });

  it("reports every broken reference at once", () => {
    const result = validateRelationship(
      draft({ sourceConceptId: "cpt_a", targetConceptId: "cpt_b" }),
      KNOWN,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues).toHaveLength(2);
    }
  });
});

describe("paired inverses", () => {
  const forward = {
    id: "rel_formal",
    sourceConceptId: "cpt_tea",
    targetConceptId: "cpt_coffee",
    type: "formal_variant" as const,
    direction: "forward" as const,
    note: "",
    createdAt: AT,
    updatedAt: AT,
  };

  it("reports the missing inverse when only one side is stored", () => {
    expect(inverseMissing(forward, [forward])).toBe("informal_variant");
  });

  it("accepts a stored inverse pair", () => {
    const inverse = {
      ...forward,
      id: "rel_informal",
      sourceConceptId: "cpt_coffee",
      targetConceptId: "cpt_tea",
      type: "informal_variant" as const,
    };
    expect(inverseMissing(forward, [forward, inverse])).toBeUndefined();
  });

  it("ignores archived inverses", () => {
    const inverse = {
      ...forward,
      id: "rel_informal",
      sourceConceptId: "cpt_coffee",
      targetConceptId: "cpt_tea",
      type: "informal_variant" as const,
      archivedAt: AT,
    };
    expect(inverseMissing(forward, [forward, inverse])).toBe("informal_variant");
  });

  it("does not apply to symmetric or directed types", () => {
    expect(inverseMissing({ ...forward, type: "synonym", direction: "symmetric" }, [])).toBeUndefined();
    expect(inverseMissing({ ...forward, type: "collocation" }, [])).toBeUndefined();
  });
});
