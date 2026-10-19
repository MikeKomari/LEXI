import type { LexiDatabase } from "./repositories";
import {
  captureItemSchema,
  validate,
  type CaptureItem,
  type CaptureStatus,
} from "@/domain/entities";
import { createId, nowIso, type EntityId } from "@/domain/ids";
import type { DomainResult } from "@/domain/errors";

export type Clock = () => Date;
export type IdSource = () => string;

export type CaptureDraft = {
  sourceText: string;
  notes?: string;
  tags?: readonly string[];
};

export type CapturePatch = Partial<CaptureDraft>;

export type CaptureFilter = {
  status?: CaptureStatus | "all";
  query?: string;
  includeArchived?: boolean;
};

export function normalizeTags(tags: readonly string[] = []): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of tags) {
    const trimmed = tag.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function matchesCaptureFilter(item: CaptureItem, filter: CaptureFilter = {}): boolean {
  const status = filter.status ?? "all";

  if (status === "all") {
    if (!filter.includeArchived && item.archivedAt !== undefined) return false;
  } else if (item.status !== status) {
    return false;
  }

  const query = filter.query?.trim().toLowerCase();
  if (!query) return true;

  return [item.sourceText, item.notes, item.tags.join(" ")]
    .join(" ")
    .toLowerCase()
    .includes(query);
}

export async function createCaptureItem(
  db: LexiDatabase,
  draft: CaptureDraft,
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<CaptureItem>> {
  const at = nowIso(options.clock);
  const candidate = {
    id: createId("captureItem", options.idSource),
    sourceText: draft.sourceText.trim(),
    language: "zh" as const,
    notes: draft.notes?.trim() ?? "",
    tags: normalizeTags(draft.tags),
    status: "captured" as const,
    batchId: null,
    createdAt: at,
    updatedAt: at,
  };

  const parsed = validate(captureItemSchema, candidate, "LEXI-JSON-001", "captureItems.new");
  if (!parsed.ok) {
    return parsed;
  }

  await db.run((stores) => stores.captureItems.put(parsed.value));
  return parsed;
}

export async function createCaptureItems(
  db: LexiDatabase,
  drafts: readonly CaptureDraft[],
  options: { clock?: Clock; idSource?: IdSource } = {},
): Promise<DomainResult<CaptureItem[]>> {
  if (drafts.length === 0) {
    return { ok: true, value: [] };
  }

  const at = nowIso(options.clock);
  const items: CaptureItem[] = [];

  for (const draft of drafts) {
    const candidate = {
      id: createId("captureItem", options.idSource),
      sourceText: draft.sourceText.trim(),
      language: "zh" as const,
      notes: draft.notes?.trim() ?? "",
      tags: normalizeTags(draft.tags),
      status: "captured" as const,
      batchId: null,
      createdAt: at,
      updatedAt: at,
    };

    const parsed = validate(captureItemSchema, candidate, "LEXI-JSON-001", "captureItems.new");
    if (!parsed.ok) {
      return parsed;
    }
    items.push(parsed.value);
  }

  await db.run(async (stores) => {
    for (const item of items) {
      await stores.captureItems.put(item);
    }
  });

  return { ok: true, value: items };
}

export async function listCaptureItems(
  db: LexiDatabase,
  filter: CaptureFilter = {},
): Promise<CaptureItem[]> {
  const all = await db.read((stores) => stores.captureItems.all({ includeArchived: true }));
  return all
    .filter((item) => matchesCaptureFilter(item, filter))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function countCaptureItems(
  db: LexiDatabase,
  filter: CaptureFilter = {},
): Promise<number> {
  return (await listCaptureItems(db, filter)).length;
}

export async function updateCaptureItem(
  db: LexiDatabase,
  id: EntityId,
  patch: CapturePatch,
  options: { clock?: Clock } = {},
): Promise<DomainResult<CaptureItem>> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const existing = await stores.captureItems.find(id);
    if (!existing) {
      return {
        ok: false as const,
        issues: [
          {
            code: "LEXI-DB-001" as const,
            path: `captureItems.${id}`,
            message: `No capture item with id "${id}".`,
          },
        ],
      };
    }

    const candidate = {
      ...existing,
      sourceText: patch.sourceText === undefined ? existing.sourceText : patch.sourceText.trim(),
      notes: patch.notes === undefined ? existing.notes : patch.notes.trim(),
      tags: patch.tags === undefined ? existing.tags : normalizeTags(patch.tags),
      updatedAt: at,
    };

    const parsed = validate(captureItemSchema, candidate, "LEXI-JSON-001", `captureItems.${id}`);
    if (!parsed.ok) {
      return parsed;
    }

    await stores.captureItems.put(parsed.value);
    return parsed;
  });
}

export async function archiveCaptureItem(
  db: LexiDatabase,
  id: EntityId,
  options: { clock?: Clock } = {},
): Promise<DomainResult<CaptureItem>> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const existing = await stores.captureItems.find(id);
    if (!existing) {
      return {
        ok: false as const,
        issues: [
          {
            code: "LEXI-DB-001" as const,
            path: `captureItems.${id}`,
            message: `No capture item with id "${id}".`,
          },
        ],
      };
    }

    const archived: CaptureItem = {
      ...existing,
      status: "archived",
      archivedAt: at,
      updatedAt: at,
    };
    await stores.captureItems.put(archived);
    return { ok: true as const, value: archived };
  });
}

export async function restoreCaptureItem(
  db: LexiDatabase,
  id: EntityId,
  options: { clock?: Clock } = {},
): Promise<DomainResult<CaptureItem>> {
  const at = nowIso(options.clock);

  return db.run(async (stores) => {
    const existing = await stores.captureItems.find(id);
    if (!existing) {
      return {
        ok: false as const,
        issues: [
          {
            code: "LEXI-DB-001" as const,
            path: `captureItems.${id}`,
            message: `No capture item with id "${id}".`,
          },
        ],
      };
    }

    const { archivedAt: _archived, ...rest } = existing;
    const restored: CaptureItem = { ...rest, status: "captured", updatedAt: at };
    await stores.captureItems.put(restored);
    return { ok: true as const, value: restored };
  });
}
