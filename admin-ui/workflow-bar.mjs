// The daily steps after the shop delivers: receive → pack → ship (carrier) / hand over (pick-up). Shown at the top of each
// daily page so the next job and how much of it is waiting are one tap away on a phone.
import { api, el } from "./common.mjs";
import { store } from "./autorefresh.mjs";
const STEPS = [
  ["receive", "รับของ", "/admin/production/#receive", "ตัว"],
  ["pack", "เตรียมแพ็ก", "/admin/packing/", "ออเดอร์"],
  ["ship", "ส่งพัสดุ", "/admin/shipping/", "กล่อง"],
  ["pickup", "นัดรับ", "/admin/orders/?queue=pickup", "ออเดอร์"],
];
export async function mountWorkflowBar(host, current) {
  if (!host) return () => {};
  const draw = async () => {
    const includeTest = store.get("norx-include-test") === "1";
    let counts = null;
    try { counts = await api("/api/admin/workflow/counts?includeTest=" + (includeTest ? "1" : "0")); } catch { /* the bar still links each step */ }
    host.replaceChildren(...STEPS.map(([key, label, href, unit], i) => {
      const a = el("a", "workflow-step");
      a.href = href + (key === "pickup" ? "&includeTest=" + (includeTest ? "1" : "0") : "");
      if (key === current) a.setAttribute("aria-current", "step");
      const n = counts ? counts[key] : null;
      a.classList.toggle("has-work", n > 0);
      a.append(el("span", "workflow-no", String(i + 1)), el("span", "workflow-label", label), el("span", "workflow-count", n === null ? "–" : n > 0 ? n + " " + unit : "ไม่มีค้าง"));
      return a;
    }));
  };
  await draw();
  return draw;
}
