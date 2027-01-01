// [Claude] 1 Jan 2027. Reads แมน's NORX-Journal-11.md (his chosen text for the 11 live articles) and writes the article
// fields the website stores in journal_articles.article. Text is taken as written: only the split into fields is done here.
//   node scripts/journal-11/import.mjs <NORX-Journal-11.md>  >  scripts/journal-11/articles.json
// Layout of the file: "---" between articles; each starts "NN / <label>", then "# <title>", the opening text, "## " sections
// and "### แหล่งข้อมูล" (an optional note, then "- [name](https url)" lines). The file's own header (before the first "---")
// is his review note and is not part of any article.
import { readFileSync } from "node:fs";
// "สรุปสั้น" is not in his file. On his "เอากลับมา" (1 Jan 2027 21:41) the short summaries come back from takeaways.json:
// the live points, word for word, where they still match the new text; points that did not match were rewritten from his
// own sentences in the new text and listed to him for approval.
const TAKEAWAYS = JSON.parse(readFileSync(new URL("takeaways.json", import.meta.url), "utf8"));

// His numbering, in the order the articles are on the website now (checked on the live /journal/ list, 1 Jan 2027).
const SLUGS = ["chiang-rai-13-trail-training-spots", "heatstroke-runners-warning-signs", "solo-trail-run-safety-plan",
  "trail-etiquette-trash-toilet-passing", "trail-running-vs-hiking", "trail-race-info-dplus-cutoff", "lightning-on-trail",
  "first-trail-running-gear", "first-trail-race-by-elevation", "running-pm25-haze-season", "running-cold-wind-wet-weather"];
// His label for each article -> the category and kind the site files it under. Labels that are not a filter chip of their
// own are kept as the article's label and filed under "ความรู้เรื่องวิ่ง" (knowledge).
const FILE = { "เส้นทาง": { category: "routes" }, "ความปลอดภัย": { contentType: "safety" }, "เทคนิคและการซ้อม": { category: "training" },
  "อุปกรณ์": { category: "gear" }, "มารยาทบนเส้นทาง": { category: "knowledge", label: "มารยาทบนเส้นทาง" },
  "ก่อนลงสนาม": { category: "knowledge", label: "ก่อนลงสนาม" } };

export function parseJournal(md) {
  const parts = md.replace(/\r\n/g, "\n").split(/\n---\n/).slice(1);
  if (parts.length !== SLUGS.length) throw new Error("expected " + SLUGS.length + " articles, got " + parts.length);
  return parts.map((raw, i) => {
    const lines = raw.trim().split("\n");
    const head = /^(\d{2}) \/ (.+)$/.exec(lines.shift().trim());
    if (!head || +head[1] !== i + 1) throw new Error("article " + (i + 1) + ": no 'NN / label' line");
    const label = head[2].trim(), file = FILE[label];
    if (!file) throw new Error("unknown label " + label);
    while (lines.length && !lines[0].trim()) lines.shift();
    const t = /^# (.+)$/.exec(lines.shift() || "");
    if (!t) throw new Error("article " + (i + 1) + ": no title");
    const body = lines.join("\n");
    const [beforeSrc, srcPart = ""] = body.split(/\n### แหล่งข้อมูล\n/);
    if (!srcPart) throw new Error("article " + (i + 1) + ": no sources");
    const chunks = beforeSrc.split(/\n## /);
    const lede = chunks.shift().trim();
    const sections = chunks.map((c) => { const [h, ...rest] = c.split("\n"); return { heading: h.trim(), body: rest.join("\n").trim() }; });
    const sources = [], noteLines = [];
    for (const l of srcPart.trim().split("\n").map((x) => x.trim()).filter(Boolean)) {
      const m = /^- \[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/.exec(l);
      if (m) { sources.push({ name: m[1], url: m[2] }); continue; }
      // a source written inside a sentence: the link becomes a list item, the sentence stays as the note above the list
      const inl = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/.exec(l);
      if (inl) { sources.push({ name: l.slice(0, inl.index).trim().split(" ").pop() + " · " + inl[1], url: inl[2] }); noteLines.push(l.slice(0, inl.index).trim()); }
      else noteLines.push(l);
    }
    const paras = lede.split(/\n{2,}/);
    const teaser = paras[0].trim();
    return { slug: SLUGS[i], n: i + 1, label, fields: {
      title: t[1].trim(), teaser, summary: paras.length > 1 ? lede : null, sections, takeaways: TAKEAWAYS[SLUGS[i]] || [], norxNote: "",
      sources, sourcesNote: noteLines.join("\n\n") || null, ...(file.label ? { label: file.label } : { label: null }),
      ...(file.category ? { category: file.category } : {}), contentType: file.contentType || "guide" } };
  });
}

if (import.meta.url === "file://" + process.argv[1]) process.stdout.write(JSON.stringify(parseJournal(readFileSync(process.argv[2], "utf8")), null, 1) + "\n");
