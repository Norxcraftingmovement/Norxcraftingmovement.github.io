// [Claude] Another group's run (Jira KAN-20, layout A, 21 Dec 2026): the admin copy of the catalog accepts it the same way as the website copy.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanContent, EventInputError, typeOf } from "../src/event-catalog.mjs";

const raw = (o = {}) => ({ type: "other", title: "ทดสอบวิ่งเช้า 5K", organizer: "กลุ่มสมมติ", sourceUrl: "https://www.facebook.com/example/posts/1", date: "2027-01-10", ...o });
test("catalog: other-group run needs organiser and https post link; unknown boxes stay empty", () => {
  const c = cleanContent(raw());
  assert.equal(typeOf(c), "other"); assert.equal(c.kind, ""); assert.equal(c.fee, null);
  assert.throws(() => cleanContent(raw({ sourceUrl: "" })), EventInputError);
  assert.throws(() => cleanContent(raw({ organizer: "" })), EventInputError);
  assert.equal(c.gift, undefined, "no check-in gift for another group's run");
});
test("admin form: the other-group fields exist and every id the script uses is in the page", () => {
  const html = readFileSync(new URL("../admin-ui/event-manager.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../admin-ui/event-manager-app.mjs", import.meta.url), "utf8");
  for (const id of [...js.matchAll(/\$\("([a-zA-Z-]+)"\)/g)].map((m) => m[1])) assert.match(html, new RegExp('id="' + id + '"'), "missing #" + id);
  assert.match(html, /data-type="other"/); assert.match(html, /name="type" value="other"/); assert.match(html, /name="kind" value=""/);
  assert.doesNotMatch(html + js, /[→←↗↓]/);
  // แมน's Local Run Clubs direction (22 Dec 2026): no dividing words in the form either.
  assert.doesNotMatch(html + js, /กลุ่มอื่น|ผู้จัด/); assert.match(html, /<strong>Community Run<\/strong>/); assert.match(html, />ชื่อคลับหรือคนชวน</);
});
