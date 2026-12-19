import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const SRC = readFileSync(new URL("../assets/bot-check.js", import.meta.url), "utf8");
function load(host, search = "") {
  const els = { botCheck: { hidden: true }, botHint: { hidden: true }, submitButton: { disabled: false } }, scripts = [];
  const document = { readyState: "complete", head: { append: (s) => scripts.push(s.src) }, createElement: () => ({}), getElementById: (id) => els[id] ?? null, addEventListener() {} };
  const ctx = { document, location: { hostname: host, search }, URLSearchParams };
  ctx.window = ctx; vm.runInNewContext(SRC, ctx);
  return { ctx, els, scripts };
}
test("bot check stays off without a site key: the cart works exactly as before", () => {
  const { ctx, scripts } = load("norxcraftingmovement.com");
  ctx.NORX_BOT.init(undefined); ctx.NORX_BOT.init("");
  assert.equal(ctx.NORX_BOT.on(), false); assert.equal(scripts.length, 0);
});
test("with a site key: loads Cloudflare once, quiet widget, dark theme", () => {
  const { ctx, els, scripts } = load("norxcraftingmovement.com");
  ctx.NORX_BOT.init("0x-site"); ctx.NORX_BOT.init("0x-site");
  assert.deepEqual(scripts, ["https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=norxBotReady"]);
  let o; ctx.turnstile = { render: (_el, opts) => { o = opts; return "w1"; }, reset: () => { o.didReset = true; } };
  ctx.norxBotReady();
  assert.equal(o.sitekey, "0x-site"); assert.equal(o.appearance, "interaction-only"); assert.equal(o.theme, "dark"); assert.equal(els.botCheck.hidden, false);
  o["before-interactive-callback"]();
  assert.equal(els.submitButton.disabled, true, "confirm button waits for the tick"); assert.equal(els.botHint.hidden, false);
  o.callback("TOKEN"); assert.equal(ctx.NORX_BOT.token(), "TOKEN"); assert.equal(els.submitButton.disabled, false); assert.equal(els.botHint.hidden, true);
  ctx.NORX_BOT.reset(); assert.equal(ctx.NORX_BOT.token(), ""); assert.equal(o.didReset, true, "tokens are single-use: ask for a new one after every send");
});
test("test keys work only on the workers.dev preview, never on the live site", () => {
  assert.equal(load("norxcraftingmovement.com", "?botcheck=tick").ctx.NORX_BOT.on(), false);
  const p = load("candidate-x-norx-crafting-movement.norx-craftingmovement.workers.dev", "?botcheck=tick");
  assert.equal(p.ctx.NORX_BOT.on(), true); assert.equal(p.scripts.length, 1);
});
test("cart page loads bot-check before shop.js and has the widget slot above the confirm button", () => {
  const html = readFileSync(new URL("../cart/index.html", import.meta.url), "utf8");
  assert.ok(html.indexOf("assets/bot-check.js") < html.indexOf("shop.js?v="));
  assert.ok(html.indexOf('id="botCheck"') < html.indexOf('id="submitButton"'));
  assert.equal(/[\u2190-\u21FF]/.test(html.slice(html.indexOf('id="botCheck"'), html.indexOf('id="submitButton"') + 120)), false, "no arrows");
});
