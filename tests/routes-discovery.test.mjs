// [Luna] 2 Jan 2027: exercise the actual client-side search and bounded result logic with 100 test-only routes.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const sandbox = { module: { exports: {} }, URLSearchParams };
vm.runInNewContext(readFileSync(new URL("../assets/routes/routes.js", import.meta.url), "utf8"), sandbox);
const { PAGE_SIZE, PREVIEW_SIZE, routeMatches, resultPlan, readDiscovery } = sandbox.module.exports;
const all = Array.from({ length: 100 }, (_, i) => ({
  id: i, area: i % 2 ? "maesalong" : "theng", km: i + 1, type: i % 3 ? "trail" : "road",
  level: ["easy", "mid", "hard"][i % 3], search: i % 2 ? "ดอยแม่สลอง Mae Salong" : "เทิง Theng",
}));
const filters = { area: "", type: "", level: "", distance: "", q: "" };

test("100 routes: bounded results in batches; all records rather than only first page can be filtered", () => {
  assert.equal(PAGE_SIZE, 12);
  assert.equal(PREVIEW_SIZE, 6);
  const first = resultPlan(all, filters);
  assert.equal(first.visible.length, 12); assert.equal(first.total, 100); assert.equal(first.remaining, 88);
  const second = resultPlan(all, filters, 24);
  assert.equal(second.visible.length, 24); assert.equal(second.remaining, 76);
  assert.equal(second.visible[12].id, 12);
  const last = resultPlan(all, filters, 108);
  assert.equal(last.visible.length, 100); assert.equal(last.remaining, 0);
  assert.equal(resultPlan(all, { ...filters, q: "ไม่พบ" }).total, 0);
  const far = resultPlan(all, { ...filters, area: "theng", distance: "long" });
  assert.equal(far.total, 40);
  assert.ok(far.visible.every((r) => r.area === "theng" && r.km > 20));
});

test("area and Thai/English search, distance boundaries and overlapping type/difficulty constraints", () => {
  assert.equal(resultPlan(all, { ...filters, q: "  เทิง  " }).total, 50);
  assert.equal(resultPlan(all, { ...filters, q: "MAE   SALONG" }).total, 50);
  assert.equal(resultPlan(all, { ...filters, area: "theng", q: "แม่สลอง" }).total, 0);
  const found = resultPlan(all, { ...filters, q: "THENG", type: "trail", level: "hard", distance: "long" });
  assert.ok(found.total > 0);
  assert.ok(found.visible.every((r) => r.area === "theng" && r.type === "trail" && r.level === "hard" && r.km > 20));
  assert.equal(routeMatches({ ...all[0], km: 9.9 }, { ...filters, distance: "short" }), true);
  assert.equal(routeMatches({ ...all[0], km: 10 }, { ...filters, distance: "short" }), false);
  assert.equal(routeMatches({ ...all[0], km: 10 }, { ...filters, distance: "medium" }), true);
  assert.equal(routeMatches({ ...all[0], km: 20 }, { ...filters, distance: "medium" }), true);
  assert.equal(routeMatches({ ...all[0], km: 20 }, { ...filters, distance: "long" }), false);
  assert.equal(routeMatches({ ...all[0], km: 20.1 }, { ...filters, distance: "long" }), true);
  // Map counts apply every constraint except the selected area so other matching areas remain discoverable.
  assert.equal(routeMatches(all[0], { ...filters, area: "maesalong" }, false), true);
  assert.equal(routeMatches(all[0], { ...filters, area: "maesalong" }), false);
});

test("URL restores scope, filters, and the loaded count after Back/reload without requiring a member account", () => {
  const restored = readDiscovery("?area=theng&type=trail&level=hard&distance=long&q=Theng&shown=36", ["theng", "maesalong"], 100);
  assert.equal(restored.f.area, "theng"); assert.equal(restored.f.type, "trail"); assert.equal(restored.f.level, "hard");
  assert.equal(restored.f.distance, "long"); assert.equal(restored.f.q, "Theng"); assert.equal(restored.limit, 36);
  const invalid = readDiscovery("?area=unknown&type=invalid&level=xyz&distance=xyz&shown=-30", ["theng"], 100);
  assert.equal(invalid.f.area, ""); assert.equal(invalid.f.type, ""); assert.equal(invalid.f.level, ""); assert.equal(invalid.f.distance, "");
  assert.equal(invalid.limit, 12);
  assert.equal(readDiscovery("?shown=999999", ["theng"], 100).limit, 100);
});

test("area folds default closed, retain specific areas and per-area page limits without changing filters",()=>{
 const base=readDiscovery("",["theng","maesalong"],100); assert.equal(base.opened.length,0);
 const state=readDiscovery("?area=theng&open=theng,maesalong&more=theng:24", ["theng","maesalong"],100);
 assert.equal(state.opened.join(","),"theng,maesalong"); assert.equal(state.f.area,"theng"); assert.equal(state.areaLimits.theng,24);
 assert.equal(resultPlan(all,state.f,state.areaLimits.theng).total,50);
 assert.equal(readDiscovery("?area=theng&open=",["theng"],100).opened.length,0);
 const html=readFileSync(new URL("../src/routes-public.mjs",import.meta.url),"utf8");
 assert.match(html,/data-area-fold=/);assert.match(html,/<summary class="rt-head"/);
 assert.match(html,/class="rt-area-count"/);
});
