import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/events-worker.mjs";
import { parseClick } from "../src/site-clicks.mjs";
const live = "https://norxcraftingmovement.com";
const preview = "https://candidate-x-norx-crafting-movement.norx-craftingmovement.workers.dev";
function env() {
  const points = [];
  return { points, CLICK_TRACKING: "1", CLICKS: { writeDataPoint: p => points.push(p) },
    ASSETS: { fetch: async () => new Response("static") } };
}
const post = (e, host, body, origin = host) => worker.fetch(new Request(host + "/api/events/click", {
  method: "POST", headers: { Origin: origin, "Content-Type": "text/plain" },
  body: typeof body === "string" ? body : JSON.stringify(body) }), e);

test("real site stores one count with button, page and link tag only", async () => {
  const e = env();
  const r = await post(e, live, { k: "signup_open", p: "/events/", s: "fb-1212" });
  assert.equal(r.status, 204);
  assert.deepEqual(e.points, [{ blobs: ["signup_open", "/events/", "fb-1212"], doubles: [1], indexes: ["signup_open"] }]);
});
test("preview sites, other origins and switched-off tracking store nothing", async () => {
  const e = env();
  assert.equal((await post(e, preview, { k: "add", p: "/home-terrain/" })).status, 204);
  assert.equal((await post(e, live, { k: "add", p: "/home-terrain/" }, "https://evil.example")).status, 204);
  e.CLICK_TRACKING = "0";
  assert.equal((await post(e, live, { k: "add", p: "/home-terrain/" })).status, 204);
  assert.equal(e.points.length, 0);
});
test("rejects unknown buttons, odd paths, long tags and junk", async () => {
  const e = env();
  for (const body of [{ k: "phone", p: "/" }, { k: "add", p: "https://x.example/" },
    { k: "add", p: "/", s: "x".repeat(40) }, { k: "add", p: "/", s: "Bad Tag" }, "not json", "x".repeat(500)])
    assert.equal((await post(e, live, body)).status, 204);
  assert.equal(e.points.length, 0);
  assert.equal(parseClick('{"k":"checkout","p":"/cart/index.html"}').p, "/cart/");
});
test("only POST, and other routes still reach the site files", async () => {
  const e = env();
  assert.equal((await worker.fetch(new Request(live + "/api/events/click"), e)).status, 405);
  assert.equal(await (await worker.fetch(new Request(live + "/events/"), e)).text(), "static");
});
