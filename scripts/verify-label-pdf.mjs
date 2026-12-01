// Inspect a label PDF exported by admin-ui/pdf-writer.mjs (one 8-bit grayscale Flate image per page).
//   node scripts/verify-label-pdf.mjs <file.pdf> [--png <out-prefix>]
// Prints a JSON verdict: byte size, short SHA-256, per-page physical size (mm), image pixels/PPI, and the
// ink bounding box as margins in mm (ink touching an edge = clipping). --png writes each page as a PNG so
// the actual file content can be looked at. Read-only; never prints label text.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { inflateSync, deflateSync, crc32 } from "node:zlib";

const PT_MM = 25.4 / 72;
export const EXPECT = { A6: { w: 105, h: 148 }, A5: { w: 148, h: 210 }, A4: { w: 210, h: 297 } };

export function parseLabelPdf(buf) {
  const text = buf.toString("latin1");
  if (!text.startsWith("%PDF-")) throw new Error("not a PDF");
  if (!/%%EOF\s*$/.test(text)) throw new Error("truncated PDF (no %%EOF)");
  const count = Number(text.match(/\/Type \/Pages \/Count (\d+)/)?.[1]);
  const pages = [];
  for (const m of text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\][^]*?\/XObject << \/Im0 (\d+) 0 R/g)) {
    const [wPt, hPt, imgObj] = [Number(m[1]), Number(m[2]), m[3]];
    const head = text.indexOf(`\n${imgObj} 0 obj\n`);
    const dict = text.slice(head, text.indexOf("stream\n", head));
    const num = (k) => Number(dict.match(new RegExp(`/${k} (\\d+)`))?.[1]);
    const start = text.indexOf("stream\n", head) + 7, len = num("Length");
    const gray = inflateSync(buf.subarray(start, start + len));
    const wPx = num("Width"), hPx = num("Height");
    if (gray.length !== wPx * hPx) throw new Error(`image ${imgObj}: ${gray.length} bytes != ${wPx}x${hPx}`);
    pages.push({ wMm: wPt * PT_MM, hMm: hPt * PT_MM, wPx, hPx, bpc: num("BitsPerComponent"), gray,
      colorSpace: dict.match(/\/ColorSpace \/(\w+)/)?.[1], filter: dict.match(/\/Filter \/(\w+)/)?.[1] });
  }
  if (pages.length !== count) throw new Error(`page count ${pages.length} != /Count ${count}`);
  return pages;
}

/** Ink bbox (pixels darker than `threshold`) converted to margins in mm from each paper edge. */
export function inkMargins(p, threshold = 160) {
  let x0 = p.wPx, y0 = p.hPx, x1 = -1, y1 = -1, ink = 0;
  for (let y = 0; y < p.hPx; y++) for (let x = 0; x < p.wPx; x++) if (p.gray[y * p.wPx + x] < threshold) {
    ink++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const mm = (px, total, totalMm) => Math.round((px / total) * totalMm * 10) / 10;
  if (!ink) return { ink: 0 };
  return { ink, left: mm(x0, p.wPx, p.wMm), top: mm(y0, p.hPx, p.hMm), right: mm(p.wPx - 1 - x1, p.wPx, p.wMm), bottom: mm(p.hPx - 1 - y1, p.hPx, p.hMm) };
}

export function grayPng(p) {
  const raw = Buffer.alloc((p.wPx + 1) * p.hPx);
  for (let y = 0; y < p.hPx; y++) p.gray.copy(raw, y * (p.wPx + 1) + 1, y * p.wPx, (y + 1) * p.wPx);
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, "latin1"); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(p.wPx, 0); ihdr.writeUInt32BE(p.hPx, 4); ihdr[8] = 8; ihdr[9] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

export function verify(buf) {
  const pages = parseLabelPdf(buf);
  return {
    bytes: buf.length, sha256_12: createHash("sha256").update(buf).digest("hex").slice(0, 12),
    pages: pages.map((p) => {
      const size = Object.entries(EXPECT).find(([, s]) => Math.abs(s.w - p.wMm) < 0.1 && Math.abs(s.h - p.hMm) < 0.1)?.[0] ?? "OTHER";
      const ppi = Math.round(p.wPx / (p.wMm / 25.4)), m = inkMargins(p);
      const clipped = !m.ink || Math.min(m.left, m.top, m.right, m.bottom) < 1;
      return { size, wMm: +p.wMm.toFixed(2), hMm: +p.hMm.toFixed(2), wPx: p.wPx, hPx: p.hPx, ppi, colorSpace: p.colorSpace, filter: p.filter, margins: m, clipped };
    }),
  };
}

if (process.argv[1]?.endsWith("verify-label-pdf.mjs")) {
  const [file, flag, prefix] = process.argv.slice(2);
  if (!file) { console.error("usage: node scripts/verify-label-pdf.mjs <file.pdf> [--png <out-prefix>]"); process.exit(2); }
  const buf = readFileSync(file), out = verify(buf);
  if (flag === "--png" && prefix) parseLabelPdf(buf).forEach((p, i) => writeFileSync(`${prefix}-p${i + 1}.png`, grayPng(p)));
  console.log(JSON.stringify(out, null, 1));
  process.exit(out.pages.every((p) => p.size !== "OTHER" && !p.clipped) ? 0 : 1);
}
