// [Claude] 30 Dec 2026: the GitHub courier checks files before sending, only ever posts to the test system, never leaks the token.
import test from "node:test";
import assert from "node:assert/strict";
import { checkFile, sendFile, githubToken, INTAKE_URL, readFeed, feedLines } from "../scripts/intake-send.mjs";

const good = JSON.stringify({ schema: "norx-intake-v1", batchId: "claude-20261231-0600", generatedAt: "2026-12-31T06:00:00Z", items: [{ kind: "race", id: "race-x-2027" }] });

test("check: name, size, JSON and envelope are checked offline", () => {
  assert.equal(checkFile("intake/claude-20261231.json", good).ok, true);
  assert.equal(checkFile("other/x.json", good).ok, false);
  assert.equal(checkFile("intake/../x.json", good).ok, false);
  assert.equal(checkFile("intake/x-1.json", "nope").ok, false);
  assert.equal(checkFile("intake/x-1.json", JSON.stringify({ schema: "x" })).ok, false);
  assert.equal(checkFile("intake/x-1.json", "x".repeat(512 * 1024 + 1)).ok, false);
});

test("send: fixed test-system URL, dry files use ?dry=1, GitHub token only in the header", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ ok: true, results: [] }), { headers: { "content-type": "application/json" } }); };
  await sendFile("intake/a-1.json", JSON.parse(good), { token: "gh.jwt.x", fetchImpl });
  await sendFile("intake/a-1.dry.json", JSON.parse(good), { token: "gh.jwt.x", fetchImpl });
  assert.equal(calls[0].url, INTAKE_URL); assert.ok(INTAKE_URL.startsWith("https://staging.norxcraftingmovement.com/"));
  assert.equal(calls[1].url, INTAKE_URL + "?dry=1");
  assert.equal(calls[0].init.headers.Authorization, "Bearer gh.jwt.x");
  assert.ok(!calls[0].init.body.includes("gh.jwt.x"));
  await assert.rejects(sendFile("intake/a-1.json", {}, { token: "", fetchImpl }), /missing/);
});

test("GitHub token: asked with the intake audience; outside Actions it is refused", async () => {
  let asked;
  const v = await githubToken({ ACTIONS_ID_TOKEN_REQUEST_URL: "https://gh.example/token?x=1", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "req" },
    async (u, i) => { asked = { u, i }; return new Response(JSON.stringify({ value: "signed" })); });
  assert.equal(v, "signed"); assert.match(asked.u, /&audience=norx-intake-staging$/); assert.equal(asked.i.headers.Authorization, "bearer req");
  await assert.rejects(githubToken({}), /not available/);
});

test("feed: read only to the fixed test URL with ?feed=1; ideas and articles become log lines the writer reads", async () => {
  let seen;
  const r = await readFeed({ token: "t", fetchImpl: async (u, i) => { seen = [u, i]; return new Response(JSON.stringify({ ok: true, ideas: [], journal: [] }), { headers: { "content-type": "application/json" } }); } });
  assert.equal(seen[0], INTAKE_URL + "?feed=1"); assert.equal(seen[1].method, "POST"); assert.equal(seen[1].body, undefined); assert.equal(seen[1].redirect, "manual");
  assert.equal(r.status, 200);
  await assert.rejects(readFeed({}), /token missing/);
  assert.deepEqual(feedLines({ ideas: [{ id: "idea-abcdefghij", title: "เส้นทาง\nที่ผมชอบ", kind: "routes", author: "แมน", note: "ขึ้นชัน\n\nจอดรถที่วัด", link: "https://x.example/p" }, { id: "idea-bbbbbbbbbb", title: "เรื่องสอง", kind: null, author: "NORX", note: null, link: null }],
    journal: [{ id: "a1", status: "returned", feedback: "เพิ่ม\nจุดน้ำ" }, { id: "a2", status: "published" }] }), [
    "  idea idea-abcdefghij: เส้นทาง ที่ผมชอบ · routes · by แมน", "    note: ขึ้นชัน จอดรถที่วัด", "    link: https://x.example/p",
    "  idea idea-bbbbbbbbbb: เรื่องสอง · any · by NORX", "  journal a1: returned: เพิ่ม จุดน้ำ", "  journal a2: published"]);
});
