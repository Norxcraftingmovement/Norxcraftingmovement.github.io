// [Claude] 30 Dec 2026. Who may send drafts to /api/admin/event-manager/intake on the TEST system: only the GitHub
// Actions workflow .github/workflows/scout-intake.yml running on branch claude/scout-inbox of the PRIVATE repository
// Norxcraftingmovement/norx-community-collector (moved there from this public repository after the 30 Dec review, P1,
// so intake files are not public).
// It proves that with a GitHub OIDC token (signed by GitHub, valid a few minutes); no secret is stored anywhere.
// แมน: "ทำให้ผมทำขั้นตอนน้อยที่สุด" (30 Dec 2026) — this replaced the Access service token and its two secrets.
// Off unless INTAKE_ENABLED is "1" AND ENVIRONMENT is "staging", so the production config cannot turn it on.
export const GITHUB_ISSUER = "https://token.actions.githubusercontent.com";
export const INTAKE_AUDIENCE = "norx-intake-staging";
export const INTAKE_REPO_ID = "1486555488";                // Norxcraftingmovement/norx-community-collector (private)
export const INTAKE_REF = "refs/heads/claude/scout-inbox";
export const INTAKE_WORKFLOW = "/.github/workflows/scout-intake.yml@" + INTAKE_REF;
let keyCache = null;
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const parse = (s) => JSON.parse(new TextDecoder().decode(b64(s)));

export const intakeConfigured = (env) => env.INTAKE_ENABLED === "1" && env.ENVIRONMENT === "staging";

// [Claude] 1 Jan 2027. แมน (main chat, 12:31 and 12:33): the writer reads the ideas he types on the LIVE admin and sends
// its articles to the LIVE review inbox as drafts ("เข้าเว็บจริง"); he still presses แสดงบนเว็บ himself. Only the Journal
// writer: its own workflow (journal-intake.yml, same private repository and branch) and its own audience, so a token
// made for the test system is refused here and the other way round. Off unless WRITER_INTAKE_ENABLED is "1" AND
// ENVIRONMENT is "production". Articles only (the worker refuses any other kind on this path).
export const WRITER_AUDIENCE = "norx-writer-production";
export const WRITER_WORKFLOW = "/.github/workflows/journal-intake.yml@" + INTAKE_REF;
export const writerLiveConfigured = (env) => env.WRITER_INTAKE_ENABLED === "1" && env.ENVIRONMENT === "production";
/** Which intake this Worker takes, if any: "staging" (everything, test system) or "writer" (articles, live). */
export function intakeProfile(env) {
  if (intakeConfigured(env)) return { mode: "staging", audience: INTAKE_AUDIENCE, workflow: INTAKE_WORKFLOW };
  if (writerLiveConfigured(env)) return { mode: "writer", audience: WRITER_AUDIENCE, workflow: WRITER_WORKFLOW };
  return null;
}

// Workers' fetch does not take redirect "error", so take "manual" and accept only a plain 200 (a redirect is refused).
async function getJson(fetchImpl, url) {
  const res = await fetchImpl(url, { redirect: "manual" });
  if (res.status !== 200) throw new Error("JWKS");
  return res.json();
}

async function keys(fetchImpl, now) {
  if (keyCache && keyCache.until > now) return keyCache.keys;
  const conf = await getJson(fetchImpl, GITHUB_ISSUER + "/.well-known/openid-configuration");
  if (typeof conf.jwks_uri !== "string" || !conf.jwks_uri.startsWith(GITHUB_ISSUER + "/")) throw new Error("JWKS");
  const data = await getJson(fetchImpl, conf.jwks_uri);
  if (!Array.isArray(data.keys)) throw new Error("JWKS");
  keyCache = { keys: data.keys, until: now + 300000 };
  return data.keys;
}

/**
 * true only for a valid GitHub OIDC token of this repo's intake workflow on the inbox branch. Never throws.
 * readOnly: the writer's feed (?feed=1, nothing written) also accepts a run started by hand or by the writer
 * (workflow_dispatch) on the same branch and workflow; a batch is accepted only from a push.
 */
export async function intakeCaller(request, env, fetchImpl = (...a) => globalThis.fetch(...a), now = Date.now(), { readOnly = false } = {}) {
  try {
    const profile = intakeProfile(env);
    if (!profile) return false;
    const auth = request.headers.get("Authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!token || token.length > 8192) return false;
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const [h, p, s] = parts, header = parse(h), c = parse(p), t = Math.floor(now / 1000);
    if (header.alg !== "RS256" || typeof header.kid !== "string") return false;
    if (c.iss !== GITHUB_ISSUER) return false;
    if (!(Array.isArray(c.aud) ? c.aud : [c.aud]).includes(profile.audience)) return false;
    if (!Number.isFinite(c.exp) || c.exp <= t || (c.nbf !== undefined && (!Number.isFinite(c.nbf) || c.nbf > t + 60))) return false;
    // Test system: a batch from a push; the feed from a push or a run started by hand (unchanged).
    // Live writer (GPT review round 2, 1 Jan 2027, P1): a batch only from a push, the feed only from a run started by hand.
    const eventOk = profile.mode === "writer" ? (readOnly ? c.event_name === "workflow_dispatch" : c.event_name === "push")
      : c.event_name === "push" || (readOnly && c.event_name === "workflow_dispatch");
    if (String(c.repository_id) !== INTAKE_REPO_ID || c.ref !== INTAKE_REF || !eventOk) return false;
    if (typeof c.workflow_ref !== "string" || !c.workflow_ref.endsWith(profile.workflow)) return false;
    if (c.runner_environment !== undefined && c.runner_environment !== "github-hosted") return false;
    let list = await keys(fetchImpl, now);
    if (!list.some((k) => k.kid === header.kid)) { keyCache = null; list = await keys(fetchImpl, now); }
    const jwk = list.find((k) => k.kid === header.kid && k.kty === "RSA");
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64(s), new TextEncoder().encode(h + "." + p));
  } catch { return false; }
}
export const resetIntakeKeys = () => { keyCache = null; };
