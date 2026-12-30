// [Claude] 30 Dec 2026: the GitHub courier checks files before sending, only ever posts to the test system, never leaks the token.
import test from "node:test";
import assert from "node:assert/strict";
import { checkFile, sendFile, INTAKE_URL } from "../scripts/intake-send.mjs";

const good = JSON.stringify({ schema: "norx-intake-v1", batchId: "claude-20261231-0600", generatedAt: "2026-12-31T06:00:00Z", items: [{ kind: "race", id: "race-x-2027" }] });

test("check: name, size, JSON and envelope are checked offline", () => {
  assert.equal(checkFile("intake/claude-20261231.json", good).ok, true);
  assert.equal(checkFile("other/x.json", good).ok, false);
  assert.equal(checkFile("intake/../x.json", good).ok, false);
  assert.equal(checkFile("intake/x-1.json", "nope").ok, false);
  assert.equal(checkFile("intake/x-1.json", JSON.stringify({ schema: "x" })).ok, false);
  assert.equal(checkFile("intake/x-1.json", "x".repeat(512 * 1024 + 1)).ok, false);
});

test("send: fixed test-system URL, dry files use ?dry=1, token only in headers", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ ok: true, results: [] }), { headers: { "content-type": "application/json" } }); };
  await sendFile("intake/a-1.json", JSON.parse(good), { id: "cid.access", secret: "s3cret", fetchImpl });
  await sendFile("intake/a-1.dry.json", JSON.parse(good), { id: "cid.access", secret: "s3cret", fetchImpl });
  assert.equal(calls[0].url, INTAKE_URL); assert.ok(INTAKE_URL.startsWith("https://staging.norxcraftingmovement.com/"));
  assert.equal(calls[1].url, INTAKE_URL + "?dry=1");
  assert.equal(calls[0].init.headers["CF-Access-Client-Secret"], "s3cret");
  assert.ok(!calls[0].init.body.includes("s3cret"));
  await assert.rejects(sendFile("intake/a-1.json", {}, { id: "", secret: "", fetchImpl }), /missing/);
});
