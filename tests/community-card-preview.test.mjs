// [Claude] Section 9 card preview uses a copy of the website's communityCard(): same markup as the Community page.
import test from "node:test";
import assert from "node:assert/strict";
import { communityCard, cardDate, cardTitle } from "../admin-ui/community-card.mjs";

test("preview card: Mae Mon markup, escaped text, only https Facebook links", () => {
  const html = communityCard({ slug: "demo", title: "Doi <Pang> Khon 12K", date: "2026-12-20", area: "เมืองเชียงราย", story: "บรรทัดแรก\nบรรทัดสอง",
    tags: ["12K", "Trail"], fbUrl: "javascript:alert(1)", credit: "ทีม A", photos: [{ url: "/p/1", alt: "", w: 1600, h: 1200 }, { url: "/p/2", alt: "รูป", w: null, h: null }] });
  assert.match(html, /^<article class="run" id="run-demo" data-from="admin">/);
  assert.match(html, /Doi &lt;Pang&gt; Khon 12K\./);
  assert.match(html, /run-gallery n2/);
  assert.match(html, /บรรทัดแรก<br>บรรทัดสอง/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /width="1600" height="1200"/);
  assert.equal(cardDate("2026-12-20"), "20 ธ.ค. 2026");
  assert.equal(cardTitle("A!"), "A!");
});
