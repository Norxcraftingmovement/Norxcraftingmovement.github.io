// [Claude] 30 Dec 2026. Who may send drafts to /api/admin/event-manager/intake: only the Access service token that
// แมน made for the TEST system (his Direction Lock: "อนุมัติให้สร้าง Credential สำหรับนำเข้า Draft ในระบบทดสอบเท่านั้น").
// Cloudflare Access checks the token at the edge and hands this Worker a signed JWT; this file checks that JWT again:
// issuer, audience (the intake Access app), time, RS256 signature, and that common_name is the one service token.
// Off unless INTAKE_ENABLED is "1" AND ENVIRONMENT is "staging", so the production config cannot turn it on by accident.
let keyCache = null;
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const parse = (s) => JSON.parse(new TextDecoder().decode(b64(s)));

export function intakeConfigured(env) {
  return env.INTAKE_ENABLED === "1" && env.ENVIRONMENT === "staging" && /^[a-f0-9]{64}$/.test(env.INTAKE_ACCESS_AUD ?? "")
    && /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.INTAKE_ACCESS_ISSUER ?? "") && /^[a-z0-9]{20,64}\.access$/.test(env.INTAKE_CLIENT_ID ?? "");
}

/** true only for a valid service-token JWT of the configured intake app and client. Never throws. */
export async function intakeCaller(request, env, fetchKeys = (...a) => globalThis.fetch(...a), now = Date.now()) {
  try {
    if (!intakeConfigured(env)) return false;
    const token = request.headers.get("CF-Access-Jwt-Assertion");
    if (!token || token.length > 8192) return false;
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const [h, p, s] = parts, header = parse(h), claims = parse(p), t = Math.floor(now / 1000);
    if (header.alg !== "RS256" || typeof header.kid !== "string") return false;
    if (claims.iss !== env.INTAKE_ACCESS_ISSUER) return false;
    if (!(Array.isArray(claims.aud) ? claims.aud : [claims.aud]).includes(env.INTAKE_ACCESS_AUD)) return false;
    if (!Number.isFinite(claims.exp) || claims.exp <= t || (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > t))) return false;
    // A service token carries common_name (its client ID) and no email. A person's sign-in never passes here.
    if (claims.common_name !== env.INTAKE_CLIENT_ID || claims.email !== undefined) return false;
    const issuer = env.INTAKE_ACCESS_ISSUER;
    if (!keyCache || keyCache.issuer !== issuer || keyCache.until < now || !keyCache.keys.some((k) => k.kid === header.kid)) {
      const res = await fetchKeys(issuer + "/cdn-cgi/access/certs", { redirect: "error" });
      if (!res.ok) return false;
      const data = await res.json();
      if (!Array.isArray(data.keys)) return false;
      keyCache = { issuer, keys: data.keys, until: now + 300000 };
    }
    const jwk = keyCache.keys.find((k) => k.kid === header.kid && k.kty === "RSA");
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64(s), new TextEncoder().encode(h + "." + p));
  } catch { return false; }
}
export const resetIntakeKeys = () => { keyCache = null; };
