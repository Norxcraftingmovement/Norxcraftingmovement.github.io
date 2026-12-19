import test from "node:test";
import assert from "node:assert/strict";
import pub from "../src/orders-public-worker.mjs";
import { checkTurnstile, SITEVERIFY_URL, MSG_BOT, MSG_BOT_DOWN, MSG_ORIGIN } from "../src/orders-botcheck.mjs";
import { setupV1, orderInput, NOW } from "./helpers/orders-env.mjs";
const ORIGIN = "https://norxcraftingmovement.com", U = "https://orders.test/api/orders";
const realNow = Date.now, realFetch = globalThis.fetch;
const withClock = async (ms, f) => { Date.now = () => ms; try { return await f(); } finally { Date.now = realNow; } };
const TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
const post = (env, body, { origin = ORIGIN, headers = {} } = {}) => pub.fetch(new Request(U, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8", ...(origin ? { Origin: origin } : {}), ...headers }, body: JSON.stringify(body) }), env, { waitUntil() {} });
const count = (sqlite) => sqlite.prepare("SELECT COUNT(*) n FROM orders").get().n;
// Fake Cloudflare siteverify: records what was sent, answers what the test says.
function fakeSiteverify(answer) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), SITEVERIFY_URL);
    calls.push(Object.fromEntries(init.body.entries()));
    if (answer instanceof Error) throw answer;
    return new Response(JSON.stringify(answer), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return calls;
}
test.afterEach(() => { globalThis.fetch = realFetch; });

test("origin lock: a submit from another site, or with no Origin, saves nothing", async () => {
  const { env, sqlite } = await setupV1();
  await withClock(NOW, async () => {
    for (const origin of ["https://evil.test", "http://norxcraftingmovement.com", "https://norxcraftingmovement.com.evil.test", null]) {
      const b = await (await post(env, { action: "submit", order: orderInput() }, { origin })).json();
      assert.deepEqual([b.ok, b.error], [false, MSG_ORIGIN], String(origin));
    }
    assert.equal(count(sqlite), 0);
    assert.equal((await (await post(env, { action: "submit", order: orderInput() })).json()).ok, true);
    assert.equal(count(sqlite), 1);
  });
});

test("origin lock stays off when ORDERS_PUBLIC_ORIGINS is not set (no change to today's behaviour)", async () => {
  const { env, sqlite } = await setupV1(); delete env.ORDERS_PUBLIC_ORIGINS;
  await withClock(NOW, async () => {
    assert.equal((await (await post(env, { action: "submit", order: orderInput() }, { origin: null })).json()).ok, true);
    assert.equal(count(sqlite), 1);
  });
});

test("Turnstile off until BOTH keys exist: config has no site key, submits need no token", async () => {
  const { env, sqlite } = await setupV1(); env.TURNSTILE_SITE_KEY = "site-key-only";
  globalThis.fetch = async () => { throw new Error("siteverify must not be called"); };
  await withClock(NOW, async () => {
    const g = await (await pub.fetch(new Request(U), env, {})).json();
    assert.equal("turnstileSiteKey" in g, false);
    assert.equal((await (await post(env, { action: "submit", order: orderInput() })).json()).ok, true);
    assert.equal(count(sqlite), 1);
  });
});

test("Turnstile on: config shows the public site key only (never the secret)", async () => {
  const { env } = await setupV1(); env.TURNSTILE_SITE_KEY = "0x-public-site-key"; env.TURNSTILE_SECRET = "0x-very-secret";
  await withClock(NOW, async () => {
    const raw = await (await pub.fetch(new Request(U), env, {})).text();
    assert.equal(JSON.parse(raw).turnstileSiteKey, "0x-public-site-key");
    assert.equal(raw.includes("0x-very-secret"), false);
  });
});

test("Turnstile on: missing or rejected token saves nothing; a confirmed token from our own site saves the order", async () => {
  const { env, sqlite } = await setupV1(); env.TURNSTILE_SITE_KEY = "0x-site"; env.TURNSTILE_SECRET = "0x-secret";
  await withClock(NOW, async () => {
    let calls = fakeSiteverify({ success: true, hostname: "norxcraftingmovement.com" });
    for (const tok of [undefined, "", 123, "short", "x".repeat(3000)]) {
      const b = await (await post(env, { action: "submit", order: orderInput(), turnstile: tok })).json();
      assert.deepEqual([b.ok, b.error], [false, MSG_BOT], String(tok));
    }
    assert.equal(calls.length, 0, "bad tokens never reach Cloudflare");
    calls = fakeSiteverify({ success: false, "error-codes": ["invalid-input-response"] });
    assert.deepEqual(await (await post(env, { action: "submit", order: orderInput(), turnstile: TOKEN })).json(), { ok: false, error: MSG_BOT });
    calls = fakeSiteverify({ success: true, hostname: "evil.test" });
    assert.equal((await (await post(env, { action: "submit", order: orderInput(), turnstile: TOKEN })).json()).error, MSG_BOT, "token made on another site");
    assert.equal(count(sqlite), 0);
    calls = fakeSiteverify({ success: true, hostname: "norxcraftingmovement.com" });
    const ok = await (await post(env, { action: "submit", order: orderInput(), turnstile: TOKEN }, { headers: { "CF-Connecting-IP": "203.0.113.7" } })).json();
    assert.equal(ok.ok, true);
    assert.deepEqual(calls, [{ secret: "0x-secret", response: TOKEN, remoteip: "203.0.113.7" }]);
    assert.equal(count(sqlite), 1);
  });
});

test("Turnstile on: Cloudflare unreachable means refuse (fail closed) with a try-again message, nothing saved", async () => {
  const { env, sqlite } = await setupV1(); env.TURNSTILE_SITE_KEY = "0x-site"; env.TURNSTILE_SECRET = "0x-secret";
  const orig = console.error; console.error = () => {};
  try {
    await withClock(NOW, async () => {
      fakeSiteverify(new Error("network down"));
      assert.deepEqual(await (await post(env, { action: "submit", order: orderInput(), turnstile: TOKEN })).json(), { ok: false, error: MSG_BOT_DOWN });
      globalThis.fetch = async () => new Response("oops", { status: 500 });
      assert.equal((await (await post(env, { action: "submit", order: orderInput(), turnstile: TOKEN })).json()).error, MSG_BOT_DOWN);
    });
  } finally { console.error = orig; }
  assert.equal(count(sqlite), 0);
});

test("the token and the secret are never written to the log", async () => {
  const env = { TURNSTILE_SITE_KEY: "0x-site", TURNSTILE_SECRET: "0x-secret-zzz" }, logged = [];
  const orig = console.error; console.error = (...a) => logged.push(a.join(" "));
  try {
    await assert.rejects(checkTurnstile(env, TOKEN, new Request(U), { fetchImpl: async () => { throw new Error("down"); } }));
  } finally { console.error = orig; }
  assert.equal(logged.some((l) => l.includes(TOKEN) || l.includes("0x-secret-zzz")), false);
});
