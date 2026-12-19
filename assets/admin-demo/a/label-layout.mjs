// Pure, environment-independent label layout (browser + Node tests).
// All geometry is in millimetres; font sizes in points. A `measure(text,sizePt,weight)` callback
// returns the rendered width in mm, so the same layout works with real fonts (canvas) or a test stub.
export const PT = 25.4 / 72;
// A6L = landscape half of an A5 sheet (shipping staff cut an A5 portrait sheet into two 148×105 labels, owner 1 Dec 2026).
export const SIZES = { A6: { w: 105, h: 148 }, A4: { w: 210, h: 297 }, A5: { w: 148, h: 210 }, A6L: { w: 148, h: 105 } };
export const MARGIN = 7; // keeps content ≥7mm from any paper edge (printer non-printable area is typically ≤5mm)
export const LOGO_RATIO = 160 / 176; // official logo.png 176×160
const FONT = "Sarabun";

const seg = (locale, granularity) => new Intl.Segmenter(locale, { granularity });
const words = (s) => Array.from(seg("th", "word").segment(s), (x) => x.segment);
const graphemes = (s) => Array.from(seg("th", "grapheme").segment(s), (x) => x.segment);

// Greedy wrap that respects Thai word boundaries; breaks inside a word only if it cannot fit alone.
export function wrapText(text, maxW, size, weight, measure) {
  const out = [];
  for (const para of String(text ?? "").replace(/\r/g, "").split("\n")) {
    let line = "";
    const push = () => { out.push(line.replace(/\s+$/, "")); line = ""; };
    for (const tok of words(para)) {
      if (measure(line + tok, size, weight) <= maxW) { line += tok; continue; }
      if (line.trim()) push();
      const t = tok.replace(/^\s+/, "");
      if (measure(t, size, weight) <= maxW) { line = t; continue; }
      for (const g of graphemes(t)) { // very long unbroken token (e.g. long number/URL)
        if (measure(line + g, size, weight) > maxW && line) push();
        line += g;
      }
    }
    if (line.trim() || !out.length || para === "") push();
  }
  return out.length ? out : [""];
}

export function postalCode(address) {
  const m = [...String(address ?? "").matchAll(/(?<!\d)\d{5}(?!\d)/g)];
  return m.length ? m[m.length - 1][0] : "";
}

// Display-only: move the recipient postcode to the final line without changing saved address data.
// Remove only its last standalone occurrence; keep phone/building numbers and delivery notes intact.
function addressWithoutPostalCode(address, code) {
  const value = String(address ?? ""), zip = String(code ?? "");
  if (!/^\d{5}$/.test(zip)) return value;
  const matches = [...value.matchAll(new RegExp("(?<!\\d)" + zip + "(?!\\d)", "g"))];
  if (!matches.length) return value;
  const last = matches.at(-1), prefix = value.slice(0, last.index);
  const marker = prefix.match(/รหัสไปรษณีย์\s*[:：]?\s*$/u);
  const left = value.slice(0, last.index - (marker?.[0].length ?? 0)).trimEnd();
  const right = value.slice(last.index + zip.length).trimStart();
  return [left, right].filter(Boolean).join(" ");
}

const clip = (lines, max, maxW, size, weight, measure) => {
  if (lines.length <= max) return { lines, clipped: false };
  const kept = lines.slice(0, max);
  let last = kept[max - 1];
  while (last && measure(last + "…", size, weight) > maxW) last = graphemes(last).slice(0, -1).join("");
  kept[max - 1] = last + "…";
  return { lines: kept, clipped: true };
};

// Fit paragraph text into maxH by shrinking from maxSize to minSize; never silently drops text.
function fit(text, maxW, maxH, maxSize, minSize, weight, measure, lead = 1.32) {
  for (let s = maxSize; s >= minSize - 1e-9; s -= 0.5) {
    const lines = wrapText(text, maxW, s, weight, measure);
    if (lines.length * s * PT * lead <= maxH) return { lines, size: s, lead, overflow: false };
  }
  const lines = wrapText(text, maxW, minSize, weight, measure);
  const max = Math.max(1, Math.floor(maxH / (minSize * PT * lead)));
  const c = clip(lines, max, maxW, minSize, weight, measure);
  return { lines: c.lines, size: minSize, lead, overflow: true };
}

/**
 * @param label {orderNo,recipient,phone,address,postalCode?,itemCount?} (provider/trackingNo are ignored)
 * @param sender {brandName,senderName,address,phone} | null
 * @returns {w,h,ops,warnings}
 */
export function layoutLabel(label, sender, measure) {
  const { w, h } = SIZES.A6, L = MARGIN, R = w - MARGIN, W = R - L;
  const ops = [], warnings = [];
  const text = (x, y, t, size, weight = 400, align = "left") => ops.push({ t: "text", x, y, text: t, size, weight, align, font: FONT });
  const line = (y, lw = 0.3) => ops.push({ t: "line", x1: L, y1: y, x2: R, y2: y, w: lw });

  // Purchased variants are a packing check; never omit an overflowing item silently.
  const items = label.items ?? [];
  const itemText = items.map(i => [i.productName, i.fitName, i.sleeve === "long" ? "แขนยาว" : "แขนสั้น", "ไซส์ " + i.size, "× " + i.qty].filter(Boolean).join(" · ")).join("\n");
  const itemH = items.length ? Math.min(28, 5 + wrapText(itemText, W, 9, 400, measure).length * 9 * PT * 1.25) : 0;
  const recipientBottom = 110 - (itemH ? itemH + 4 : 0);

  // Header: official logo only; the small store reference stays in the footer.
  const logoW = 15;
  ops.push({ t: "logo", x: L, y: L, w: logoW, h: logoW * LOGO_RATIO });
  line(26);

  // Recipient zone (dominant)
  let y = 31;
  text(L, y, "ผู้รับ / TO", 8, 700);
  y += 3;
  const zipTxt = label.postalCode || postalCode(label.address);
  const name = fit(label.recipient, W, 17, 22, 14, 700, measure, 1.25);
  if (name.overflow) warnings.push("RECIPIENT_NAME_CLIPPED");
  y += name.size * PT;
  for (const l of name.lines) { text(L, y, l, name.size, 700); y += name.size * PT * name.lead; }
  y -= name.size * PT * (name.lead - 1);
  y += 1.5; text(L, y + 6.2 * PT, label.phone || "", 17, 700); y += 8.5;
  const zipH = zipTxt ? 11 : 0;
  const addrBottom = recipientBottom - 2 - zipH;
  const addr = fit(addressWithoutPostalCode(label.address, zipTxt), W, addrBottom - y, 14, 9, 400, measure);
  if (addr.overflow) warnings.push("ADDRESS_OVERFLOW");
  y += addr.size * PT;
  for (const l of addr.lines) { text(L, y, l, addr.size, 400); y += addr.size * PT * addr.lead; }
  if (zipTxt) text(L, Math.min(recipientBottom - 3, y + (22 - addr.size) * PT), zipTxt, 22, 700);
  if (items.length) {
    y = 110 - itemH;
    text(L, y, "สินค้าที่ต้องส่ง · รวม " + items.reduce((n, i) => n + i.qty, 0) + " ชิ้น", 8, 700);
    const packing = fit(itemText, W, itemH - 5, 9, 8, 400, measure, 1.25);
    if (packing.overflow) warnings.push("ITEMS_OVERFLOW");
    y += 4;
    for (const l of packing.lines) { text(L, y, l, packing.size); y += packing.size * PT * packing.lead; }
  }
  line(110);

  // Sender zone (secondary)
  if (!sender) warnings.push("SENDER_MISSING");
  const s = sender ?? { brandName: "", senderName: "", address: "", phone: "" };
  y = 114.5;
  text(L, y, "ผู้ส่ง / FROM", 7, 700);
  y += 4;
  text(L, y, [s.brandName, s.senderName].filter(Boolean).join(" · "), 9, 700); y += 3.8;
  const sa = clip(wrapText(s.address, W, 8, 400, measure), 3, W, 8, 400, measure);
  if (sa.clipped) warnings.push("SENDER_ADDRESS_CLIPPED");
  for (const l of sa.lines) { text(L, y, l, 8, 400); y += 3.5; }
  if (s.phone) text(L, y, "โทร " + s.phone, 8, 400);

  // Footer
  line(136);
  // No carrier/tracking line (owner, 1 Dec 2026): labels are printed BEFORE drop-off; the number is typed afterwards.
  const ref = fit("อ้างอิง NORX · " + (label.orderNo || "—"), W - 15, 5, 8, 7, 400, measure);
  if (ref.overflow) warnings.push("ORDER_REFERENCE_OVERFLOW");
  text(L, 141, ref.lines[0], ref.size);
  const total = items.length ? items.reduce((n, i) => n + i.qty, 0) : label.itemCount;
  if (total) text(R, 141, total + " ชิ้น", 8, 400, "right");
  return { w, h, ops, warnings };
}

/**
 * Landscape label 148×105 mm (half of an A5 portrait sheet). Recipient on the left (dominant, text runs along the
 * long edge), sender in a narrower right column. Same inputs, warnings and rules as layoutLabel (no carrier/tracking).
 */
export function layoutLabelLandscape(label, sender, measure) {
  const { w, h } = SIZES.A6L, L = MARGIN, R = w - MARGIN, B = h - MARGIN;
  const COL = 99, LW = COL - 4 - L, SX = COL + 4, SW = R - SX; // recipient width ≈88 mm, sender width ≈35 mm
  const ops = [], warnings = [];
  const text = (x, y, t, size, weight = 400, align = "left") => ops.push({ t: "text", x, y, text: t, size, weight, align, font: FONT });
  const line = (x1, y1, x2, y2, lw = 0.3) => ops.push({ t: "line", x1, y1, x2, y2, w: lw });

  // Header: logo only. The shop order number is a small reference at the bottom corner so couriers never mistake
  // it for their tracking number (owner + Codex review, 1 Dec 2026).
  const logoW = 13;
  ops.push({ t: "logo", x: L, y: L, w: logoW, h: logoW * LOGO_RATIO });
  line(L, 22, R, 22);
  line(COL, 22, COL, B);

  // Recipient (left column)
  let y = 27;
  text(L, y, "ผู้รับ / TO", 8, 700);
  y += 3;
  const zipTxt = label.postalCode || postalCode(label.address);
  const name = fit(label.recipient, LW, 16, 22, 14, 700, measure, 1.25);
  if (name.overflow) warnings.push("RECIPIENT_NAME_CLIPPED");
  y += name.size * PT;
  for (const l of name.lines) { text(L, y, l, name.size, 700); y += name.size * PT * name.lead; }
  y -= name.size * PT * (name.lead - 1);
  y += 1.5; text(L, y + 6 * PT, label.phone || "", 16, 700); y += 8;
  const addrBottom = zipTxt ? B - 11 : B;
  const addr = fit(addressWithoutPostalCode(label.address, zipTxt), LW, addrBottom - y, 14, 9, 400, measure);
  if (addr.overflow) warnings.push("ADDRESS_OVERFLOW");
  y += addr.size * PT;
  for (const l of addr.lines) { text(L, y, l, addr.size, 400); y += addr.size * PT * addr.lead; }
  if (zipTxt) text(L, Math.min(B, y + (22 - addr.size) * PT), zipTxt, 22, 700);

  // Sender (right column, secondary)
  if (!sender) warnings.push("SENDER_MISSING");
  const s = sender ?? { brandName: "", senderName: "", address: "", phone: "" };
  y = 27;
  text(SX, y, "ผู้ส่ง / FROM", 7, 700);
  y += 4.2;
  const who = clip(wrapText([s.brandName, s.senderName].filter(Boolean).join(" · "), SW, 9, 700, measure), 2, SW, 9, 700, measure);
  for (const l of who.lines) { text(SX, y, l, 9, 700); y += 3.8; }
  const sa = clip(wrapText(s.address, SW, 8, 400, measure), 8, SW, 8, 400, measure);
  if (sa.clipped || who.clipped) warnings.push("SENDER_ADDRESS_CLIPPED");
  for (const l of sa.lines) { text(SX, y, l, 8, 400); y += 3.5; }
  if (s.phone) text(SX, y, "โทร " + s.phone, 8, 400);

  // Bottom corner (sender column): small shop reference + piece count (no carrier/tracking — printed before drop-off)
  text(SX, B - 4.5, "อ้างอิง NORX", 7, 400);
  if (label.itemCount) text(R, B - 4.5, label.itemCount + " ชิ้น", 8, 700, "right");
  const ref = label.orderNo || "—";
  text(SX, B, ref, measure(ref, 9, 700) > SW ? 7 : 9, 700);
  return { w, h, ops, warnings };
}

// 2-up A5 portrait placement: two true-size 148×105 landscape labels, cut along the middle.
export function a5Slots() {
  const { w, h } = SIZES.A6L;
  return [{ x: 0, y: 0, w, h }, { x: 0, y: SIZES.A5.h - h, w, h }];
}

// 4-up A4 placement: exact quarter pages so A6 stays true size (no scaling).
export function a4Slots() {
  const { w, h } = SIZES.A6, ph = SIZES.A4.h / 2;
  return [[0, 0], [w, 0], [0, ph], [w, ph]].map(([x, y]) => ({ x, y: y + (ph - h) / 2, w, h }));
}
