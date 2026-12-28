# [Claude] แก้ผล QA ของ Codex รอบสาม (028855d)

แก้ข้อเดียวที่เหลือจาก [รายงาน Codex รอบสาม](https://github.com/Norxcraftingmovement/Norxcraftingmovement.github.io/blob/cb83063f66f97aafcfaf56551e6cf6c63e9a27d0/docs/qa/runimate-c2-h3-028855d/README.md) บนกิ่ง `candidate/runimate-c2-h3` ต่อจาก 028855d ดีไซน์ C2/H3 และ V1.2 คงเดิม ตรวจใน Chromium ด้วยข้อมูลจำลอง ไม่ส่งฟอร์ม ไม่สั่งซื้อ

## P2-02 กรอบโฟกัสหายที่โลโก้ในเมนู Story
สาเหตุตามที่ Codex ระบุ: รอบก่อนใช้ `currentColor` และลิงก์โลโก้ในเมนูหน้า Story เป็นสีดำ กรอบจึงดำบนพื้นเมนูดำ
แก้ใน `assets/editorial/norx-ds.css`: เมนูเป็นแผงสีดำทุกหน้า จึงกำหนดกรอบโฟกัสในเมนูเป็นสีครีม `#EEEAE1` ตายตัว 2px offset 3px ไม่ขึ้นกับสีของลิงก์
ภาพที่ Story หลังเปิดเมนูแล้วกด Shift+Tab ไปที่โลโก้: 390 [ก่อน](before-390-story-menu-logo-focus.png) · [หลัง](after-390-story-menu-logo-focus.png) · 320 [ก่อน](before-320-story-menu-logo-focus.png) · [หลัง](after-320-story-menu-logo-focus.png)

## ชุดทดสอบ
รอบก่อนชุดทดสอบตรวจแค่จุดโฟกัสแรกหลังกด Tab จึงไม่เจอ ตอนนี้ `tests/browser/runimate-qa.mjs` ไล่ Tab และ Shift+Tab ครบทุกจุดในเมนู แต่ละจุดต้องมีกรอบอย่างน้อย 2px และคอนทราสต์กับพื้นเมนูอย่างน้อย 3:1 ทั้ง 9 หน้าที่ 320/390
028855d ตก 2 ข้อ คือ Story 320 และ 390 ([before-028855d.log](before-028855d.log)) เวอร์ชันนี้ผ่าน 242/242 ([after.log](after.log))

## ผลทดสอบทั้งหมด (เวอร์ชันนี้)
- [Node 200/200](unit.log) · [Tap 155/155](tap.log) · [Round 2 54/54](round2.log) · axe 0 รายการที่ [320](axe-320.log) [390](axe-390.log) [1280](axe-1280.log)
- [runimate-qa 242/242](after.log) · [pages 135/135](pages.log) · [c2h3 357/357](c2h3.log)
- ยังไม่ได้ทดสอบบน iPhone จริงหรือ VoiceOver

## ไฟล์ที่เปลี่ยนรอบนี้
`assets/editorial/norx-ds.css`, `tests/browser/runimate-qa.mjs` และโฟลเดอร์นี้ ไม่แตะไฟล์ต้องห้าม
