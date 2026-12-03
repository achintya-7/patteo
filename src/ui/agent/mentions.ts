/**
 * `@path` mentions in the composer: which token the cursor is in, which files match it, and
 * the text after picking one. Pure, so the matching rules are unit-tested.
 */

export interface MentionQuery {
  /** Index of the "@". */
  start: number;
  /** What has been typed after it. */
  query: string;
}

/**
 * The mention the cursor is inside, or null. A mention starts at an "@" at the start of the
 * line or after whitespace (so "me@example.com" is not one) and has no whitespace after it.
 */
export function mentionAt(text: string, cursor: number): MentionQuery | null {
  const before = text.slice(0, cursor);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  const query = before.slice(at + 1);
  if (/\s/.test(query)) return null;
  if (at > 0 && !/[\s(\[{<"']/.test(before[at - 1]!)) return null;
  return { start: at, query };
}

/**
 * Subsequence match score (lower is better), or -1. Matching the file name counts more than
 * matching folders, so "@auth" finds "src/auth.ts" before "auth-docs/setup.md".
 */
export function scoreMention(path: string, query: string): number {
  const q = query.toLowerCase();
  const p = path.toLowerCase();
  if (!q) return p.length;
  const name = p.slice(p.lastIndexOf("/") + 1);
  const nameScore = subsequence(name, q);
  const pathScore = subsequence(p, q);
  if (nameScore < 0 && pathScore < 0) return -1;
  // A name match is always better than a path-only match; among equals, shorter paths first.
  const base = nameScore >= 0 ? nameScore : 1000 + pathScore;
  return base + p.length * 0.01;
}

function subsequence(haystack: string, needle: string): number {
  let h = 0;
  let score = 0;
  let last = -1;
  for (const ch of needle) {
    const i = haystack.indexOf(ch, h);
    if (i < 0) return -1;
    score += i === last + 1 ? 0 : i - h; // gaps cost; adjacent characters are free
    last = i;
    h = i + 1;
  }
  return score;
}

/** The best `limit` paths for the query; everything when the query is empty (closest to the top). */
export function filterMentions(paths: readonly string[], query: string, limit = 8): string[] {
  const scored: { path: string; score: number }[] = [];
  for (const path of paths) {
    const score = scoreMention(path, query);
    if (score >= 0) scored.push({ path, score });
  }
  scored.sort((a, b) => a.score - b.score || a.path.length - b.path.length || a.path.localeCompare(b.path));
  return scored.slice(0, limit).map((s) => s.path);
}

/** Replaces the mention under the cursor with `@path ` and puts the cursor after it. */
export function applyMention(text: string, cursor: number, path: string): { text: string; cursor: number } {
  const m = mentionAt(text, cursor);
  if (!m) return { text, cursor };
  const insert = `@${path} `;
  return { text: text.slice(0, m.start) + insert + text.slice(cursor), cursor: m.start + insert.length };
}
