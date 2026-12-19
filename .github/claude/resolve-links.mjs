// Before Claude starts: read Google Maps links that แมน (or anyone with write access) pasted in this
// "หาร้าน" issue, turn each into "lat, lng" and the place name the link carries, and write them to
// resolved-links.md for Claude to read (แมน: "ปรับใบงานหาร้าน", 19 Dec 2026).
// Links in comments from people without write access are ignored: this repository is public.
import { writeFileSync } from "node:fs";
import { resolvePoint, pointFromText } from "./map-point.mjs";

const { GITHUB_TOKEN, GITHUB_REPOSITORY, ISSUE_NUMBER } = process.env;
const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const LINK = /https:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)[^\s)<>"'\]]*/gi;
const api = async (path) => {
  const r = await fetch("https://api.github.com/repos/" + GITHUB_REPOSITORY + path, { headers: { authorization: "Bearer " + GITHUB_TOKEN, accept: "application/vnd.github+json" } });
  if (!r.ok) throw new Error(path + " " + r.status);
  return r.json();
};
// The name a resolved link carries: /maps/place/<name>/ or the words after a Plus Code in ?q=.
export function nameFrom(url) {
  let u;
  try { u = new URL(url); } catch { return ""; }
  const place = /\/maps\/place\/([^/]+)/.exec(u.pathname);
  if (place) return decodeURIComponent(place[1]).replace(/\+/g, " ").trim();
  const q = (u.searchParams.get("q") || "").trim();
  const rest = q.replace(/^[2-9CFGHJMPQRVWX]{4,8}[+ ][2-9CFGHJMPQRVWX]{2,3}\s*/i, "");
  return /^-?\d/.test(rest) ? "" : rest.split(/\s+(?:ตำบล|ต\.|อำเภอ|อ\.)/)[0].trim();
}
// Follow a short link once more to read where it points (for the name only).
async function finalUrl(link) {
  try {
    const r = await fetch(link, { redirect: "manual" });
    const loc = r.headers.get("location");
    return loc ? new URL(loc, link).toString() : link;
  } catch { return link; }
}
async function main() {
  const issue = await api("/issues/" + ISSUE_NUMBER);
  const comments = await api("/issues/" + ISSUE_NUMBER + "/comments?per_page=100");
  const texts = [issue.body || "", ...comments.filter((c) => TRUSTED.has(c.author_association)).map((c) => c.body || "")];
  const links = [...new Set(texts.flatMap((t) => t.match(LINK) || []))].slice(0, 30);
  const lines = [];
  for (const link of links) {
    const point = await resolvePoint(link);
    const name = nameFrom(pointFromText(link) ? link : await finalUrl(link));
    lines.push(`- ${link}\n  - point: ${point || "อ่านไม่ได้"}\n  - name in link: ${name || "ไม่มี"}`);
  }
  const head = "# Links แมน pasted, read by the workflow before you started\n\nPoints come from the links themselves (not from Google's API). A place with a point here is confirmed by แมน.\n\n";
  writeFileSync("resolved-links.md", head + (lines.length ? lines.join("\n") : "(no Google Maps links in this issue)") + "\n");
  console.log(lines.length + " link(s) read");
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) main().catch((e) => { console.error(e.message); writeFileSync("resolved-links.md", "# Links could not be read: " + e.message + "\n"); });
