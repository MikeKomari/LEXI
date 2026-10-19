import type { LexiDatabase } from "./repositories";
import {
  relationshipSchema,
  validate,
  type Concept,
  type LanguageEntry,
  type Relationship,
} from "@/domain/entities";
import { fail, issue, ok, type DomainResult } from "@/domain/errors";
import { createId, nowIso, type EntityId } from "@/domain/ids";
import {
  RELATIONSHIP_TYPE_NAMES,
  RELATIONSHIP_TYPES,
  expectedDirection,
  inverseMissing,
  inverseOf,
  isSymmetric,
  relationshipLabel,
  requiresInverse,
  symmetryOf,
  validateRelationship,
  type RelationshipType,
  type Symmetry,
} from "@/domain/relationships";
import type { Clock, IdSource } from "./capture";

export type RelationshipFilter = {
  type?: RelationshipType | "all";
  conceptId?: EntityId | "all";
  query?: string;
  includeArchived?: boolean;
};

export type RelationshipRow = {
  relationship: Relationship;
  typeLabel: string;
  symmetry: Symmetry;
  source: Concept | undefined;
  target: Concept | undefined;
  missingInverse: RelationshipType | undefined;
  sourceForms?: string[];
  targetForms?: string[];
};

export type RelationshipTypeOption = {
  type: RelationshipType;
  label: string;
  symmetry: Symmetry;
  description: string;
  inverse: RelationshipType | undefined;
};

export type ConceptOption = {
  id: EntityId;
  label: string;
  writtenForms: string[];
  tags: string[];
};

export function relationshipTypeOptions(): RelationshipTypeOption[] {
  return RELATIONSHIP_TYPE_NAMES.map((type) => ({
    type,
    label: RELATIONSHIP_TYPES[type].label,
    symmetry: RELATIONSHIP_TYPES[type].symmetry,
    description: RELATIONSHIP_TYPES[type].description,
    inverse: inverseOf(type),
  }));
}

export function relationshipMatches(row: RelationshipRow, filter: RelationshipFilter): boolean {
  if (!filter.includeArchived && row.relationship.archivedAt !== undefined) {
    return false;
  }

  const type = filter.type ?? "all";
  if (type !== "all" && row.relationship.type !== type) {
    return false;
  }

  const conceptId = filter.conceptId ?? "all";
  if (
    conceptId !== "all" &&
    row.relationship.sourceConceptId !== conceptId &&
    row.relationship.targetConceptId !== conceptId
  ) {
    return false;
  }

  const query = (filter.query ?? "").trim().toLowerCase();
  if (!query) return true;

  return [
    row.typeLabel,
    row.relationship.note,
    row.source?.label,
    row.target?.label,
    ...(row.sourceForms ?? []),
    ...(row.targetForms ?? []),
    ...(row.source?.tags ?? []),
    ...(row.target?.tags ?? []),
  ]
    .join(" ")
    .toLowerCase()
    .includes(query);
}

export async function listRelationships(
  db: LexiDatabase,
  filter: RelationshipFilter = {},
): Promise<RelationshipRow[]> {
  return db.read(async (stores) => {
    const [relationships, concepts, entries] = await Promise.all([
      stores.relationships.all({ includeArchived: true }),
      stores.concepts.all({ includeArchived: true }),
      stores.languageEntries.all({ includeArchived: true }),
    ]);

    const byId = new Map<EntityId, Concept>(concepts.map((concept) => [concept.id, concept]));
    const formsByConcept = new Map<EntityId, string[]>();
    for (const entry of entries) {
      const list = formsByConcept.get(entry.conceptId);
      if (list) {
        if (!list.includes(entry.writtenForm)) list.push(entry.writtenForm);
      } else {
        formsByConcept.set(entry.conceptId, [entry.writtenForm]);
      }
    }

    const live = relationships.filter((row) => row.archivedAt === undefined);

    return relationships
      .map((relationship): RelationshipRow => {
        return {
          relationship,
          typeLabel: relationshipLabel(relationship.type),
          symmetry: symmetryOf(relationship.type),
          source: byId.get(relationship.sourceConceptId),
          target: byId.get(relationship.targetConceptId),
          missingInverse: inverseMissing(relationship, live),
          sourceForms: formsByConcept.get(relationship.sourceConceptId) ?? [],
          targetForms: formsByConcept.get(relationship.targetConceptId) ?? [],
        };
      })
      .filter((row) => relationshipMatches(row, filter))
      .sort((a, b) => {
        if (a.relationship.type !== b.relationship.type) {
          return a.relationship.type.localeCompare(b.relationship.type);
        }
        return (a.source?.label ?? "").localeCompare(b.source?.label ?? "");
      });
  });
}

export async function conceptOptions(db: LexiDatabase): Promise<ConceptOption[]> {
  return db.read(async (stores) => {
    const concepts = await stores.concepts.all();
    const entries = await stores.languageEntries.all();

    const byConcept = new Map<EntityId, LanguageEntry[]>();
    for (const entry of entries) {
      const bucket = byConcept.get(entry.conceptId);
      if (bucket) bucket.push(entry);
      else byConcept.set(entry.conceptId, [entry]);
    }

    return concepts
      .map((concept) => ({
        id: concept.id,
        label: concept.label,
        writtenForms: (byConcept.get(concept.id) ?? []).map((entry) => entry.writtenForm),
        tags: [...concept.tags],
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  });
}

export type RelationshipCounts = {
  total: number;
  byType: { type: RelationshipType; label: string; count: number }[];
  missingInverse: number;
};

export async function relationshipCounts(db: LexiDatabase): Promise<RelationshipCounts> {
  return db.read(async (stores) => {
    const live = await stores.relationships.all();

    const counts = new Map<RelationshipType, number>();
    for (const relationship of live) {
      counts.set(relationship.type, (counts.get(relationship.type) ?? 0) + 1);
    }

    return {
      total: live.length,
      byType: RELATIONSHIP_TYPE_NAMES.filter((type) => (counts.get(type) ?? 0) > 0).map((type) => ({
        type,
        label: RELATIONSHIP_TYPES[type].label,
        count: counts.get(type) ?? 0,
      })),
      missingInverse: live.filter((row) => inverseMissing(row, live) !== undefined).length,
    };
  });
}

// Pure lookup over an already-loaded set. Relationships are read inside a single
// db.run transaction, so this must not open one of its own: db.run takes a
// readwrite transaction over every store, and nesting it deadlocks.
function findInverseIn(
  relationships: readonly Relationship[],
  relationship: Relationship,
): Relationship | undefined {
  const inverse = inverseOf(relationship.type);
  if (!inverse) return undefined;

  return relationships.find(
    (candidate) =>
      candidate.type === inverse &&
      candidate.sourceConceptId === relationship.targetConceptId &&
      candidate.targetConceptId === relationship.sourceConceptId,
  );
}

export type CreateRelationshipInput = {
  sourceConceptId: EntityId;
  targetConceptId: EntityId;
  type: RelationshipType;
  note?: string;
};

export async function createRelationship(
  db: LexiDatabase,
  input: CreateRelationshipInput,
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<Relationship[]>> {
  const at = nowIso(options.clock);

  return db.run(async (stores): Promise<DomainResult<Relationship[]>> => {
    const concepts = await stores.concepts.all({ includeArchived: true });
    const known = new Set(concepts.map((concept) => concept.id));

    const draft = {
      id: createId("relationship", options.idSource),
      sourceConceptId: input.sourceConceptId,
      targetConceptId: input.targetConceptId,
      type: input.type,
      note: input.note?.trim() ?? "",
      createdAt: at,
      updatedAt: at,
    };

    const primary = validateRelationship(draft, known);
    if (!primary.ok) return primary;

    const existing = await stores.relationships.all({ includeArchived: true });
    const symmetric = isSymmetric(primary.value.type);
    const duplicate = existing.find(
      (candidate) =>
        candidate.archivedAt === undefined &&
        candidate.type === primary.value.type &&
        ((candidate.sourceConceptId === primary.value.sourceConceptId &&
          candidate.targetConceptId === primary.value.targetConceptId) ||
          // A symmetric link reads the same both ways, so B→A duplicates A→B.
          (symmetric &&
            candidate.sourceConceptId === primary.value.targetConceptId &&
            candidate.targetConceptId === primary.value.sourceConceptId)),
    );

    if (duplicate) {
      return fail<Relationship[]>([
        issue(
          "LEXI-REF-001",
          `relationships.${primary.value.id}`,
          `"${relationshipLabel(primary.value.type)}" already links those two concepts.`,
        ),
      ]);
    }

    const created: Relationship[] = [primary.value];

    if (requiresInverse(primary.value.type)) {
      const inverseType = inverseOf(primary.value.type);
      if (inverseType) {
        const inverseDraft = {
          ...draft,
          id: createId("relationship", options.idSource),
          sourceConceptId: primary.value.targetConceptId,
          targetConceptId: primary.value.sourceConceptId,
          type: inverseType,
        };

        const partner = validateRelationship(inverseDraft, known);
        if (!partner.ok) return partner;

        created.push(partner.value);
      }
    }

    const validated = created.map((relationship) =>
      validate(relationshipSchema, relationship, "LEXI-REF-001", `relationships.${relationship.id}`),
    );

    const broken = validated.find((result) => !result.ok);
    if (broken && !broken.ok) return broken;

    await stores.relationships.putMany(created);
    return ok(created);
  });
}

export async function updateRelationship(
  db: LexiDatabase,
  relationshipId: EntityId,
  patch: { type?: RelationshipType; note?: string },
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<Relationship>> {
  const at = nowIso(options.clock);

  return db.run(async (stores): Promise<DomainResult<Relationship>> => {
    const existing = await stores.relationships.find(relationshipId);
    if (!existing) {
      return fail<Relationship>([
        issue(
          "LEXI-DB-001",
          `relationships.${relationshipId}`,
          `No relationship with id "${relationshipId}".`,
        ),
      ]);
    }

    const nextType = patch.type ?? existing.type;
    const direction = expectedDirection(nextType);
    const concepts = await stores.concepts.all({ includeArchived: true });
    const known = new Set(concepts.map((concept) => concept.id));
    const allRelationships = await stores.relationships.all({ includeArchived: true });

    const revalidated = validateRelationship(
      {
        ...existing,
        type: nextType,
        direction,
        note: patch.note === undefined ? existing.note : patch.note.trim(),
        updatedAt: at,
      },
      known,
    );

    if (!revalidated.ok) return revalidated;

    const plain = validate(
      relationshipSchema,
      revalidated.value,
      "LEXI-REF-001",
      `relationships.${relationshipId}`,
    );
    if (!plain.ok) return plain;

    if (nextType === existing.type) {
      await stores.relationships.put(plain.value);
      return plain;
    }

    // The type changed, so the pair on the other side may no longer be the right one.
    const previousPartner = findInverseIn(allRelationships, existing);
    if (previousPartner && previousPartner.archivedAt === undefined) {
      await stores.relationships.archive(previousPartner.id, at);
    }

    await stores.relationships.put(plain.value);

    if (requiresInverse(nextType)) {
      const inverseType = inverseOf(nextType);
      if (inverseType) {
        const partner = findInverseIn(allRelationships, plain.value);
        if (partner) {
          await stores.relationships.restore(partner.id);
        } else {
          const inverseDraft = {
            id: createId("relationship", options.idSource),
            sourceConceptId: plain.value.targetConceptId,
            targetConceptId: plain.value.sourceConceptId,
            type: inverseType,
            direction: expectedDirection(inverseType),
            note: plain.value.note,
            createdAt: at,
            updatedAt: at,
          };

          const created = validateRelationship(inverseDraft, known);
          if (created.ok) {
            await stores.relationships.put(created.value);
          }
        }
      }
    }

    return plain;
  });
}

export async function archiveRelationship(
  db: LexiDatabase,
  relationshipId: EntityId,
  options: { clock?: Clock } = {},
): Promise<void> {
  const at = nowIso(options.clock);

  await db.run(async (stores) => {
    const all = await stores.relationships.all({ includeArchived: true });
    const existing = all.find((candidate) => candidate.id === relationshipId);
    if (!existing) return;

    await stores.relationships.archive(relationshipId, at);

    const partner = findInverseIn(all, existing);
    if (partner) {
      await stores.relationships.archive(partner.id, at);
    }
  });
}

export async function restoreRelationship(
  db: LexiDatabase,
  relationshipId: EntityId,
): Promise<void> {
  await db.run(async (stores) => {
    const all = await stores.relationships.all({ includeArchived: true });
    const existing = all.find((candidate) => candidate.id === relationshipId);
    if (!existing) return;

    await stores.relationships.restore(relationshipId);

    const partner = findInverseIn(all, existing);
    if (partner) {
      await stores.relationships.restore(partner.id);
    }
  });
}

export type AutoDetectResult = {
  createdCount: number;
  relationships: Relationship[];
};

export async function autoDetectRelationships(
  db: LexiDatabase,
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<AutoDetectResult> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const concepts = await stores.concepts.all();
    const entries = await stores.languageEntries.all();
    const existingRelationships = await stores.relationships.all();

    const existingPairs = new Set<string>();
    for (const rel of existingRelationships) {
      if (rel.archivedAt === undefined) {
        existingPairs.add(`${rel.sourceConceptId}:${rel.targetConceptId}:${rel.type}`);
        if (isSymmetric(rel.type)) {
          existingPairs.add(`${rel.targetConceptId}:${rel.sourceConceptId}:${rel.type}`);
        }
      }
    }

    const byConcept = new Map<EntityId, LanguageEntry[]>();
    for (const entry of entries) {
      if (entry.archivedAt === undefined) {
        const list = byConcept.get(entry.conceptId) ?? [];
        list.push(entry);
        byConcept.set(entry.conceptId, list);
      }
    }

    const toCreate: Relationship[] = [];
    const knownConceptIds = new Set(concepts.map((c) => c.id));

    /*
     * Both rules need the two written forms to share at least one character, so
     * only pairs that do are compared. Comparing every concept with every other
     * one is quadratic and froze the page on a vocabulary of a few hundred words.
     */
    const ownersByChar = new Map<string, Set<EntityId>>();
    for (const [conceptId, list] of byConcept) {
      for (const entry of list) {
        for (const char of entry.writtenForm.trim()) {
          if (/\s/.test(char)) continue;
          const owners = ownersByChar.get(char) ?? new Set<EntityId>();
          owners.add(conceptId);
          ownersByChar.set(char, owners);
        }
      }
    }

    for (const source of concepts) {
      const sourceEntries = byConcept.get(source.id) ?? [];
      const candidates = new Set<EntityId>();
      for (const entry of sourceEntries) {
        for (const char of entry.writtenForm.trim()) {
          for (const owner of ownersByChar.get(char) ?? []) {
            if (owner !== source.id) candidates.add(owner);
          }
        }
      }

      for (const target of concepts) {
        if (!candidates.has(target.id)) continue;
        const targetEntries = byConcept.get(target.id) ?? [];

        for (const sEntry of sourceEntries) {
          const sText = sEntry.writtenForm.trim();
          if (!sText) continue;

          for (const tEntry of targetEntries) {
            const tText = tEntry.writtenForm.trim();
            if (!tText || sText === tText) continue;

            // 1. Compound: the source's word is part of the target's word.
            if (tText.length > sText.length && tText.includes(sText)) {
              const pairKey = `${source.id}:${target.id}:compound`;
              if (!existingPairs.has(pairKey)) {
                const rel: Relationship = {
                  id: createId("relationship", options.idSource),
                  sourceConceptId: source.id,
                  targetConceptId: target.id,
                  type: "compound",
                  direction: expectedDirection("compound"),
                  note: `Auto-detected: "${sText}" is part of "${tText}"`,
                  createdAt: at,
                  updatedAt: at,
                };
                if (validateRelationship(rel, knownConceptIds).ok) {
                  toCreate.push(rel);
                  existingPairs.add(pairKey);
                }
              }
            }

            // 2. Word family: two multi-character words that share a character.
            if (
              sText.length >= 2 &&
              tText.length >= 2 &&
              !tText.includes(sText) &&
              !sText.includes(tText)
            ) {
              const sChars = new Set(sText);
              const shared = [...new Set(tText)].filter((char) => sChars.has(char));
              if (shared.length > 0) {
                const pairKey1 = `${source.id}:${target.id}:word_family`;
                const pairKey2 = `${target.id}:${source.id}:word_family`;
                if (!existingPairs.has(pairKey1) && !existingPairs.has(pairKey2)) {
                  const rel: Relationship = {
                    id: createId("relationship", options.idSource),
                    sourceConceptId: source.id,
                    targetConceptId: target.id,
                    type: "word_family",
                    direction: expectedDirection("word_family"),
                    note: `Auto-detected: shares "${shared.join(", ")}"`,
                    createdAt: at,
                    updatedAt: at,
                  };
                  if (validateRelationship(rel, knownConceptIds).ok) {
                    toCreate.push(rel);
                    existingPairs.add(pairKey1);
                    existingPairs.add(pairKey2);
                  }
                }
              }
            }
          }
        }
      }
    }

    if (toCreate.length > 0) {
      await stores.relationships.putMany(toCreate);
    }

    return {
      createdCount: toCreate.length,
      relationships: toCreate,
    };
  });
}

