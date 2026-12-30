// [Claude] 30 Dec 2026: the intake test-system config can only ever point at test databases and never opens a route.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { renderEventsStaging } from "../scripts/render-events-staging.mjs";

const ok = { NORX_STAGING_D1_ID: "11111111-2222-3333-4444-555555555555", NORX_EVENTS_STAGING_D1_ID: "66666666-7777-8888-9999-000000000000",
  NORX_STAGING_ACCESS_AUD: "a".repeat(64), NORX_INTAKE_ACCESS_AUD: "b".repeat(64), NORX_OWNER_EMAIL_HASH: "c".repeat(64),
  NORX_ACCESS_TEAM: "norx-test", NORX_INTAKE_CLIENT_ID: "abcdef0123456789abcdef.access" };

test("renders the staging admin Worker with the intake on and the events tables in the same test database, and nothing else", () => {
  const c = renderEventsStaging(ok);
  assert.equal(c.name, "norx-orders-staging"); assert.equal(c.workers_dev, false); assert.equal(c.preview_urls, false);
  assert.equal(c.vars.ENVIRONMENT, "staging"); assert.equal(c.vars.INTAKE_ENABLED, "1"); assert.equal(c.vars.EVENTS_DB_LABEL, "staging", "review P0: events database labelled staging");
  assert.deepEqual(c.d1_databases.map((d) => [d.binding, d.database_name, d.database_id]),
    [["ORDERS_DB", "norx-orders-staging", ok.NORX_STAGING_D1_ID], ["EVENTS_DB", "norx-orders-staging", ok.NORX_STAGING_D1_ID]]);
  assert.ok(!("routes" in c) && !("send_email" in c));
  assert.deepEqual(c.r2_buckets, [{ binding: "PRODUCT_MEDIA", bucket_name: "norx-product-content-staging" }, { binding: "EVENT_MEDIA", bucket_name: "norx-product-content-staging" }], "keeps the staging pictures bucket; test posters go there too, never the live bucket");
  assert.equal(c.vars.WEBSITE_MANAGEMENT_ENABLED, "1");
  assert.ok(!("ORDERS_PRINT_ACCESS_AUD" in c.vars));
  const p = renderEventsStaging({ ...ok, NORX_PRINT_ACCESS_AUD: "d".repeat(64), NORX_PRINTER_EMAIL_HASHES: "e".repeat(64) });
  assert.equal(p.vars.ORDERS_PRINT_ACCESS_AUD, "d".repeat(64)); assert.equal(p.vars.ORDERS_PRINTER_EMAIL_HASHES, "e".repeat(64));
  assert.throws(() => renderEventsStaging({ ...ok, NORX_PRINT_ACCESS_AUD: ok.NORX_STAGING_ACCESS_AUD, NORX_PRINTER_EMAIL_HASHES: "e".repeat(64) }), /own AUD/);
});

test("refuses anything missing, shared or production", () => {
  for (const bad of [{ NORX_STAGING_D1_ID: "x" }, { NORX_STAGING_D1_ID: "7c78c89c-533e-43f1-9267-f0521a7068d5" }, { NORX_STAGING_ACCESS_AUD: "aud" },
    { NORX_OWNER_EMAIL_HASH: "owner@example.test" }])
    assert.throws(() => renderEventsStaging({ ...ok, ...bad }), /not rendered/);
  assert.throws(() => renderEventsStaging({}), /NORX_STAGING_D1_ID/);
});

test("the one-paste schema is every events migration except 0007, in order", () => {
  const sql = readFileSync(new URL("../docs/events-staging-schema.sql", import.meta.url), "utf8");
  const files = readdirSync(new URL("../migrations/events/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    if (f.startsWith("0007")) { assert.ok(!sql.includes("-- " + f), "0007 left out"); continue; }
    assert.ok(sql.includes(readFileSync(new URL("../migrations/events/" + f, import.meta.url), "utf8")), f);
  }
});

test("the first-use schema is the same SQL, statement by statement, and builds the same tables", async () => {
  const { EVENTS_SCHEMA } = await import("../src/generated/events-staging-schema.mjs");
  const { schemaFiles } = await import("../scripts/build-events-staging-schema.mjs");
  assert.deepEqual(EVENTS_SCHEMA, schemaFiles(), "generated file is up to date");
  const { DatabaseSync } = await import("node:sqlite");
  const a = new DatabaseSync(":memory:"), b = new DatabaseSync(":memory:");
  a.exec(readFileSync(new URL("../docs/events-staging-schema.sql", import.meta.url), "utf8"));
  for (const f of EVENTS_SCHEMA) for (const st of f.statements) b.exec(st);
  const noComments = (sql) => String(sql).split("\n").filter((l) => !/^\s*--/.test(l)).join("\n");
  const shape = (d) => d.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY name").all().map((r) => ({ ...r, sql: noComments(r.sql) }));
  assert.deepEqual(shape(b), shape(a));
});
