// [Claude] NORX PR check: runs on every pull request into the live web branch.
// Reads files and git history only. No network, no secrets, no deploy.
// Usage: node scripts/pr-check.mjs <base-commit>
// Blocks: new noindex on public pages, committed dist/.
// Warns only (does not block): changes to files the AI must ask แมน about first.
import { execFileSync } from 'node:child_process';

const base = process.argv[2];
if (!base) { console.error('usage: node scripts/pr-check.mjs <base-commit>'); process.exit(2); }

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// Files the AI preview guide (norx-hq instructions/norx-website-ai-preview-workflow.md)
// says need แมน's direct OK, plus this check itself.
const PROTECTED = [
  'wrangler.jsonc', 'wrangler.admin.jsonc', 'shop.js',
  'src/', 'cart/', 'pay/', 'admin/', 'events/move-kids-2026/', '.github/',
  'scripts/pr-check.mjs',
];
// Pages that are meant to stay out of Google (back office, payment).
const NOINDEX_OK = ['admin/', 'pay/', 'src/', 'docs/', 'tests/', '.github/', 'scripts/pr-check.mjs'];

const isUnder = (file, list) => list.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p));
// --no-renames: a moved file shows as delete + add, so both old and new paths are checked
const changed = git('diff', '--no-renames', '--name-only', `${base}...HEAD`).split('\n').filter(Boolean);
const problems = [];

// 1. Protected files: warning only. The AI must already have แมน's OK for these (AGENTS.md / preview guide).
const touched = changed.filter((f) => isUnder(f, PROTECTED));
if (touched.length) {
  const msg = `PR นี้แก้ไฟล์สำคัญที่ AI ต้องถามแมนก่อน:\n  - ${touched.join('\n  - ')}`;
  console.log(`::warning title=ไฟล์สำคัญ::${msg.replace(/\n/g, ' ')}`);
  console.log(msg);
}

// 2. New noindex on public pages
const added = git('diff', '--no-renames', '-U0', '--no-color', `${base}...HEAD`);
let file = null;
const noindex = [];
for (const line of added.split('\n')) {
  if (line.startsWith('+++ ')) { file = line.replace(/^\+\+\+ (b\/)?/, ''); continue; }
  if (line.startsWith('+') && /noindex/i.test(line) && file && !isUnder(file, NOINDEX_OK)) noindex.push(file);
}
if (noindex.length) problems.push(`มี noindex ใหม่ในหน้าที่ควรให้ Google เห็น:\n  - ${[...new Set(noindex)].join('\n  - ')}`);

// 3. Build output must not be committed
const dist = git('ls-files', 'dist').split('\n').filter(Boolean);
if (dist.length) problems.push(`มีไฟล์ใน dist/ ถูก commit (${dist.length} ไฟล์) ไฟล์นี้ต้อง build เอง ไม่ใส่ใน repo`);

console.log(`changed files: ${changed.length}`);
if (problems.length) {
  console.error('\nNORX PR check ไม่ผ่าน:\n\n' + problems.join('\n\n'));
  process.exit(1);
}
console.log('NORX PR check ผ่าน');
