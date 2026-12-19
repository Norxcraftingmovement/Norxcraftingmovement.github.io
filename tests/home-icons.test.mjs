import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// [Claude] home-screen icons: iPhone / Android pick up the NORX logo, not a letter
const url = (p) => new URL("../" + p, import.meta.url);
const png = (p) => {
  const b = readFileSync(url(p));
  assert.equal(b.toString("ascii", 1, 4), "PNG", p + " should be a PNG");
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType: b[25] };
};

test("home-screen icon files exist at the sizes phones ask for", () => {
  for (const [p, size] of [
    ["apple-touch-icon.png", 180],
    ["assets/icons/apple-touch-icon.png", 180],
    ["assets/icons/icon-192.png", 192],
    ["assets/icons/icon-512.png", 512],
    ["assets/icons/icon-maskable-512.png", 512],
    ["assets/icons/favicon-48.png", 48],
  ]) {
    const { w, h, colorType } = png(p);
    assert.equal(w, size, p);
    assert.equal(h, size, p);
    assert.equal(colorType, 2, p + " should be opaque (no transparent corners on iPhone)");
  }
  assert.ok(readFileSync(url("favicon.ico")).length > 0);
});

test("manifest lists the icons and the build copies root icon files", () => {
  const m = JSON.parse(readFileSync(url("manifest.webmanifest"), "utf8"));
  assert.equal(m.short_name, "NORX");
  assert.equal(m.start_url, "/");
  assert.ok(m.icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512"));
  for (const i of m.icons) readFileSync(url(i.src.slice(1)));
  const build = readFileSync(url("scripts/build-cloudflare.mjs"), "utf8");
  for (const f of ["apple-touch-icon.png", "favicon.ico", "manifest.webmanifest"]) assert.match(build, new RegExp("'" + f.replace(".", "\\.") + "'"));
});

test("public pages link the icons once", () => {
  for (const p of ["index.html", "story/index.html", "events/index.html", "community/index.html", "help/index.html", "home-terrain/index.html", "woven-stride/index.html"]) {
    const html = readFileSync(url(p), "utf8");
    for (const tag of ['rel="apple-touch-icon" href="/assets/icons/apple-touch-icon.png"', 'rel="manifest" href="/manifest.webmanifest"', 'name="apple-mobile-web-app-title" content="NORX"']) {
      assert.equal(html.split(tag).length - 1, 1, p + " " + tag);
    }
    assert.doesNotMatch(html, /href="\/assets\/logo\.png"/, p + " should not use the old transparent favicon");
  }
});
