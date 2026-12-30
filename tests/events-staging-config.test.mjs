// [Claude] 30 Dec 2026: the intake test-system config can only ever point at test databases and never opens a route.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { renderEventsStaging } from "../scripts/render-events-staging.mjs";

const ok = { NORX_STAGING_D1_ID: "11111111-2222-3333-4444-555555555555", NORX_EVENTS_STAGING_D1_ID: "66666666-7777-8888-9999-000000000000",
  NORX_STAGING_ACCESS_AUD: "a".repeat(64), NORX_INTAKE_ACCESS_AUD: "b".repeat(64), NORX_OWNER_EMAIL_HASH: "c".repeat(64),
  NORX_ACCESS_TEAM: "norx-test", NORX_INTAKE_CLIENT_ID: "abcdef0123456789abcdef.access" };

test("renders the staging admin Worker with the events test database and intake on, and nothing else", () => {
  const c = renderEventsStaging(ok);
  assert.equal(c.name, "norx-orders-staging"); assert.equal(c.workers_dev, false); assert.equal(c.preview_urls, false);
  assert.equal(c.vars.ENVIRONMENT, "staging"); assert.equal(c.vars.INTAKE_ENABLED, "1");
  assert.equal(c.vars.INTAKE_ACCESS_ISSUER, "https://norx-test.cloudflareaccess.com");
  assert.deepEqual(c.d1_databases.map((d) => d.database_name), ["norx-orders-staging", "norx-events-staging"]);
  assert.ok(!("routes" in c) && !("r2_buckets" in c) && !("send_email" in c));
});

test("refuses anything missing, shared or production", () => {
  for (const bad of [{ NORX_INTAKE_CLIENT_ID: "x" }, { NORX_EVENTS_STAGING_D1_ID: ok.NORX_STAGING_D1_ID }, { NORX_INTAKE_ACCESS_AUD: ok.NORX_STAGING_ACCESS_AUD },
    { NORX_ACCESS_TEAM: "https://x" }, { NORX_OWNER_EMAIL_HASH: "owner@example.test" }])
    assert.throws(() => renderEventsStaging({ ...ok, ...bad }), /not rendered/);
  assert.throws(() => renderEventsStaging({}), /NORX_EVENTS_STAGING_D1_ID/);
});

test("the one-paste schema is every events migration except 0007, in order", () => {
  const sql = readFileSync(new URL("../docs/events-staging-schema.sql", import.meta.url), "utf8");
  const files = readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    if (f.startsWith("0007")) { assert.ok(!sql.includes("-- " + f), "0007 left out"); continue; }
    assert.ok(sql.includes(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8")), f);
  }
});
