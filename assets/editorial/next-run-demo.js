(async () => {
  const shared = location.origin === "http://127.0.0.1:8764";
  if (!shared && location.hostname !== "candidate-next-run-1214-norx-crafting-movement.norx-craftingmovement.workers.dev") return;
  const key = "norx.next-run-demo.v1";
  const sample = {title:"NORX Morning Run (จำลอง)", start:"2027-01-17T06:30", place:"ลานนัดพบ A (จำลอง)", status:"published", closed:true, organizer:"NORX"};
  async function read() {
    if (shared) {
      const url = form ? "/admin/events/next-run" : "/api/events/next-run";
      const response = await fetch(url,{cache:"no-store"});
      if (!response.ok) throw Error("read");
      return response.json();
    }
    const value = localStorage.getItem(key);
    const rows = value === null ? [sample] : JSON.parse(value);
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row.title !== "string" ||
      typeof row.place !== "string" || typeof row.closed !== "boolean" || typeof row.organizer !== "string" ||
      !["published","draft","cancelled"].includes(row.status) || !Number.isFinite(timestamp(row)))) throw Error("invalid");
    return rows;
  }
  function timestamp(row) { return Date.parse(row.start + ":00+07:00"); }
  const form = document.getElementById("run-editor");
  if (form) {
    const fields = form.elements, result = document.getElementById("run-result");
    try {
      const row = (await read())[0] || sample;
      for (const name of ["title","start","place","status"]) fields[name].value = row[name];
      fields.closed.checked = row.closed;
    } catch { result.textContent = "อ่านข้อมูลนัดจำลองไม่สำเร็จ"; return; }
    form.onsubmit = async event => {
      event.preventDefault();
      try {
        const record = {...sample, ...Object.fromEntries(new FormData(form)), closed:fields.closed.checked};
        if (shared) {
          const response = await fetch("/admin/events/next-run",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(record)});
          if (!response.ok) throw Error("save");
        } else {
          const rows = await read();
          rows[0] = record;
          localStorage.setItem(key,JSON.stringify(rows));
        }
        result.textContent = "บันทึกนัดจำลองแล้ว";
      } catch { result.textContent = "บันทึกนัดจำลองไม่สำเร็จ"; }
    };
    return;
  }
  const home = document.querySelector("#next.fn"), upcoming = document.querySelector("#upcoming");
  if (!home && !upcoming) return;
  const section = home || upcoming, card = home || upcoming.querySelector(".event.next");
  const empty = section.querySelector(home ? ".fn-none" : ".ev-none");
  const message = empty.querySelector("p"), original = message.textContent;
  let timer;
  async function render() {
    clearTimeout(timer);
    let row, failed = false;
    try {
      row = (await read()).filter(item => item.organizer === "NORX" && item.status === "published" && timestamp(item) > Date.now())
        .sort((a,b) => timestamp(a)-timestamp(b))[0];
    } catch { failed = true; }
    section.classList.toggle("is-empty", !row);
    empty.hidden = Boolean(row);
    if (!home) card.hidden = !row;
    else home.setAttribute("aria-labelledby",row ? "next-h" : "next-none-h");
    message.textContent = failed ? "อ่านข้อมูลนัดวิ่งไม่สำเร็จ กรุณาลองอีกครั้ง" : original;
    if (!row) return;
    const date = new Intl.DateTimeFormat("th-TH",{dateStyle:"long",timeZone:"Asia/Bangkok"}).format(timestamp(row));
    const title = card.querySelector(home ? "#next-h" : "h3");
    title.textContent = row.title;
    const img = card.querySelector("img");
    img.removeAttribute("srcset");
    img.src = "/assets/editorial/hero-forest-run-800.jpg";
    img.alt = "ภาพประกอบนัดวิ่งจำลอง";
    card.querySelector(home ? ".when" : ".meta").textContent = date + " · นัดจำลอง";
    const facts = card.querySelector("dl");
    facts.replaceChildren();
    for (const [label,value] of [["เวลาเริ่ม",row.start.slice(11)+" น. (ไทย)"],["จุดนัดพบ",row.place],["เข้าร่วม",row.closed?"ปิดรับสมัคร":"เปิดรับสมัคร (จำลอง)"]]) {
      const line = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = label; dd.textContent = value; line.append(dt,dd); facts.append(line);
    }
    if (home) {
      const link = card.querySelector(".act .btn");
      link.href = "/events/#upcoming"; link.textContent = "ดูรายละเอียดนัด";
      card.querySelector(".act .arrow").hidden = true;
    } else {
      card.querySelector(".button").removeAttribute("href");
      card.querySelector(".button").hidden = true;
      card.querySelector(".ev-status").hidden = true;
    }
    timer = setTimeout(render,Math.min(2147483647,Math.max(1,timestamp(row)-Date.now())));
  }
  addEventListener("storage",render);
  addEventListener("pageshow",render);
  render();
})();
