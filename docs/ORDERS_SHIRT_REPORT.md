# Orders V2 shirt report

A separate scheduled Worker reads the V2 D1 database and refreshes the private Google Sheets report on the `สถานะเสื้อ` tab. The template schedules a daily run at 09:00 Asia/Bangkok (02:00 UTC). The Worker has no HTTP handler, public URL, or Access policy. Its SQL only reads D1 and excludes test orders.

One row per order contains the order number, round code, shirt status, delivery method and scheduled shipping date. The date stays blank because V2 has no structured per-order appointment. The round's estimated readiness window and the actual dispatch timestamp do not establish an appointment. Production status accounts for pay-on-site orders whose items have already been batched. Sheets cells are written as literal text. Each successful write replaces A6:E and updates B2:B3 together. An unsuccessful read or rejected write leaves the last verified snapshot and timestamp in place. Check the Worker execution result and timestamp to detect a missed refresh.

## Staging and release

- Enable the Google Sheets API for a dedicated Google service account. Share only the report destination with it as Editor. Share the live report with Luna's Google identity as Viewer. Keep both Sheets restricted to named identities.
- Use a private copy of `wrangler.orders-shirt-report.jsonc` with the verified D1 ID. Configure `REPORT_SPREADSHEET_ID`, `REPORT_TAB_ID` and `GOOGLE_SHEETS_SERVICE_ACCOUNT` on the report Worker. The last value is the service account JSON stored as a Cloudflare secret. Keep key material and real IDs out of source and chat. Use separate staging credentials and a separate staging spreadsheet with the report tab and header in rows 1–5.
- Run `node --test tests/orders-shirt-report.test.mjs` locally. With staging credentials configured, invoke a staging scheduled event and verify the sheet against synthetic orders. Include a rerun with fewer orders to check that obsolete rows disappear and a failed write to check that the successful timestamp remains. Compare the output with the admin status for a deferred payment whose shirt is already in production.
- After explicit approval of the production deploy, use the production D1 binding and the dedicated live report spreadsheet. Confirm the configured cron, the first successful execution and the count/readback of the five report columns. Keep evidence to counts and status labels.
- To stop refreshing, remove this Worker's cron or roll back its deployment and remove the cron. Retain the last report and mark it as paused. Revoke the service account's report access if retiring the job.
