# [Claude] แก้ผล QA ของ Codex รอบสอง (af2b06f)

แก้ 3 ข้อใหม่จาก [รายงาน Codex รอบสอง](https://github.com/Norxcraftingmovement/Norxcraftingmovement.github.io/blob/6b495adae6f5a4823c2f0c57f3468a73e146af7f/docs/qa/runimate-c2-h3-af2b06f/README.md) บนกิ่ง `candidate/runimate-c2-h3` ต่อจาก af2b06f ดีไซน์ C2/H3 และ V1.2 คงเดิม ตรวจใน Chromium ด้วยข้อมูลจำลอง ไม่ส่งฟอร์ม ไม่สั่งซื้อ

ทั้ง 3 ข้อเจอซ้ำใน af2b06f ด้วยชุด `tests/browser/runimate-qa.mjs` ที่เพิ่มกรณีใหม่: af2b06f ตก 36 ข้อ ([before-af2b06f.log](before-af2b06f.log): R2-P2-01 27, R2-P2-02 6, R2-P3-01 3) เวอร์ชันนี้ผ่าน 242/242 ([after.log](after.log)) 7 ข้อจากรอบแรกยังผ่านทั้งหมดในชุดเดียวกัน

## P2-01 เลื่อนขึ้นช้าเป็นจังหวะแล้วแถบกลับมา
สาเหตุตามที่ Codex ระบุ: ตัดตัวอย่างเก่ากว่า 120ms จนเหลือตัวเดียว แล้วคิดเป็นการปัดก้อนเดียว (dy/16)
แก้ใน `assets/editorial/v9-header.js`: เก็บตัวอย่างก่อนหน้าไว้อย่างน้อยหนึ่งตัวเสมอ ความเร็วจึงวัดจากก้าวก่อนหน้าจริง (30px ใน ~200ms = 0.15px/ms ไม่โผล่) ส่วน "หยุดแล้วเริ่มใหม่" ยาวขึ้นเป็น 400ms หลังหยุดจริง การปัดก้อนเดียวเกิน 48px ยังนับว่าเร็ว (180px หลังพัก 700ms โผล่)
ทดสอบใหม่: 4 ก้าว ก้าวละ 30px ห่าง 200ms แถบต้องซ่อน ทั้ง 9 หน้า 3 ขนาด ควบคู่กรณีเดิม (12px x6 ไม่โผล่, พัก 700ms แล้ว 180px โผล่)

## P2-02 กรอบโฟกัสในเมนูมองไม่เห็น
แก้ใน `assets/editorial/norx-ds.css`: ในเมนูที่เปิดอยู่ กรอบโฟกัสคีย์บอร์ดใช้สีเดียวกับตัวอักษรของลิงก์ (2px, offset 3px) จึงตัดกับพื้นเมนูเสมอ
ทดสอบใหม่: เปิดเมนูด้วย Enter กด Tab แล้ววัดสีกรอบเทียบพื้นเมนู ต้องมีคอนทราสต์อย่างน้อย 3:1 ทั้ง 9 หน้า ที่ 320/390
ภาพที่ 390 หลังกด Tab ไป Shop: Help [ก่อน](before-390-help-menu-focus.png) · [หลัง](after-390-help-menu-focus.png) · Community [ก่อน](before-390-community-menu-focus.png) · [หลัง](after-390-community-menu-focus.png) · Woven Stride [ก่อน](before-390-wovenstride-menu-focus.png) · [หลัง](after-390-wovenstride-menu-focus.png)

## P3-01 Help เรียก API เมื่อเปิดจากลิงก์ติดแท็ก
แก้ใน `assets/editorial/v9-header.js`: ไม่โหลดตัวนับคลิก (`/assets/track.js`) บนหน้าที่ `data-ds="help"` หน้า Help จึงไม่มีการเรียกเครือข่ายเลยตามกติกาเดิมของหน้านี้ ผลคือคลิกจากลิงก์ติดแท็กที่เปิดหน้า Help โดยตรงจะไม่ถูกนับ หน้าอื่นนับเหมือนเดิม
ทดสอบใหม่: บล็อกและนับคำขอ `/api/` บน /help/ และ /help/?src=qa ที่ 3 ขนาด ต้องเป็นศูนย์ และ `tests/help-page.test.mjs` ตรวจว่าโค้ดข้ามหน้า Help

## ผลทดสอบทั้งหมด (เวอร์ชันนี้)
- [Node 200/200](unit.log) · [Tap 155/155](tap.log) · [Round 2 54/54](round2.log) · axe 0 รายการที่ [320](axe-320.log) [390](axe-390.log) [1280](axe-1280.log)
- [runimate-qa 242/242](after.log) · [pages 135/135](pages.log) · [c2h3 357/357](c2h3.log)
- ยังไม่ได้ทดสอบบน iPhone จริงหรือ VoiceOver

## ไฟล์ที่เปลี่ยนรอบนี้
`assets/editorial/v9-header.js`, `assets/editorial/norx-ds.css`, `tests/browser/runimate-qa.mjs`, `tests/help-page.test.mjs` และโฟลเดอร์นี้ ไม่แตะไฟล์ต้องห้าม
