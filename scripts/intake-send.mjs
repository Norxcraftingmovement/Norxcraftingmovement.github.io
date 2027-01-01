// [Claude] 30 Dec 2026. Courier for the NORX intake on the TEST system only (แมน: "เดินตามแนวทางนี้", Claude does the
// whole path, GPT only reviews). Claude's daily job writes intake/*.json to branch claude/scout-inbox; the workflow
// .github/workflows/scout-intake.yml runs this file, which checks each file and sends it to the test admin's intake path
// with a GitHub OIDC token (signed by GitHub for this run only, minutes long). No secret is stored or printed.
//   node scripts/intake-send.mjs check <files...>   offline check only
//   node scripts/intake-send.mjs send  <files...>   check, then send (a file named *.dry.json is sent with ?dry=1)
//   node scripts/intake-send.mjs feed               read only: the owner's waiting ideas and where each article stands
import { readFileSync, appendFileSync } from "node:fs";
import { parseEnvelope, readItem } from "../src/event-intake.mjs";
import { INTAKE_AUDIENCE } from "../src/intake-access.mjs";

export const INTAKE_URL = "https://staging.norxcraftingmovement.com/api/admin/event-manager/intake";
const MAX = 512 * 1024;

export function checkFile(name, text, now = Date.now()) {
  if (!/^intake\/[a-z0-9][a-z0-9._-]{2,99}\.json$/.test(name)) return { ok: false, error: "file must be intake/<name>.json" };
  if (Buffer.byteLength(text) > MAX) return { ok: false, error: "larger than 512 KB" };
  let body; try { body = JSON.parse(text); } catch { return { ok: false, error: "not JSON" }; }
  try { const env = parseEnvelope(body); return { ok: true, body, batchId: env.batchId, items: env.items.map((it) => ({ id: it?.id, kind: it?.kind, decision: readItem(it, now).decision || "ok" })) }; }
  catch (e) { return { ok: false, error: e.code || "not norx-intake-v1" }; }
}

/** GitHub's signed token for this workflow run, with the intake's audience. Only exists inside GitHub Actions. */
export async function githubToken(env = process.env, fetchImpl = fetch) {
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) throw new Error("GitHub token not available (needs id-token: write)");
  const res = await fetchImpl(env.ACTIONS_ID_TOKEN_REQUEST_URL + "&audience=" + encodeURIComponent(INTAKE_AUDIENCE), { headers: { Authorization: "bearer " + env.ACTIONS_ID_TOKEN_REQUEST_TOKEN } });
  const data = await res.json();
  if (!res.ok || typeof data.value !== "string") throw new Error("GitHub token request failed");
  return data.value;
}

export async function sendFile(name, body, { token, fetchImpl = fetch } = {}) {
  if (!token) throw new Error("GitHub token missing");
  const url = INTAKE_URL + (name.endsWith(".dry.json") ? "?dry=1" : "");
  const res = await fetchImpl(url, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify(body) });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json") ? await res.json() : null;
  return { status: res.status, data };
}

/** Read only (?feed=1): what the writer needs before it writes. No batch, nothing written. */
export async function readFeed({ token, fetchImpl = fetch } = {}) {
  if (!token) throw new Error("GitHub token missing");
  const res = await fetchImpl(INTAKE_URL + "?feed=1", { method: "POST", redirect: "manual", headers: { Authorization: "Bearer " + token } });
  const data = (res.headers.get("content-type") || "").includes("application/json") ? await res.json() : null;
  return { status: res.status, data };
}
/** The feed as log lines the writer reads. One line per idea (its note and link on their own lines), one per article. */
export function feedLines(data) {
  const one = (v) => String(v || "").replace(/\s+/g, " ").trim();
  const out = [];
  for (const i of data?.ideas || []) {
    out.push(`  idea ${i.id}: ${one(i.title)} · ${i.kind || "any"} · by ${i.author}`);
    if (i.note) out.push(`    note: ${one(i.note)}`);
    if (i.link) out.push(`    link: ${i.link}`);
  }
  // Journal (1 Jan 2027): every article the website holds and where it stands, with the owner's note on one sent back,
  // so the writer's next run can skip topics already written and fix the ones sent back.
  for (const a of data?.journal || []) out.push(`  journal ${a.id}: ${a.status}${a.status === "returned" ? ": " + one(a.feedback) : ""}`);
  return out;
}

const summary = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n"); };

if (import.meta.url === `file://${process.argv[1]}`) {
  const [mode, ...files] = process.argv.slice(2);
  let failed = false;
  if (!["check", "send", "feed"].includes(mode)) { console.error("usage: intake-send.mjs check|send <files> | feed"); process.exit(2); }
  if (mode === "feed") {
    try {
      const r = await readFeed({ token: await githubToken() });
      if (r.status !== 200 || !r.data?.ok) { summary(`feed: HTTP ${r.status} ${r.data?.error ?? ""}`); process.exit(1); }
      summary(`Writer feed: ${(r.data.ideas || []).length} idea(s) waiting, ${(r.data.journal || []).length} article(s)`);
      for (const line of feedLines(r.data)) summary(line);
      process.exit(0);
    } catch (e) { summary(`feed: not read (${e.message})`); process.exit(1); }
  }
  if (!files.length) summary("No intake files in this push.");
  for (const f of files) {
    const c = checkFile(f, readFileSync(f, "utf8"));
    if (!c.ok) { failed = true; summary(`- ${f}: refused before sending (${c.error})`); continue; }
    summary(`- ${f}: batch ${c.batchId}, ${c.items.length} item(s)`);
    if (mode !== "send") continue;
    try {
      const r = await sendFile(f, c.body, { token: await githubToken() });
      if (r.status !== 200 || !r.data?.ok) { failed = true; summary(`  sent: HTTP ${r.status} ${r.data?.error ?? ""}`); continue; }
      for (const x of r.data.results) summary(`  ${x.kind} ${x.id}: ${x.status}${x.reason ? " (" + x.reason + ")" : ""}`);
      for (const line of feedLines(r.data)) summary(line);
    } catch (e) { failed = true; summary(`  not sent: ${e.message}`); }
  }
  process.exit(failed ? 1 : 0);
}
