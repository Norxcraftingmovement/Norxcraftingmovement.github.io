// [Claude] 30 Dec 2026. Courier for the NORX intake on the TEST system only (แมน: "เดินตามแนวทางนี้", Claude does the
// whole path, GPT only reviews). Claude's daily job writes intake/*.json to branch claude/scout-inbox; the workflow
// .github/workflows/scout-intake.yml runs this file, which checks each file and sends it to the test admin's intake path
// with the Access service token kept in GitHub Actions secrets. The token is read from the environment, never printed.
//   node scripts/intake-send.mjs check <files...>   offline check only
//   node scripts/intake-send.mjs send  <files...>   check, then send (a file named *.dry.json is sent with ?dry=1)
import { readFileSync, appendFileSync } from "node:fs";
import { parseEnvelope, readItem } from "../src/event-intake.mjs";

export const INTAKE_URL = "https://staging.norxcraftingmovement.com/api/admin/event-manager/intake";
const MAX = 512 * 1024;

export function checkFile(name, text, now = Date.now()) {
  if (!/^intake\/[a-z0-9][a-z0-9._-]{2,99}\.json$/.test(name)) return { ok: false, error: "file must be intake/<name>.json" };
  if (Buffer.byteLength(text) > MAX) return { ok: false, error: "larger than 512 KB" };
  let body; try { body = JSON.parse(text); } catch { return { ok: false, error: "not JSON" }; }
  try { const env = parseEnvelope(body); return { ok: true, body, batchId: env.batchId, items: env.items.map((it) => ({ id: it?.id, kind: it?.kind, decision: readItem(it, now).decision || "ok" })) }; }
  catch (e) { return { ok: false, error: e.code || "not norx-intake-v1" }; }
}

export async function sendFile(name, body, { id, secret, fetchImpl = fetch } = {}) {
  if (!id || !secret) throw new Error("intake token missing in GitHub secrets");
  const url = INTAKE_URL + (name.endsWith(".dry.json") ? "?dry=1" : "");
  const res = await fetchImpl(url, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", "CF-Access-Client-Id": id, "CF-Access-Client-Secret": secret }, body: JSON.stringify(body) });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json") ? await res.json() : null;
  return { status: res.status, data };
}

const summary = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n"); };

if (import.meta.url === `file://${process.argv[1]}`) {
  const [mode, ...files] = process.argv.slice(2);
  let failed = false;
  if (!["check", "send"].includes(mode)) { console.error("usage: intake-send.mjs check|send <files>"); process.exit(2); }
  if (!files.length) summary("No intake files in this push.");
  for (const f of files) {
    const c = checkFile(f, readFileSync(f, "utf8"));
    if (!c.ok) { failed = true; summary(`- ${f}: refused before sending (${c.error})`); continue; }
    summary(`- ${f}: batch ${c.batchId}, ${c.items.length} item(s)`);
    if (mode !== "send") continue;
    try {
      const r = await sendFile(f, c.body, { id: process.env.CF_ACCESS_CLIENT_ID, secret: process.env.CF_ACCESS_CLIENT_SECRET });
      if (r.status !== 200 || !r.data?.ok) { failed = true; summary(`  sent: HTTP ${r.status} ${r.data?.error ?? ""}`); continue; }
      for (const x of r.data.results) summary(`  ${x.kind} ${x.id}: ${x.status}${x.reason ? " (" + x.reason + ")" : ""}`);
    } catch (e) { failed = true; summary(`  not sent: ${e.message}`); }
  }
  process.exit(failed ? 1 : 0);
}
