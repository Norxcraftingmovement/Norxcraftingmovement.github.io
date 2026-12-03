import { DELIVERY, toLegacy } from "./orders-core.mjs";
import { environmentGuard } from "./orders-guard.mjs";

const statusLabels = {
  in_production: "กำลังผลิต",
  qc: "ตรวจคุณภาพ",
  ready_pickup: "รอนัดรับ",
  ready_ship: "รอจัดส่ง",
  shipped: "จัดส่งแล้ว",
  completed: "ส่งมอบแล้ว",
  cancelled: "ยกเลิก",
};

const reportQuery = `SELECT o.order_no, r.code AS round_code, o.delivery,
    o.fulfillment_status, o.payment_status,
    EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id
      AND i.production_status IN ('batched','produced','received')) AS started_production
  FROM orders o JOIN rounds r ON r.id=o.round_id
  WHERE o.is_test=0
  ORDER BY r.id DESC, o.created_at DESC, o.order_no`;

const tokenEndpoint = "https://oauth2.googleapis.com/token";
const sheetsScope = "https://www.googleapis.com/auth/spreadsheets";
const encoder = new TextEncoder();

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function authorize(env, request, now) {
  const { client_email, private_key } = JSON.parse(env.GOOGLE_SHEETS_SERVICE_ACCOUNT);
  const pem = private_key.replace(/-----[^-]+-----|\s/g, "");
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(pem), c => c.charCodeAt(0)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const iat = Math.floor(now / 1000);
  const claims = { iss: client_email, scope: sheetsScope, aud: tokenEndpoint, iat, exp: iat + 600 };
  const jwtBody = [JSON.stringify({ alg: "RS256", typ: "JWT" }), JSON.stringify(claims)]
    .map(part => base64url(encoder.encode(part))).join(".");
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(jwtBody));
  const response = await request(tokenEndpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwtBody + "." + base64url(new Uint8Array(signature)),
    }),
  });
  if (!response.ok) throw new Error("Google authorization failed");
  const { access_token: accessToken } = await response.json();
  if (!accessToken) throw new Error("Google authorization returned no access token");
  return { Authorization: "Bearer " + accessToken };
}

function reportRow(order) {
  let status = statusLabels[order.fulfillment_status];
  if (order.fulfillment_status === "received") {
    if (order.payment_status === "confirmed" || order.payment_status === "deferred_on_site") {
      status = order.started_production ? "กำลังผลิต" : "รอส่งผลิต";
    } else {
      status = order.payment_status === "slip_received" ? "รอตรวจยอด" : toLegacy(order.payment_status, "received");
    }
  }
  const delivery = DELIVERY[order.delivery];
  if (!order.order_no || !order.round_code || !delivery || !status) throw new Error("Invalid report row");
  // V2 has a round readiness estimate but no structured per-order shipping appointment.
  return [order.order_no, order.round_code, status, delivery, ""];
}

const cells = values => ({ values: values.map(stringValue => ({ userEnteredValue: { stringValue } })) });

export async function syncShirtReport(env, { request = fetch, now = Date.now() } = {}) {
  if (!await environmentGuard(env)) throw new Error("Report database environment mismatch");

  const sheetId = Number(env.REPORT_TAB_ID);
  if (!/^[\w-]+$/.test(env.REPORT_SPREADSHEET_ID ?? "") ||
      !/^\d+$/.test(env.REPORT_TAB_ID ?? "") || !Number.isSafeInteger(sheetId)) {
    throw new Error("Invalid report spreadsheet configuration");
  }

  const result = await env.ORDERS_DB.prepare(reportQuery).all();
  if (result.success !== true || !Array.isArray(result.results)) throw new Error("Report query failed");
  const rows = result.results.map(order => cells(reportRow(order)));
  const headers = await authorize(env, request, now);
  const url = "https://sheets.googleapis.com/v4/spreadsheets/" + env.REPORT_SPREADSHEET_ID;
  const metadata = await request(url + "?fields=sheets(properties(sheetId,title,gridProperties(rowCount)))", { headers });
  if (!metadata.ok) throw new Error("Cannot read report spreadsheet");
  const { sheets } = await metadata.json();
  const tab = sheets?.find(sheet => sheet.properties.sheetId === sheetId)?.properties;
  if (tab?.title !== "สถานะเสื้อ" || !Number.isInteger(tab.gridProperties?.rowCount)) {
    throw new Error("Expected report tab not found");
  }

  const rowCount = tab.gridProperties.rowCount;
  const requests = [];
  if (rowCount < rows.length + 6) {
    requests.push({ appendDimension: { sheetId, dimension: "ROWS", length: rows.length + 6 - rowCount } });
  }
  requests.push(
    { updateCells: {
      range: { sheetId, startRowIndex: 5, endRowIndex: Math.max(rowCount, rows.length + 6), startColumnIndex: 0, endColumnIndex: 5 },
      rows,
      fields: "userEnteredValue",
    } },
    { updateCells: {
      start: { sheetId, rowIndex: 1, columnIndex: 1 },
      rows: [cells(["อัปเดตแล้ว"]), cells([new Date(now + 25_200_000).toISOString().slice(0, 16).replace("T", " ") + " (ไทย)"])],
      fields: "userEnteredValue",
    } },
  );
  const response = await request(url + ":batchUpdate", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ requests }),
  });
  if (!response.ok) throw new Error("Report spreadsheet update failed");
  return rows.length;
}

export default {
  async scheduled(_controller, env) {
    try {
      const count = await syncShirtReport(env);
      console.log("Orders shirt report rows updated", count);
    } catch {
      // Keep credentials, spreadsheet ids and order details out of runtime logs.
      throw new Error("Orders shirt report sync failed");
    }
  },
};
