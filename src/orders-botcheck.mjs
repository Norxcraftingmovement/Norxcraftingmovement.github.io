// Bot protection for anonymous order submits (POST /api/orders).
// Two independent locks, each OFF until its setting exists, so this code can ship before the settings do:
//  1. Origin lock: when ORDERS_PUBLIC_ORIGINS is set, a submit must come from one of those origins (browsers always send Origin on POST).
//  2. Cloudflare Turnstile: when BOTH TURNSTILE_SITE_KEY and TURNSTILE_SECRET are set, a submit must carry a token that Cloudflare confirms.
// The token is checked once (Cloudflare tokens are single-use, 5 minutes). If Cloudflare cannot be reached, the order is refused (fail closed),
// with a message that keeps the customer's form intact so they can try again.
import { UserError } from "./orders-core.mjs";

export const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const MSG_ORIGIN = "ไม่สามารถบันทึกคำขอได้ กรุณาสั่งซื้อผ่านหน้าเว็บ NORX หรือทักแชทเพจ NORX : Crafting Movement";
export const MSG_BOT = "ยังยืนยันไม่ได้ว่าคุณเป็นคน ข้อมูลที่กรอกยังอยู่ครบ ลองติ๊กในกล่องด้านบนอีกครั้งแล้วกดยืนยัน ถ้ายังไม่ได้ ทักแชทเพจ NORX : Crafting Movement";
export const MSG_BOT_DOWN = "ระบบตรวจสอบยังไม่ว่าง ข้อมูลที่กรอกยังอยู่ครบ รอสักครู่แล้วกดยืนยันอีกครั้ง";

export const publicOrigins = (env) => (env.ORDERS_PUBLIC_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
export const turnstileOn = (env) => Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET);
// Only the public site key is ever exposed, and only when the server will actually enforce the check.
export const turnstileSiteKey = (env) => (turnstileOn(env) ? String(env.TURNSTILE_SITE_KEY) : null);

export function checkOrigin(env, request) {
  const list = publicOrigins(env);
  if (!list.length) return; // not configured: lock off (unchanged behaviour)
  if (!list.includes(request.headers.get("Origin") ?? "")) throw new UserError(MSG_ORIGIN);
}

export async function checkTurnstile(env, token, request, { fetchImpl = fetch } = {}) {
  if (!turnstileOn(env)) return; // not configured: lock off
  if (typeof token !== "string" || token.length < 10 || token.length > 2048) throw new UserError(MSG_BOT);
  const form = new FormData();
  form.append("secret", String(env.TURNSTILE_SECRET));
  form.append("response", token);
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) form.append("remoteip", ip);
  let out;
  try {
    const res = await fetchImpl(SITEVERIFY_URL, { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error("siteverify HTTP " + res.status);
    out = await res.json();
  } catch (e) {
    console.error("turnstile siteverify unreachable", e?.message); // never log the token or the secret
    throw new UserError(MSG_BOT_DOWN);
  }
  if (out?.success !== true) throw new UserError(MSG_BOT);
  // The token must have been made on our own site (not on someone else's page that reuses our public site key).
  const hosts = publicOrigins(env).map((o) => { try { return new URL(o).hostname; } catch { return ""; } }).filter(Boolean);
  if (hosts.length && !hosts.includes(out.hostname)) throw new UserError(MSG_BOT);
}
