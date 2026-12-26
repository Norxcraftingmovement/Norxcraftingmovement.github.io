// [Claude] Codex QA round 1 (P3-01, 26 Dec 2026): homepage Tab order follows the screen. Runs pairOrder() from
// events/event-view.mjs on the real index.html in jsdom through every state the live script can reach, stale and
// unreadable lists included. Not part of `node --test tests/*.test.mjs` (it needs jsdom). Run:
//   JSDOM_DIR=/path/with/node_modules/jsdom NORX_WEB_FIXTURE=<web checkout> node --test tests/dom/home-order.dom.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const web = resolve(process.env.NORX_WEB_FIXTURE || new URL("../..", import.meta.url).pathname);
const { JSDOM } = createRequire(resolve(process.env.JSDOM_DIR || ".", "x.js"))("jsdom");
const { pairOrder } = await import(pathToFileURL(resolve(web, "events/event-view.mjs")).href);

const first = (d) => (d.getElementById("next").compareDocumentPosition(d.getElementById("clubs")) & 2 ? "clubs" : "next");
const tabOrder = (d) => [...d.querySelectorAll(".pair a[href]")].filter((a) => !a.closest("[hidden]")).map((a) => a.closest("section").id);

test("every state the live script reaches puts the visible-first section first in the page", () => {
  const dom = new JSDOM(readFileSync(resolve(web, "index.html"), "utf8"));
  const d = dom.window.document, n = d.getElementById("next"), c = d.getElementById("clubs");
  const caseB = () => { n.classList.add("is-empty"); n.removeAttribute("data-events"); c.hidden = false; n.querySelector(".fn-none").hidden = false; };
  caseB(); pairOrder(d);
  assert.equal(first(d), "clubs", "B: no NORX run, club runs");
  assert.equal(tabOrder(d)[0], "clubs", "Tab reaches the club strip before the NORX line");
  pairOrder(d); assert.equal(first(d), "clubs", "running it twice changes nothing");
  n.setAttribute("data-events", "unavailable"); pairOrder(d);
  assert.equal(first(d), "next", "D/E: list unreadable or stale: the full NORX message comes first, as on screen");
  n.removeAttribute("data-events"); pairOrder(d);
  assert.equal(first(d), "clubs", "F: list answers again: back to B");
  n.classList.remove("is-empty"); pairOrder(d);
  assert.equal(first(d), "next", "A: NORX run on");
  n.classList.add("is-empty"); c.hidden = true; pairOrder(d);
  assert.equal(first(d), "next", "C: no runs at all");
  assert.equal(d.querySelectorAll('[tabindex]:not([tabindex="-1"]):not([tabindex="0"])').length, 0, "no positive tabindex");
  dom.window.close();
});
