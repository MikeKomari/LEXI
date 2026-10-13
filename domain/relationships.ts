import { fail, issue, ok, type DomainResult } from "./errors";
import type { EntityId } from "./ids";
import type { Relationship } from "./entities";

export type Symmetry = "symmetric" | "directed" | "paired";

export type RelationshipType =
  | "synonym"
  | "antonym"
  | "related"
  | "word_family"
  | "collocation"
  | "compound"
  | "formal_variant"
  | "informal_variant"
  | "contrast";

export type RelationshipTypeDefinition = {
  label: string;
  symmetry: Symmetry;
  inverse?: RelationshipType;
  description: string;
};

export const RELATIONSHIP_TYPES: Record<RelationshipType, RelationshipTypeDefinition> = {
  synonym: {
    label: "Synonym",
    symmetry: "symmetric",
    description: "Two concepts that mean the same thing.",
  },
  antonym: {
    label: "Antonym",
    symmetry: "symmetric",
    description: "Two concepts with opposite meanings.",
  },
  related: {
    label: "Related",
    symmetry: "symmetric",
    description: "A loose association that is not a synonym, antonym, or word family.",
  },
  word_family: {
    label: "Word family",
    symmetry: "symmetric",
    description: "Concepts that share a root or a building block.",
  },
  collocation: {
    label: "Collocation",
    symmetry: "directed",
    description: "The source commonly appears next to the target.",
  },
  compound: {
    label: "Compound",
    symmetry: "directed",
    description: "The source is a component of the target.",
  },
  formal_variant: {
    label: "Formal variant",
    symmetry: "paired",
    inverse: "informal_variant",
    description: "The source is the formal form of the target.",
  },
  informal_variant: {
    label: "Informal variant",
    symmetry: "paired",
    inverse: "formal_variant",
    description: "The source is the informal form of the target.",
  },
  contrast: {
    label: "Contrast",
    symmetry: "symmetric",
    description: "Two concepts that are easy to confuse with each other.",
  },
};

export const RELATIONSHIP_TYPE_NAMES = Object.keys(RELATIONSHIP_TYPES) as RelationshipType[];

export function isRelationshipType(value: unknown): value is RelationshipType {
  return typeof value === "string" && Object.hasOwn(RELATIONSHIP_TYPES, value);
}

export function definitionOf(type: RelationshipType): RelationshipTypeDefinition {
  return RELATIONSHIP_TYPES[type];
}

export function relationshipLabel(type: RelationshipType): string {
  return RELATIONSHIP_TYPES[type].label;
}

export function relationshipDescription(type: RelationshipType): string {
  return RELATIONSHIP_TYPES[type].description;
}

export function symmetryOf(type: RelationshipType): Symmetry {
  return RELATIONSHIP_TYPES[type].symmetry;
}

export function isSymmetric(type: RelationshipType): boolean {
  return RELATIONSHIP_TYPES[type].symmetry === "symmetric";
}

export function inverseOf(type: RelationshipType): RelationshipType | undefined {
  return RELATIONSHIP_TYPES[type].inverse;
}

export function expectedDirection(type: RelationshipType): "symmetric" | "forward" | "reverse" {
  return isSymmetric(type) ? "symmetric" : "forward";
}

export type RelationshipDraft = Omit<Relationship, "direction"> & {
  direction?: Relationship["direction"];
};

export function validateRelationship(
  draft: RelationshipDraft,
  knownConceptIds: ReadonlySet<EntityId>,
): DomainResult<Relationship> {
  const issues = [];
  const path = `relationships.${draft.id}`;

  if (!isRelationshipType(draft.type)) {
    issues.push(issue("LEXI-REF-001", `${path}.type`, `Unknown relationship type "${String(draft.type)}".`));
    return fail(issues);
  }

  if (draft.sourceConceptId === draft.targetConceptId) {
    issues.push(
      issue("LEXI-REF-001", `${path}.targetConceptId`, "A concept cannot be related to itself."),
    );
  }

  if (!knownConceptIds.has(draft.sourceConceptId)) {
    issues.push(
      issue("LEXI-REF-001", `${path}.sourceConceptId`, `Unknown concept "${draft.sourceConceptId}".`),
    );
  }

  if (!knownConceptIds.has(draft.targetConceptId)) {
    issues.push(
      issue("LEXI-REF-001", `${path}.targetConceptId`, `Unknown concept "${draft.targetConceptId}".`),
    );
  }

  const direction = draft.direction ?? expectedDirection(draft.type);
  const expected = expectedDirection(draft.type);

  if (direction !== expected) {
    issues.push(
      issue(
        "LEXI-REF-001",
        `${path}.direction`,
        `"${draft.type}" is ${symmetryOf(draft.type)}, so direction must be "${expected}", not "${direction}".`,
      ),
    );
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  return ok({
    id: draft.id,
    sourceConceptId: draft.sourceConceptId,
    targetConceptId: draft.targetConceptId,
    type: draft.type,
    direction,
    note: draft.note,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
    ...(draft.archivedAt ? { archivedAt: draft.archivedAt } : {}),
  });
}

export function requiresInverse(type: RelationshipType): boolean {
  return RELATIONSHIP_TYPES[type].symmetry === "paired";
}

export function inverseMissing(
  relationship: Relationship,
  all: readonly Relationship[],
): RelationshipType | undefined {
  if (!requiresInverse(relationship.type)) {
    return undefined;
  }

  const inverse = inverseOf(relationship.type);
  if (!inverse) {
    return undefined;
  }

  const present = all.some(
    (candidate) =>
      candidate.type === inverse &&
      candidate.sourceConceptId === relationship.targetConceptId &&
      candidate.targetConceptId === relationship.sourceConceptId &&
      candidate.archivedAt === undefined,
  );

  return present ? undefined : inverse;
}
