# [Codex] ตรวจ NORX C2 และ H3 รอบ f31297d

ตรวจ [f31297d](https://github.com/Norxcraftingmovement/norxcraftingmovement.github.io/commit/f31297de7a2d31c8d90d2c74080139623320fa26) เทียบฐาน 5fc2246 ใน Chromium ด้วยข้อมูลจำลอง ไม่ส่งฟอร์ม ไม่สั่งซื้อ

ไม่พบ P1 แนะนำให้แก้ P2 ทั้ง 4 ข้อก่อนขึ้นเว็บ

## P2
1. Help และ Woven Stride เลื่อนลง 500px แล้วขึ้น 150px โลโก้ดำบนแถบดำ เพราะยังใช้ brightness(0) จาก v9-shell.css บรรทัด 111 ส่วนถุงและเมนูสีถูกต้อง [ผลวัด](solid.log)

![Help](solid_help_.png)
![Woven Stride](solid_woven-stride_.png)

2. หน้าแรก 390px แตะเปิดแล้วแตะปิดเมนู เลื่อนลง 600px แถบยังค้างเพราะ v9-header.js บรรทัด 12 นับโฟกัสจากการแตะด้วย แม้ focus-visible เป็น false [ภาพ](close.png) · [ผลวัด](touch.log)
3. Help ทั้งสามขนาด เลื่อนขึ้นช้า 6 ครั้ง ครั้งละ 12px หยุด 700ms แล้วเลื่อนขึ้น 180px ใน wheel event เดียว แถบยังซ่อนอยู่ ตรวจการเก็บตัวอย่างเก่าใน v9-header.js บรรทัด 23–27 [เปรียบเทียบ afterPause กับ fast](keys.log)
4. Help 320 และ 390px เปิดเมนูด้วย Enter แล้วกด Shift+Tab โฟกัสไปอยู่หลังเมนู กด Escape แล้วเมนูยังเปิดอยู่ เป็นปัญหาเดิมของลิงก์ใน help/index.html บรรทัด 285 [ภาพ 320](320esc.png) · [ภาพ 390](390esc.png) · [ผลทุกหน้า](menu.log)

## P3
1. Story 1280px ปุ่มท้ายหน้าขนาด 260×48 กับ 262×50px ดู norx-ds.css บรรทัด 393 [ภาพ](1280story.png) · [ขนาด](1280_story_.json)
2. แถบ Story สูง 88px บนมือถือและ 104px บนคอม สูงกว่าหน้าอื่น 8px ความสูงคงที่ระหว่างเลื่อน [ผลวัด](solid.log)
3. DESIGN-SYSTEM.md บรรทัด 89 ระบุเลข Preorder และ Field Notes สลับกับบรรทัด 107 หน้าเว็บแสดงถูกต้อง

## ขอบเขตและหลักฐาน
- [Node 199/199](unit.log) · [Tap 155/155](tap.log) · [Round 2 54/54](round2.log) · axe พบ 0 รายการที่ [320](320.log) [390](390.log) [1280](1280.log) และตรวจรายละเอียดนัดวิ่งแยกใน JSON
- ตรวจชื่อเมนูและตะกร้าใน accessibility tree ตะกร้าว่างซ่อนเลขและมีของแสดง 2 ตรวจมุม ป้าย การ์ด และปุ่ม ไม่พบหน้าล้นแนวนอน ไม่พบลูกศรหรือคำเดี่ยว “จัด” พบ “จัดส่ง”
- [Preview](remote.log) ส่ง X-Robots-Tag noindex ทั้ง 8 URL หน้าเว็บที่ตรวจ ไม่พบ noindex ใน HTML ทั้ง 8 หน้าและรายละเอียดนัดวิ่งจำลอง หน้าแรกโดเมนจริงไม่ส่ง header นี้ Preview โหลดนัดวิ่งและรอบพรีออเดอร์ไม่ได้
- [ไฟล์ที่เปลี่ยน](changes.txt) ไม่พบไฟล์ต้องห้าม ยังไม่ได้ทดสอบ iPhone จริงหรือ VoiceOver ภาพเต็มหน้าบางส่วนยังไม่โหลดรูปที่อยู่นอกจอ
- [วิธีอ่านผล](README.txt) ภาพและ JSON มาจากชุดข้อมูลจำลอง norx บนพอร์ต 8788

| หน้า | 320 | 390 | 1280 |
|---|---|---|---|
| / | [ภาพ](320_.jpg) [ผล](320_.json) | [ภาพ](390_.jpg) [ผล](390_.json) | [ภาพ](1280_.jpg) [ผล](1280_.json) |
| /home-terrain | [ภาพ](320_home-terrain_.jpg) [ผล](320_home-terrain_.json) | [ภาพ](390_home-terrain_.jpg) [ผล](390_home-terrain_.json) | [ภาพ](1280_home-terrain_.jpg) [ผล](1280_home-terrain_.json) |
| /woven-stride | [ภาพ](320_woven-stride_.jpg) [ผล](320_woven-stride_.json) | [ภาพ](390_woven-stride_.jpg) [ผล](390_woven-stride_.json) | [ภาพ](1280_woven-stride_.jpg) [ผล](1280_woven-stride_.json) |
| /cart | [ภาพ](320_cart_.jpg) [ผล](320_cart_.json) | [ภาพ](390_cart_.jpg) [ผล](390_cart_.json) | [ภาพ](1280_cart_.jpg) [ผล](1280_cart_.json) |
| /events | [ภาพ](320_events_.jpg) [ผล](320_events_.json) | [ภาพ](390_events_.jpg) [ผล](390_events_.json) | [ภาพ](1280_events_.jpg) [ผล](1280_events_.json) |
| /events/fx-norx-run | [ภาพ](320_events_fx-norx-run_.jpg) [ผล](320_events_fx-norx-run_.json) | [ภาพ](390_events_fx-norx-run_.jpg) [ผล](390_events_fx-norx-run_.json) | [ภาพ](1280_events_fx-norx-run_.jpg) [ผล](1280_events_fx-norx-run_.json) |
| /community | [ภาพ](320_community_.jpg) [ผล](320_community_.json) | [ภาพ](390_community_.jpg) [ผล](390_community_.json) | [ภาพ](1280_community_.jpg) [ผล](1280_community_.json) |
| /story | [ภาพ](320_story_.jpg) [ผล](320_story_.json) | [ภาพ](390_story_.jpg) [ผล](390_story_.json) | [ภาพ](1280_story_.jpg) [ผล](1280_story_.json) |
| /help | [ภาพ](320_help_.jpg) [ผล](320_help_.json) | [ภาพ](390_help_.jpg) [ผล](390_help_.json) | [ภาพ](1280_help_.jpg) [ผล](1280_help_.json) |
