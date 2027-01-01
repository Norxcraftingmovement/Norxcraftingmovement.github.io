// Overview: the two non-shirt panels (แมน, 18 Dec 2026: "ภาพรวม" should show all of NORX, not only orders).
// Read only. Each panel loads on its own, so a stats or events error never hides the shirt work above.
import { api, el } from "./common.mjs";

const number = new Intl.NumberFormat("th-TH");
const dayKey = (t = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(t);
const shortDate = (d) => new Intl.DateTimeFormat("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(Date.parse(d + "T00:00:00Z"));
const TYPE = { practice: "Group Run", event: "Event", other: "Community Run" };

/** Days from today (Bangkok) to an event date: "วันนี้", "พรุ่งนี้" or "อีก N วัน". */
export function daysLeft(date, today = dayKey()) {
  const n = Math.round((Date.parse(date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 864e5);
  return n <= 0 ? "วันนี้" : n === 1 ? "พรุ่งนี้" : "อีก " + number.format(n) + " วัน";
}

/** Events still to come (today included), soonest first, archived left out. */
export function upcoming(events, today = dayKey()) {
  return (events || []).filter((e) => e.status !== "archived" && e.content?.date >= today)
    .sort((a, b) => (a.content.date + (a.content.meetTime || "")).localeCompare(b.content.date + (b.content.meetTime || "")));
}

/** What the event needs from แมน: a draft is not on the web yet, so it is the one to act on. */
export function eventState(e) {
  if (e.status !== "published") return { text: "ยังเป็นร่าง ไม่แสดงบนเว็บ", tone: "todo" };
  // A club's Community Run has no NORX sign-up (Brand Voice V1.0, 22 Dec 2026): it is just on the web.
  if (e.content?.type === "other") return { text: "แสดงบนเว็บ", tone: "ok" };
  return e.registrationOpen ? { text: "เปิดรับอยู่", tone: "ok" } : { text: "ปิดรับแล้ว", tone: "quiet" };
}

function eventRow(e, today) {
  const c = e.content, practice = c.type === "practice", club = c.type === "other", state = eventState(e);
  const row = el("li", "next-event" + (state.tone === "todo" ? " is-draft" : ""));
  const when = el("div", "next-event-when");
  when.append(el("strong", "", daysLeft(c.date, today)), el("span", "", shortDate(c.date) + (c.meetTime ? " " + c.meetTime + " น." : "")));
  const body = el("div", "next-event-body");
  body.append(el("span", "next-event-type", TYPE[club ? "other" : practice ? "practice" : "event"]), el("strong", "next-event-title", c.title || "ไม่มีชื่อ"),
    el("span", "next-event-count", club ? c.organizer || "" : (practice ? "ลงชื่อแล้ว " : "สมัครแล้ว ") + number.format(e.registrations || 0) + (e.capacity ? "/" + number.format(e.capacity) : "") + " คน"),
    el("span", "next-event-state tone-" + state.tone, state.text));
  row.append(when, body);
  if (e.status === "published" && e.slug && !club) {
    const ci = el("a", "next-event-checkin", "เช็กอิน");
    ci.href = "/admin/checkin/?e=" + encodeURIComponent(e.slug);
    row.append(ci);
  }
  return row;
}

/** A run NORX itself takes sign-ups for: not another club's Community Run, not a race from the Race Calendar. */
export const isNorxRun = (e) => !["other", "race"].includes(e?.content?.type);

export function renderEvents(box, events, today = dayKey()) {
  // 25 Dec 2026: the overview shows NORX runs only; other clubs' Community Runs stay on the runs page.
  // 1 Jan 2027 (แมน): races from the Race Calendar stay out too, with no sign-up count and no check-in.
  const list = upcoming(events, today).filter(isNorxRun).slice(0, 3), ul = el("ul", "next-events");
  if (list.length) ul.append(...list.map((e) => eventRow(e, today)));
  else ul.append(el("li", "next-empty", "ยังไม่มีนัดที่กำลังจะมา"));
  const go = el("a", "dashboard-action", list.length ? "ดูนัดทั้งหมด" : "สร้างนัดใหม่");
  go.href = list.length ? "/admin/event-manager/" : "/admin/event-manager/?new=1"; // "สร้างนัดใหม่" opens the new-run choice
  box.replaceChildren(ul, go);
}

function figure(label, value, before) {
  const f = el("div", "week-figure");
  f.append(el("span", "week-label", label), el("strong", "week-value", value), el("span", "week-before", before));
  return f;
}

export function renderWeek(box, s) {
  const figs = el("div", "week-figures"), web = s?.web || {}, o = s?.orders || {};
  figs.append(web.connected && !web.error && web.total
    ? figure("คนเข้าเว็บ", number.format(web.total.visits), "7 วันก่อนหน้า " + number.format(web.previous?.visits || 0))
    : figure("คนเข้าเว็บ", "-", web.connected === false ? "ยังไม่ได้เชื่อมสถิติ" : "อ่านสถิติไม่ได้ตอนนี้"));
  figs.append(figure("ออเดอร์เสื้อ", number.format(o.orders || 0) + " ออเดอร์", number.format(o.baht || 0) + " บาท · 7 วันก่อนหน้า " + number.format(o.previousOrders || 0)));
  const go = el("a", "dashboard-link", "ดูสถิติทั้งหมด");
  go.href = "/admin/stats/";
  box.replaceChildren(figs, go);
}

export async function loadExtras() {
  const ev = document.getElementById("nextEvents"), wk = document.getElementById("weekNumbers");
  const fail = (box, text) => box.replaceChildren(el("p", "muted", text));
  await Promise.all([
    api("/api/admin/event-manager").then((d) => renderEvents(ev, d.events)).catch(() => fail(ev, "โหลดนัดไม่ได้ตอนนี้ ลองกดรีเฟรช")),
    api("/api/admin/stats?days=7").then((s) => renderWeek(wk, s)).catch(() => fail(wk, "โหลดตัวเลขไม่ได้ตอนนี้ ลองกดรีเฟรช")),
  ]);
}
