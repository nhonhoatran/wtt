// Fails when a tracked source file carries an invisible or bidirectional-control character (Trojan Source class).
// plans/** (planning notes) and binary extensions are skipped. U+00A0 is allowed: Vietnamese copy uses it as visible spacing.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Explicit exceptions: { path, codePoint (number), reason }. Starts empty; every entry needs a reason reviewed in the PR. */
export const ALLOWLIST = [];

const BINARY = /\.(png|jpe?g|webp|gif|ico|pdf|xlsx|zip|woff2?|ttf)$/i;
// Zero-width and bidi controls, U+2028/2029 (JS/TS line terminators: they end a // comment unseen), U+061C ALM,
// tag characters and the variation selectors supplement (invisible payload carriers). Columns are UTF-16 indexes.
const INVISIBLE = /[\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u2069\u061C\uFEFF\u00AD\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

export const isSkipped = (path) => path.startsWith('plans/') || BINARY.test(path);

/** Returns [{ path, line, col, codePoint }] for every non-allowlisted hit in `text`. */
export function findHits(path, text, allowlist = ALLOWLIST) {
  const hits = [];
  const lines = text.split('\n');
  for (const [index, line] of lines.entries()) {
    for (const match of line.matchAll(INVISIBLE)) {
      const codePoint = match[0].codePointAt(0);
      if (allowlist.some((a) => a.path === path && a.codePoint === codePoint)) continue;
      hits.push({ path, line: index + 1, col: match.index + 1, codePoint });
    }
  }
  return hits;
}

export const formatHit = (h) => `${h.path}:${h.line}:${h.col} U+${h.codePoint.toString(16).toUpperCase().padStart(4, '0')}`;

/** A tracked file deleted in the working tree is skipped (ENOENT); any other read error still fails the run. */
function safeRead(read, f) {
  try { return read(f); } catch (error) { if (error && error.code === 'ENOENT') return null; throw error; }
}

export function scan(files, read, allowlist = ALLOWLIST) {
  return files.filter((f) => !isSkipped(f)).flatMap((f) => { const text = safeRead(read, f); return text === null ? [] : findHits(f, text, allowlist); });
}

export function run({ list, read, allowlist = ALLOWLIST, log = console.error } = {}) {
  try {
    const files = (list ?? (() => execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean)))();
    const hits = scan(files, read ?? ((f) => readFileSync(f, 'utf8')), allowlist);
    for (const h of hits) log(formatHit(h));
    if (hits.length) log(`${hits.length} invisible character(s) found. Remove them or add an ALLOWLIST entry with a reason.`);
    return hits.length ? 1 : 0;
  } catch (error) {
    log(`check-invisible-characters failed: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = run();
