import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { syncShirtReport } from "../src/orders-shirt-report.mjs";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const now = Date.parse("2026-12-02T02:00:00Z");

function fixture(t, options = {}) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync(new URL("../migrations/orders/0001_core.sql", import.meta.url), "utf8"));
  db.exec(`
    INSERT OR REPLACE INTO meta(key,value) VALUES ('environment','staging');
    INSERT INTO rounds(id,code,name,opens_at,closes_at,payment_due_at,deliveries,ready_text)
    VALUES (1,'ROUND-X','Fixture','2026-12-01T00:00:00.000Z','2026-12-02T00:00:00.000Z',
      '2026-12-03T00:00:00.000Z','[]','Estimate only');
    INSERT INTO orders(id,order_no,round_id,customer_name,customer_phone,source,delivery,
      subtotal_baht,shipping_baht,total_baht,payment_status,fulfillment_status,is_test)
    VALUES (1,'=FIXTURE',1,'Private name','Private phone','manual','ship',1,0,1,'confirmed','ready_ship',0),
      (2,'DEFERRED',1,'Private name','Private phone','manual','event',1,0,1,'deferred_on_site','received',0),
      (3,'TEST-ONLY',1,'Private name','Private phone','manual','ship',1,0,1,'confirmed','shipped',1);
    INSERT INTO products(id,slug,name,fit,fit_name) VALUES (1,'fixture','Fixture','regular','Regular');
    INSERT INTO order_items(order_id,product_id,sleeve,size,qty,unit_price_baht,line_total_baht,
      product_name,fit,fit_name,production_status)
    VALUES (2,1,'short','S',1,1,1,'Fixture','regular','Regular','batched');
  `);
  if (options.empty) db.exec("UPDATE orders SET is_test=1");
  const env = {
    ENVIRONMENT: "staging", ORDERS_DB_LABEL: options.label ?? "staging",
    ORDERS_DB: { prepare(sql) {
      assert.match(sql, /^SELECT/);
      const statement = db.prepare(sql);
      return {
        first: async () => statement.get(),
        all: async () => ({ success: true, results: statement.all() }),
      };
    } },
    REPORT_SPREADSHEET_ID: "fixture", REPORT_TAB_ID: "12",
    GOOGLE_SHEETS_SERVICE_ACCOUNT: JSON.stringify({
      client_email: "report@example.test",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
    }),
  };
  const calls = [];
  const request = async (url, init) => {
    calls.push({ url, init });
    if (calls.length === 1) {
      assert.equal(new URL(url).hostname, "oauth2.googleapis.com");
      const claims = JSON.parse(Buffer.from(init.body.get("assertion").split(".")[1], "base64url"));
      assert.equal(claims.iss, "report@example.test");
      assert.equal(claims.exp - claims.iat, 600);
      return Response.json({ access_token: "fixture" });
    }
    assert.equal(init.headers.Authorization, "Bearer fixture");
    if (calls.length === 2) return Response.json({ sheets: [{ properties: {
      sheetId: 12, title: options.title ?? "สถานะเสื้อ", gridProperties: { rowCount: options.rowCount ?? 1000 },
    } }] });
    return new Response(null, { status: options.writeStatus ?? 200 });
  };
  return { calls, sync: () => syncShirtReport(env, { now, request }) };
}

test("sync selects live rows and publishes five text cells in one atomic write", async t => {
  const { calls, sync } = fixture(t, { rowCount: 6 });
  assert.equal(await sync(), 2);
  const write = JSON.parse(calls[2].init.body);
  assert.deepEqual(write.requests[0], { appendDimension: { sheetId: 12, dimension: "ROWS", length: 2 } });
  const update = write.requests[1].updateCells;
  assert.deepEqual(update.range, { sheetId: 12, startRowIndex: 5, endRowIndex: 8, startColumnIndex: 0, endColumnIndex: 5 });
  assert.deepEqual(update.rows.map(row => row.values.map(cell => cell.userEnteredValue.stringValue)), [
    ["=FIXTURE", "ROUND-X", "รอจัดส่ง", "จัดส่ง", ""],
    ["DEFERRED", "ROUND-X", "กำลังผลิต", "รับที่งานกิจกรรม", ""],
  ]);
  assert.equal(write.requests[2].updateCells.rows[1].values[0].userEnteredValue.stringValue, "2026-12-02 09:00 (ไทย)");
  assert.doesNotMatch(calls[2].init.body, /Private|Estimate only|TEST-ONLY/);
});

test("empty successful snapshot clears old report rows", async t => {
  const { calls, sync } = fixture(t, { empty: true });
  assert.equal(await sync(), 0);
  const update = JSON.parse(calls[2].init.body).requests[0].updateCells;
  assert.deepEqual(update.rows, []);
  assert.equal(update.range.endRowIndex, 1000);
});

test("wrong environment stops before external requests", async t => {
  const { calls, sync } = fixture(t, { label: "production" });
  await assert.rejects(sync, /database environment mismatch/);
  assert.equal(calls.length, 0);
});

test("wrong tab stops before sheet writes", async t => {
  const { calls, sync } = fixture(t, { title: "Wrong sheet" });
  await assert.rejects(sync, /Expected report tab not found/);
  assert.equal(calls.length, 2);
});

test("Google write failure is surfaced without clearing separately", async t => {
  const { calls, sync } = fixture(t, { writeStatus: 503 });
  await assert.rejects(sync, /spreadsheet update failed/);
  assert.equal(calls.length, 3);
});
