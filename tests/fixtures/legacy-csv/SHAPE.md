# Legacy CSV shape

Recorded for BACKLOG LEXI-001. Everything below was measured from `vocab-review.csv`, not assumed.

- **Source file:** `Bilingual Amin - Vocab Review.csv`
- **SHA-256:** `f8e9a97bc2860ae322282054ddcd0d7eb52b538214b9e45e9df0de6cf9fc5319`
- **Size:** 2599 bytes
- **Measured on:** 2026-10-12

## Physical shape

| Property | Measured value |
|---|---|
| Encoding | UTF-8, **no byte order mark** |
| Delimiter | comma (`,`) |
| Line endings | CRLF (`\r\n`), 12 of them |
| Trailing newline | none; the file ends after the last field of row 12 |
| Total lines | 13 (1 header + 12 data rows) |
| Columns | **17**, and all 13 rows have exactly 17 fields |
| Duplicate written forms | none |

There is no header/encoding ambiguity, so the importer does not need to sniff a dialect for this file. Do not hard-code that assumption: LEXI-011 still requires fixtures with a different delimiter, a BOM and embedded newlines.

## Quoting

Only two fields in the entire file are quoted, both because the value contains a comma:

- Row 1, `Tags` = `"General, Business"`
- Row 12, `Meaning (EN)` = `"a modal particle indicating (that's all, only, nothing much)"`

A naive `split(",")` importer produces 18 fields on those two rows. The parser must be a real CSV reader.

## Columns and fill rate

| # | Header | Filled | Natural LEXI target |
|---|---|---|---|
| 0 | `汉字` | 12/12 | `LanguageEntry.writtenForm` (zh), and `Concept.label` |
| 1 | `Pinyin` | 12/12 | `LanguageEntry.reading` (zh) |
| 2 | `Meaning (EN)` | 12/12 | `LanguageEntry.meaning` (zh) |
| 3 | `Part of Speech` | 12/12 | `Concept` metadata; see edge case 5 |
| 4 | `Example Sentence (Mandarin)` | 8/12 | `Example.text` on the zh entry |
| 5 | `English Translation` | 7/12 | `Example.translation` on the zh entry |
| 6 | `Grammar Notes` | 5/12 | `LanguageEntry.notes` (zh) |
| 7 | `Register / Tone` | 5/12 | `Concept` metadata; see edge case 6 |
| 8 | `Collocations` | 7/12 | Typed relationships, or notes; see edge case 4 |
| 9 | `Japanese Equivalent` | 10/12 | `LanguageEntry.writtenForm` (ja) |
| 10 | `Japanese Reading` | 10/12 | `LanguageEntry.reading` (ja) |
| 11 | `Korean Equivalent` | 7/12 | `LanguageEntry.writtenForm` (ko) |
| 12 | `Korean Reading` | 7/12 | `LanguageEntry.reading` (ko) |
| 13 | `Cross-language Nuance Notes` | 5/12 | `Concept.notes`, or a relationship note |
| 14 | `Difficulty Rating (1-5)` | 5/12 | No first-class field yet; goes to `LegacyFieldSet` |
| 15 | `Review Status` | 5/12 | `ReviewState`; see edge case 7 |
| 16 | `Tags` | 5/12 | `Concept.tags` |

Rows 1 to 5 are fully populated. Rows 6 to 12 are progressively sparser; `提供`, `备份`, `安检` and `罢了` have more empty columns than filled ones.

One row maps to **one concept with up to three language entries** (zh always, ja and ko when present), not to three separate rows.

## Edge cases present in the data

1. **Numbered-tone pinyin mixed with diacritic pinyin.** Ten rows use diacritics (`jiějué`, `kāixīn`). Two do not: row 11 `a1n jia3n` and row 12 `ba4 le`. Both look like CC-CEDICT output with its spacing lost. Row 11 also has an internal space in the middle of a syllable. A single `reading` field now holds two incompatible formats.

2. **A Kangxi radical standing in for a normal character.** Row 4 `Collocations` = `开⼼极了/很开心`. The second character is **U+2F3C KANGXI RADICAL HEART**, not U+5FC3 心. It renders identically and compares differently, so it breaks search, deduplication and matching. This is corrupt data, not a formatting choice.

3. **A raw CC-CEDICT entry in the meaning column.** Row 11 `Meaning (EN)` = `security check (abbr. for 安全檢查|安全检查[an1 quan2 jian3 cha2]); to do a security check`. It carries traditional, simplified, bracketed numbered pinyin and a pipe separator. Row 12's meaning is prose in parentheses. Neither is a clean gloss.

4. **Two different list separators inside `Collocations`.** Rows 1, 2, 3, 4 and 5 use `/` (`解决问题/解决困难`). Rows 6 and 8 use the ideographic comma `、` (`提供服务、提供方案`). Splitting on either one alone silently merges or truncates values.

5. **`Part of Speech` has five values for two concepts.** `['Adjective', 'Verb', 'adjective', 'noun', 'verb']`. Casing is inconsistent, and three rows are misclassified: `安检` is a noun not a verb, `罢了` is a particle not a noun, `备份` is a noun or verb not an adjective. The column cannot be trusted as-is.

6. **`Register / Tone`** = `['Casual', 'Formal', 'Neutral']` plus empty. Clean apart from the empties.

7. **`Review Status` is a three-value enum that does not match the domain.** `['Learning', 'Familiar', 'Mastered']` plus empty. `ReviewState.status` accepts `new`, `learning`, `review`, `relearning`. There is no `Familiar` and no `Mastered`, and `ReviewState` also needs `dueAt`, `interval`, `repetitions` and `lapses`, none of which the CSV carries.

8. **`Difficulty Rating (1-5)`** is a bare integer string, `1` to `3` in this sample, empty in 7 of 12 rows. Nothing in the domain model consumes it yet.

9. **Doubtful Japanese and Korean values.** Row 7 `Japanese Equivalent` = `完` and row 11 = `安`, both single characters that are not the equivalents of `完整` (complete) or `安检` (security check). Row 3 holds two alternatives in one field, `向上させる / 高める`. Ten rows have Japanese but only seven have Korean, so a concept can hold a ja entry with no ko entry.

10. **An example sentence with an internal space and a slash.** Row 9 = `我们提供 24/7 技术支持。` Also row 8 = `请先确定您的预算范围`, which is missing its closing `。` while every other example has one.

11. **No row is a clean duplicate, and no field has stray leading or trailing whitespace.** All 12 written forms are in NFC. The usual messy-CSV suspects are absent here; the problems are semantic, not structural.

## Mapping decisions

Answered by the project owner on 2026-10-12. These are binding for LEXI-009.

1. **`Review Status` maps directly.** `ReviewState.status` was extended to `new`, `learning`, `familiar`, `review`, `relearning`, `mastered` (TSD.md D-011). `Learning` becomes `learning`, `Familiar` becomes `familiar`, `Mastered` becomes `mastered`, empty becomes `new`. The CSV carries no `dueAt`, `interval`, `repetitions` or `lapses`, so the importer must set `dueAt` to the import time and the counters to `0`. A `mastered` row imported this way is due immediately, which is intended: the import records what the CSV claimed, not a schedule the CSV never had.

2. **Pinyin is stored and shown with diacritics.** `a1n jia3n` becomes `ān jiǎn` and `ba4 le` becomes `bà le` (TSD.md D-012). The conversion lives in `domain/pinyin.ts` and is covered by `tests/unit/domain/pinyin.test.ts`. The original string is kept in `LegacyFieldSet` so nothing is lost.

3. **`Collocations` becomes typed relationships.** Split on both `/` and `、`, then create one `collocation` relationship per fragment and create a `Concept` for each fragment that does not already exist (TSD.md D-013). This deliberately creates concepts the CSV never listed. Splitting must happen before any relationship is written, or `解决问题` stays glued to `解决困难`.

4. **The importer repairs nothing.** No heuristic cleanup of the Kangxi radical, no `Part of Speech` casing normalisation, no correction of the misclassified rows (TSD.md D-014). Unmapped columns still go to `LegacyFieldSet` per FR-002, but the importer does not judge values. The eleven issues in this document stay in the source file.

## Still open for LEXI-009

- `Difficulty Rating (1-5)` and `Register / Tone` have no first-class field. Default is `LegacyFieldSet`; revisit if the Vocabulary screen wants to filter on them.
- `Meaning (EN)` is sometimes a gloss and sometimes a raw CC-CEDICT entry (row 11). The importer should store it verbatim rather than parse it.
- Rows 7, 10, 11 and 12 have a Japanese or Korean value that looks wrong (`完` for `完整`, `安` for `安检`). Decision 4 says import them as written.

Nothing in this document has been written into the importer yet.
