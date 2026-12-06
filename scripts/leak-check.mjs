#!/usr/bin/env node
// Leak guard for the public repo. Blocks internal knowledge (business, marketing,
// accounts, operator notes, local machine paths, secrets) from being committed or pushed.
//
//   node scripts/leak-check.mjs --staged          pre-commit: added lines + new paths in the index
//   node scripts/leak-check.mjs --range A..B      pre-push / CI: added lines in a commit range
//   node scripts/leak-check.mjs --all             every tracked file (CI full sweep)
//
// Generic rules live here. Names, handles and project-specific terms that must never
// appear publicly live in the PRIVATE repo (internal/ops/leak-patterns.txt), so this
// file never has to spell them out. Point TBC_PRIVATE_PATTERNS at that file in CI.
// A line can opt out with the marker  leak-check: allow  (use sparingly, reviewers see it).

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

// Paths that must never be tracked in the public repo.
const BLOCKED_PATHS = [
  [/(^|\/)internal\//i, 'private internal folder'],
  [/(^|\/)(ops|marketing|promo)\//i, 'internal ops/marketing folder'],
  [/(^|\/)DEVLOG\.md$/i, 'internal dev log (lives in the private repo: ops/DEVLOG.md)'],
  [/(^|\/)AGENT-SYNC\.md$/i, 'agent status board (lives in the private repo: ops/AGENT-SYNC.md)'],
  [/(^|\/)(local-data|reviews|ci-data)\//i, 'local runtime data'],
  [/(^|\/)\.env($|\.)(?!example$)/i, 'environment file'],
  [/(^|\/)\.dev\.vars($|\.)(?!example$)/i, 'wrangler secrets file'],
  [/\.(pem|key|p12|pfx|sqlite3?|db)$/i, 'key or database file'],
  [/(^|\/)[^/]*(transcript|strategy|launch-kit|pitch|investor)[^/]*\.(md|txt|pdf|docx)$/i, 'business document'],
];

// Content rules, checked on added lines.
const RULES = [
  // Local machines and people
  [/[A-Za-z]:[\\/]+Users[\\/]+(?!Public\b)[^\\/\s"'`]+/i, 'local Windows user path'],
  [/\/(Users|home)\/(?!runner\b|node\b|user\b|app\b)[a-z][\w.-]+\//i, 'local home path'],
  [/[A-Za-z]:[\\/]+CODE PROJECTS/i, 'local project path'],
  [/\b[\w.+-]+@(gmail|hotmail|outlook|yahoo|icloud|proton(mail)?|live|me)\.[a-z.]+\b/i, 'personal email address'],
  // Social accounts and campaigns
  [/\b(x|twitter|facebook|instagram|tiktok|threads|linkedin)\.com\/(?!intent\/|share)[\w.@-]+/i, 'social profile link'],
  [/\b(launch kit|go-to-market|marketing plan|content calendar|ad budget|growth hack|posting schedule)\b/i, 'marketing plan'],
  [/\b(scheduled (tweet|post)s?|first tweet|facebook group post|caption for)\b/i, 'social campaign detail'],
  // Business
  [/\b(MRR|ARR|runway|burn rate|valuation|term sheet|acquisition offer|buyer interest|cap table|investor update)\b/, 'business metric or deal'],
  [/\b(strategy brief|business plan|pitch deck)\b/i, 'business document reference'],
  [/\b(operator|owner)['’]s? (go|approval) in (chat|session)\b/i, 'operator note'],
  // Secrets
  [/\b(sk-(ant-|proj-)?[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35})\b/, 'API token'],
  [/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'private key'],
  [/\b(CLOUDFLARE_API_TOKEN|ANTHROPIC_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY)\s*[=:]\s*['"]?[A-Za-z0-9_-]{16,}/, 'secret assignment'],
];

const SKIP_CONTENT = [/package-lock\.json$/, /(^|\/)(third-party-notices\.txt|LICENSE|NOTICE)$/, /\.(png|jpe?g|gif|webp|ico|mp4|mp3|wav|woff2?|ttf|otf|pdf|zip)$/i, /^scripts\/leak-check\.mjs$/];

const PLACEHOLDER = /example|someone|jexample|abcdefghij|AbCdEfGh|0123456789/i;

function privatePatternFile() {
  if (process.env.TBC_PRIVATE_PATTERNS) return process.env.TBC_PRIVATE_PATTERNS;
  const candidates = [];
  try {
    const top = git('rev-parse', '--show-toplevel').trim();
    candidates.push(join(top, 'internal/ops/leak-patterns.txt'));
    // Worktrees: the main checkout holds the private clone.
    const common = resolve(top, git('rev-parse', '--git-common-dir').trim());
    candidates.push(join(dirname(common), 'internal/ops/leak-patterns.txt'));
  } catch {}
  return candidates.find((p) => existsSync(p));
}

function loadPrivateRules() {
  const file = privatePatternFile();
  if (!file || !existsSync(file)) return { rules: [], source: null };
  const rules = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => [new RegExp(l, 'i'), 'private term (see internal/ops/leak-patterns.txt)']);
  return { rules, source: file };
}

// Returns [{file, line, text}] of added lines plus the list of touched paths.
function collect(mode, arg) {
  if (mode === 'all') {
    const files = git('ls-files', '-z').split('\0').filter(Boolean);
    const lines = [];
    for (const f of files) {
      if (SKIP_CONTENT.some((r) => r.test(f)) || !existsSync(f)) continue;
      const text = readFileSync(f, 'utf8');
      if (text.includes('\0')) continue;
      text.split(/\r?\n/).forEach((t, i) => lines.push({ file: f, line: i + 1, text: t }));
    }
    return { files, lines };
  }
  const base = mode === 'staged' ? ['diff', '--cached'] : ['diff', arg];
  const files = git(...base, '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean);
  const diff = git(...base, '--unified=0', '--no-color', '--diff-filter=ACMR', '--', ...files.filter((f) => !SKIP_CONTENT.some((r) => r.test(f))));
  const lines = [];
  let file = null;
  let n = 0;
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('+++ ')) { file = raw.slice(4).replace(/^b\//, ''); continue; }
    const h = raw.match(/^@@ -\S+ \+(\d+)/);
    if (h) { n = Number(h[1]); continue; }
    if (raw.startsWith('+') && file) { lines.push({ file, line: n, text: raw.slice(1) }); n++; }
  }
  return { files, lines };
}

const argv = process.argv.slice(2);
const mode = argv.includes('--all') ? 'all' : argv.includes('--range') ? 'range' : 'staged';
const rangeArg = mode === 'range' ? argv[argv.indexOf('--range') + 1] : null;

const { rules: privateRules, source } = loadPrivateRules();
const { files, lines } = collect(mode, rangeArg);
const problems = [];

for (const f of files) {
  for (const [re, why] of BLOCKED_PATHS) if (re.test(f)) problems.push(`${f}: ${why}`);
}
for (const { file, line, text } of lines) {
  if (/leak-check:\s*allow/i.test(text)) continue;
  for (const [re, why] of [...RULES, ...privateRules]) {
    const m = text.match(re);
    // Obvious placeholders in fixtures (example.org, someone, abcdef...) are not leaks.
    if (m && !PLACEHOLDER.test(m[0])) { problems.push(`${file}:${line}: ${why}`); break; }
  }
}

if (problems.length) {
  console.error('\nleak-check: BLOCKED. This is the PUBLIC open source repo.');
  console.error('Internal knowledge (business, marketing, accounts, operator notes, local paths) belongs in the private repo (internal/).\n');
  for (const p of problems.slice(0, 50)) console.error('  ' + p);
  if (problems.length > 50) console.error(`  ...and ${problems.length - 50} more`);
  console.error('\nMove it to internal/ (ops/ or marketing/), or mark a genuine false positive with "leak-check: allow".\n');
  process.exit(1);
}
console.log(`leak-check: clean (${mode}, ${lines.length} lines, ${files.length} files${source ? ', private patterns loaded' : ', no private patterns found'})`);
