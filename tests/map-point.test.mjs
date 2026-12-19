import test from "node:test";
import assert from "node:assert/strict";
import { pointFromText, plusCodePoint, resolvePoint } from "../src/map-point.mjs";
import { withMeetPoint } from "../src/event-manager.mjs";

// แมน: "ได้นะ ทำวันนี้เลย" (19 Dec 2026): the meet-point field takes a Google Maps link as well as numbers.
const SHORT = "https://maps.app.goo.gl/i5VZ4Cfwgu5yfUKC7?g_st=ic";
const TARGET = "https://www.google.com/maps?q=VJWC+M84+%E0%B8%A5%E0%B8%B2%E0%B8%99%E0%B8%81%E0%B8%B2%E0%B8%87&ftid=0x30d7190062b2833b:0xe5eb0cc89d56426&entry=gps";
const redirectTo = (loc) => { const seen = []; const f = async (u, o) => { seen.push([u, o?.redirect]); return { headers: new Map([["location", loc]]) }; }; f.seen = seen; return f; };

test("numbers, the place's own !3d!4d, q=lat,lng and Plus Codes become lat, lng", () => {
  assert.equal(pointFromText("19.897816, 99.619293"), "19.897816, 99.619293");
  assert.equal(pointFromText("https://www.google.com/maps/place/x/data=!4m7!3m6!8m2!3d19.8994751!4d99.6210147!16s"), "19.899475, 99.621015");
  assert.equal(pointFromText("https://maps.google.com/?q=19.9,99.62"), "19.900000, 99.620000");
  assert.equal(pointFromText(TARGET), "19.896638, 99.620828", "short Plus Code in q, recovered near Chiang Rai");
  assert.equal(plusCodePoint("7MFXVJWC+M84"), "19.896638, 99.620828", "full Plus Code");
  assert.equal(plusCodePoint("WJ29+8W"), "19.900812, 99.619812");
  assert.equal(pointFromText("https://www.google.com/maps/@19.9,99.6,15z"), "", "the map centre (@lat,lng) is never used as the place");
  assert.equal(pointFromText("ดอยปางขอน"), "");
});

test("a short maps.app.goo.gl link is followed once, without running the page", async () => {
  const f = redirectTo(TARGET);
  assert.equal(await resolvePoint(SHORT, f), "19.896638, 99.620828");
  assert.deepEqual(f.seen, [[SHORT, "manual"]]);
  const g = redirectTo(TARGET);
  assert.equal(await resolvePoint("https://evil.example.com/maps", g), "", "only Google map hosts are opened");
  assert.equal(g.seen.length, 0);
  assert.equal(await resolvePoint(SHORT, redirectTo("https://evil.example.com/?q=1,2")), "", "a redirect off Google is not trusted");
  assert.equal(await resolvePoint(SHORT, async () => { throw new Error("offline"); }), "");
});

test("save: a link in the meet-point field becomes numbers; an empty field is filled from the map link", async () => {
  const a = await withMeetPoint({ content: { meetPoint: SHORT } }, redirectTo(TARGET));
  assert.equal(a.content.meetPoint, "19.896638, 99.620828");
  const b = await withMeetPoint({ content: { meetPoint: "", mapUrl: SHORT } }, redirectTo(TARGET));
  assert.equal(b.content.meetPoint, "19.896638, 99.620828");
  const c = await withMeetPoint({ content: { meetPoint: "", mapUrl: "https://www.facebook.com/x" } }, redirectTo(TARGET));
  assert.equal(c.content.meetPoint, "", "a map link without a point leaves the field empty, so saving still works");
  const d = await withMeetPoint({ content: { meetPoint: "somewhere" } }, redirectTo(TARGET));
  assert.equal(d.content.meetPoint, "somewhere", "left for the catalog check to refuse with the Thai message");
});
