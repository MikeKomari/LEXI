/*
 * A small RFC 4180 reader. Quoted fields may hold the delimiter, doubled
 * quotes and line breaks; a byte order mark is dropped; CRLF, LF and CR all
 * end a record. Values are returned exactly as written, untrimmed.
 */

export type CsvTable = {
  delimiter: string;
  rows: string[][];
};

const CANDIDATES = [",", ";", "\t"] as const;

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function parseCsvRows(text: string, delimiter = ","): string[][] {
  const source = stripBom(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let index = 0;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (index < source.length) {
    const char = source[index]!;

    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        quoted = false;
        index += 1;
        continue;
      }
      field += char;
      index += 1;
      continue;
    }

    if (char === '"' && field === "") {
      quoted = true;
    } else if (char === delimiter) {
      endField();
    } else if (char === "\r" || char === "\n") {
      endRow();
      if (char === "\r" && source[index + 1] === "\n") index += 1;
    } else {
      field += char;
    }
    index += 1;
  }

  // The last record has no line break after it, unless the file ended on one.
  if (field !== "" || row.length > 0) endRow();

  return rows;
}

/**
 * Picks the delimiter that splits the header into the most columns, then
 * reads the whole file with it. Comma wins ties, since it is the default.
 */
export function readCsv(text: string): CsvTable {
  const source = stripBom(text);
  const firstLine = source.split(/\r\n|\n|\r/, 1)[0] ?? "";
  let best: string = ",";
  let bestCount = 0;
  for (const candidate of CANDIDATES) {
    const count = parseCsvRows(firstLine, candidate)[0]?.length ?? 0;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return { delimiter: best, rows: parseCsvRows(source, best) };
}

function quoteField(value: string, delimiter: string): string {
  return value.includes(delimiter) || /["\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Writes rows as CSV with CRLF line ends. The byte order mark lets
 * spreadsheet programs recognise UTF-8, so Chinese, Japanese and Korean
 * survive being opened in one; readCsv drops it again.
 */
export function writeCsv(rows: readonly (readonly string[])[], delimiter = ","): string {
  return `\ufeff${rows.map((row) => row.map((field) => quoteField(field, delimiter)).join(delimiter)).join("\r\n")}\r\n`;
}
