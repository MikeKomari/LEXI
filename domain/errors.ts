export const ERROR_CODES = [
  "LEXI-CSV-001",
  "LEXI-JSON-001",
  "LEXI-JSON-002",
  "LEXI-REF-001",
  "LEXI-DB-001",
  "LEXI-REVIEW-001",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type DomainIssue = {
  code: ErrorCode;
  path: string;
  message: string;
};

export type DomainResult<T> =
  | { ok: true; value: T }
  | { ok: false; issues: readonly DomainIssue[] };

export function ok<T>(value: T): DomainResult<T> {
  return { ok: true, value };
}

export function fail<T>(issues: readonly DomainIssue[]): DomainResult<T> {
  return { ok: false, issues };
}

export function issue(code: ErrorCode, path: string, message: string): DomainIssue {
  return { code, path, message };
}

export function issuesFrom(
  code: ErrorCode,
  entries: readonly { path: string; message: string }[],
): DomainIssue[] {
  return entries.map((entry) => issue(code, entry.path, entry.message));
}
