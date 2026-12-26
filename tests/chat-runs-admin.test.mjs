// [Claude] 26 Dec 2026 (แมน approved the mockup, "โอเคเลย"): the admin copy of the catalog and the admin form for
// group-chat Community Runs, a poster on a Community Run, and runs sent in from the public "ส่งนัดวิ่ง" form.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanContent, EventInputError } from "../src/event-catalog.mjs";

const raw = (o = {}) => ({ type: "other", title: "ซ้อมยาววันอาทิตย์", organizer: "กลุ่มวิ่งเทิง", sourceUrl: "https://www.facebook.com/example/posts/1", date: "2027-01-03", ...o });
test("catalog (admin copy): a group-chat run needs no post link; a club post still does", () => {
  const chat = cleanContent(raw({ source: "chat", sourceUrl: "" }));
  assert.equal(chat.source, "chat"); assert.equal(chat.sourceUrl, "");
  assert.equal(cleanContent(raw()).source, "post", "no source = a club's post, as before");
  assert.throws(() => cleanContent(raw({ sourceUrl: "" })), EventInputError);
  assert.throws(() => cleanContent(raw({ source: "chat", sourceUrl: "http://x.test/a" })), EventInputError, "a link given anyway must still be https");
});
test("catalog (admin copy): saving the form keeps who sent a run in", () => {
  const src = readFileSync(new URL("../src/event-catalog.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(cur\.content\?\.submission\) content\.submission = cur\.content\.submission;/);
});
test("admin form: source choice, card preview, poster for a Community Run, sent-in box", () => {
  const html = readFileSync(new URL("../admin-ui/event-manager.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../admin-ui/event-manager-app.mjs", import.meta.url), "utf8");
  for (const id of ["o-source-post", "o-source-chat", "o-preview", "sent-box", "sent-contact", "sent-at", "sent-publish", "sent-edit", "sent-reject"]) assert.match(html, new RegExp('id="' + id + '"'));
  assert.match(html, /name="o-source" value="post" checked/); assert.match(html, /name="o-source" value="chat"/);
  assert.match(js, /"ทักถามที่เพจ NORX"/); assert.match(js, /แจ้งผ่าน NORX/);
  assert.match(js, /\$\("poster-box"\)\.hidden = false/, "the poster box shows for every kind of run");
  assert.match(js, /sourceNow\(\) === "post" \? \[\["o-sourceUrl"/, "the post link is required only for a club's post");
  assert.doesNotMatch(html + js, /จัด/, "no จัด in the words (แมน 24 Dec 2026)");
  assert.doesNotMatch(html + js, /[→←↗↓]/);
});
