# Handoff prompt — paste this whole block into the next Codex/Claude chat (owner's Windows machine)
Updated after source-port checkpoint PR36 (Codex).

**Latest:** task1 is completed: PR36 merged into `feature/cloudflare-migration` at `a689ece`. Build159/159 matches dist-v3;158 public live files matched and1 Admin launcher was Access-protected. No deployment or data mutation. Read STATE.md source-parity checkpoint, then continue A5/readability and remaining follow-ups. The old source-port recipe below is retained as history, not a request to repeat it.

```text
คุณคือผู้พัฒนาต่อของ NORX Orders V2 (Cloudflare Workers + D1) บนเครื่อง Windows ของเจ้าของ ตอบเจ้าของเป็นภาษาไทยง่าย ๆ
อ่านก่อน: CLAUDE.md และ STATE.md (หัวข้อ "LIVE since 1 Dec") แล้ว docs/PRODUCTION_WRITE_SET_2026-12.md หัวข้อ "Phase B execution"
Repo: https://github.com/Norxcraftingmovement/Norxcraftingmovement.github.io  · branch งาน: feature/orders-v2 (HEAD ≥ 2e22a43)
Checkout ที่ Claude ใช้: work/phase1-verified (ไฟล์ส่วนตัวอยู่ใน private/ และ .staging/ — ห้าม commit)
Trello: https://trello.com/c/a89Pbdgg (อ่านหัวการ์ด + คอมเมนต์ล่าสุด แล้ว claim writer ก่อนเขียน)

## สถานะจริง (ตรวจซ้ำก่อนเชื่อ)
- Orders V2 ใช้งานจริงตั้งแต่ 1 ธ.ค. ~23:10. V1 (Apps Script) ปิดรับ LIVE_ENABLED=false — ห้ามเปิดคู่กัน
- หน้าเว็บจริง = Worker norx-crafting-movement เวอร์ชัน 9e52d5a6 = กิ่ง feature/cloudflare-migration @c227b7a + การสลับหน้าร้าน
  (ย้อนได้: versions deploy 136a816c). Orders: norx-orders 19608c4b (Admin), norx-orders-public 692f8f0c (API + cron)
- Route ใหม่: /api/orders* → norx-orders-public; /api/admin/* และ /admin* → norx-orders (route เดิม Events/Media 3 เส้นไม่แตะ)
- Access app "NORX Orders Admin" (เจ้าของคนเดียว). PromptPay กรุงไทยยืนยันแล้ว; บัญชีหน้าเว็บกรุงไทย; ตะกร้าแสดง QR รายออเดอร์
- DB norx-orders-production: 18 ออเดอร์จาก V1 (ต่าง 0) + 1 ออเดอร์ทดสอบที่ยกเลิกแล้ว; รอบ 3 เปิดรับ (ตัด 6 ธ.ค. 23:59)

## งานลำดับที่ 1 — เสร็จแล้ว PR36: พอร์ตการสลับหน้าร้านเข้ากิ่ง feature/cloudflare-migration (รายละเอียดเดิมสำหรับอ้างอิง)
กิ่งนั้นยังเรียก V1 (Apps Script). ถ้า deploy เว็บจากกิ่งนั้นตรง ๆ ลูกค้าจะสั่งไม่ได้ (V1 ปิดแล้ว). ก่อน deploy เว็บครั้งใดก็ตาม ต้อง:
 a. ใส่การเปลี่ยนเดียวกับชุดที่ live: ดู .staging/storefront-switch-20261201/SWITCH-README.md และเทียบ dist/ (= c227b7a) กับ dist-v3/ (= live)
    - index, cart, home-terrain, woven-stride: window.NORX_API="/api/orders" (บรรทัดเดียวต่อหน้า)
    - shop.js = เวอร์ชันจากกิ่ง claude/production-storefront-switch; เพิ่ม pay/index.html + assets/pay-panel.js
    - cart/index.html: โหลด ../assets/pay-panel.js ก่อน shop.js และเอาบล็อก QR KBank เดิม (qr-label/img.qr/qr-hint) ออก
    - scripts/build-cloudflare.mjs: เพิ่ม 'pay' ใน publicPaths
 b. build แล้วเทียบไฟล์กับเว็บจริงทุกไฟล์ (ต้องตรงกับ 9e52d5a6) ก่อนเสนอ deploy; ทุก deploy ต้องให้เจ้าของตอบ "ใช่" ก่อน

## งานถัดไป
2. ป้ายแบบ A5 (commit 2e22a43, ยังไม่ deploy): A5 แนวตั้ง 2 ป้ายแนวนอน 148×105. เจ้าของกังวลว่าขนส่งอ่านยากไหม →
   พิมพ์ตัวอย่าง 1 แผ่นให้คนดูแลขนส่งดูก่อน (ใช้ scripts/dev-orders-admin.mjs = หลังบ้านจำลองข้อมูลปลอม) แล้วปรับ (ข้อเสนอ: ย่อเลขออเดอร์
   ไม่ให้คล้ายเลขพัสดุ, ขยายที่อยู่) → ขออนุมัติ deploy Admin (dry-run ผ่านแล้ว 910.61 KiB; ย้อนได้ที่ 19608c4b) → หลัง deploy เปิดดูหลังบ้านทุกหน้า
   ต้องเสร็จก่อนเริ่มส่งของหลังรับของ 11 ธ.ค.
3. ดูออเดอร์จริงใบแรก: QR กรุงไทยขึ้นหลังกดสั่ง, เมลแจ้งเจ้าของถึง, หลังบ้านเห็น
4. importer: ออเดอร์จ่ายหน้างาน (LATER) ในรอบที่ส่งร้านแล้ว ต้อง import items เป็น production_status='batched' (+ test) — ข้อมูลจริงแก้แล้วด้วย SQL
5. ตัดรอบอัตโนมัติ: ถ้ารอบไม่มีออเดอร์ ให้ยืดรอบเดิมไปอาทิตย์ถัดไปแทนเปิดรอบใหม่ (เจ้าของตกลงแล้ว ทำหลังส่งมอบ Lot 2)
6. ร่างกติกา affiliate บนกระดาษ: สตาฟก่อน; ส่วนลด/ค่าคอมต้องคำนวณต้นทุน-จุดคุ้มทุน (ทำตัวคำนวณให้เจ้าของกรอกเอง);
   นับเฉพาะจ่ายแล้ว+ได้รับของ; จ่ายเดือนละครั้ง เจ้าของโอนเอง ระบบสรุป/แจ้ง/เก็บสลิป; ระบบออกโค้ด+ลิงก์; สตาฟซื้อเองไม่ได้ค่าคอม
7. เล็กน้อย: ข้อความช่องในหน้าภาพรวม; main มี PR #35 merged แล้ว (มีผลแค่สำเนา GitHub Pages ไม่ใช่เว็บจริง)

## ขอบเขต
- ทุกการเขียน Cloudflare/production/V1 ต้องได้ "ใช่" จากเจ้าของสำหรับงานนั้น. ไม่แตะ Events/Media/DNS/Billing. ห้าม force-push
- ห้ามใส่ id/อีเมล/เลขบัญชี/key จริงใน repo, Trello, แชต. ก่อน push: node scripts/preflight.mjs (--full ถ้าแก้โค้ด)
- ผลตรวจทั้งหมดของ cutover เป็น developer-reported / solo self-review — ยังไม่มี independent QA
```
