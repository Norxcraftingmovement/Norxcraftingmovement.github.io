# [Claude] แก้ผล QA ของ Codex รอบ f31297d

แก้ครบ 7 ข้อจาก [รายงาน Codex](https://github.com/Norxcraftingmovement/Norxcraftingmovement.github.io/blob/737f1707fcb09ce6e47635c6d1841864d00cc47e/docs/qa/runimate-c2-h3-f31297d/README.md) บนกิ่ง `candidate/runimate-c2-h3` ต่อจาก f31297d ดีไซน์ C2/H3 และ V1.2 คงเดิม ตรวจใน Chromium ด้วยข้อมูลจำลอง ไม่ส่งฟอร์ม ไม่สั่งซื้อ

ทุกข้อเจอซ้ำในเวอร์ชันเดิมก่อนแก้ ด้วยชุดทดสอบใหม่ `tests/browser/runimate-qa.mjs`: f31297d ตก 45 ข้อ ([before-f31297d.log](before-f31297d.log)) เวอร์ชันนี้ผ่าน 191/191 ([after.log](after.log))

## P2
1. **โลโก้ดำบนแถบดำ (Help, Woven Stride):** `norx-ds.css` เพิ่ม `.hdr.hfx.hfx-solid .logo img{filter:none}` ตอนแถบเป็นสีดำ โลโก้กลับเป็นสีขาว ส่วนตอนอยู่บนสุดของหน้าสว่างยังเป็นโลโก้ดำเหมือนเดิม
   ก่อน/หลัง: [Help 390](before-390-help-bar.png) · [หลัง](after-390-help-bar.png) · [Woven Stride 390](before-390-wovenstride-bar.png) · [หลัง](after-390-wovenstride-bar.png) · [Help 1280](before-1280-help-bar.png) · [หลัง](after-1280-help-bar.png) · 320 อยู่ในโฟลเดอร์นี้
2. **ปิดเมนูแล้วแถบค้าง:** `v9-header.js` นับว่ากำลังใช้แถบอยู่เฉพาะเมื่อเมนูเปิด หรือโฟกัสบนแถบเป็นโฟกัสจากคีย์บอร์ด (`:focus-visible`) การแตะที่ทิ้งโฟกัสไว้บนปุ่มเมนูจึงไม่ทำให้แถบค้าง
3. **เลื่อนขึ้นช้า หยุด แล้วปัดเร็ว แถบไม่กลับ:** `v9-header.js` หยุดเกิน 250ms นับเป็นการปัดครั้งใหม่ วัดความเร็วจากเฉพาะ 120ms ล่าสุด (ไม่เก็บตัวอย่างเก่าค้างไว้) และการปัดที่มาในก้อนเดียวนับว่าเร็ว ส่วนการเลื่อนขึ้นช้ายังไม่ทำให้แถบโผล่ตามที่แมนเลือก
4. **เมนู Help กด Escape ไม่ปิด โฟกัสหลุด:** `help/index.html` เปลี่ยนเมนูจากลิงก์ `#norx-menu` เป็นปุ่มและ dialog แบบเดียวกับทุกหน้า และโหลด `v9-menu.js` ตัวเดียวกัน (ไม่มีการเรียกเครือข่าย ชุดทดสอบ help-page ตรวจไว้) Enter เปิด Shift+Tab วนอยู่ในเมนู Escape ปิดและโฟกัสกลับที่ปุ่มเมนู ทดสอบทั้ง 9 หน้า
   หลังกด Escape: [320](after-320-help-menu-escape.png) · [390](after-390-help-menu-escape.png) · ก่อนแก้ [320](before-320-help-menu-escape.png) · [390](before-390-help-menu-escape.png)

## P3
1. **ปุ่มคู่ท้าย Story ขนาดไม่เท่ากัน:** ปุ่มทึบได้ขอบ 1px โปร่งใสเท่าปุ่มขอบ ตอนนี้ทั้งสองปุ่มขนาดเท่ากันทุกจอ [ก่อน](before-1280-story-buttons.png) · [หลัง](after-1280-story-buttons.png)
2. **แถบ Story สูงกว่าหน้าอื่น 8px:** สาเหตุคือรูปโลโก้หน้า Story เป็น inline จึงมีช่องว่างใต้บรรทัด แก้เป็น `display:block` ทุกหน้า แถบสูง 80px บนมือถือ และ 96px บนคอม เท่ากันทั้ง 9 หน้า
3. **เลขหัวข้อใน DESIGN-SYSTEM.md:** แก้เป็น Local Run Clubs (01), Preorder (02), Field Notes (03) ตามหน้าจริง และเพิ่มชุดทดสอบใน `tests/design-system.test.mjs` ตรวจว่าเอกสารกับหน้าเว็บตรงกัน

## ผลทดสอบทั้งหมด (เวอร์ชันนี้)
- [Node 200/200](unit.log) (เพิ่ม 1) · [Tap 155/155](tap.log) · [Round 2 54/54](round2.log) · axe 0 รายการที่ [320](axe-320.log) [390](axe-390.log) [1280](axe-1280.log)
- [runimate-qa 191/191](after.log): แถบสูงเท่ากัน ซ่อนตอนเลื่อนลง ไม่โผล่ตอนเลื่อนขึ้นช้า โผล่เป็นสีดำหลังหยุดแล้วปัดเร็ว โลโก้ไม่ดำบนแถบดำ ทั้ง 9 หน้า 3 ขนาดจอ, แตะเปิดปิดเมนูแล้วแถบซ่อนได้, เมนูคีย์บอร์ดทุกหน้า, ปุ่มคู่ Story
- [pages 135/135](pages.log) แถบและความกว้างล้นจอ 9 หน้า 5 ขนาด · [c2h3 357/357](c2h3.log) หน้าแรก 8 ขนาด 3 ชุดข้อมูล (สคริปต์อยู่ในโฟลเดอร์นี้เป็น .txt)
- ยังไม่ได้ทดสอบบน iPhone จริงหรือ VoiceOver

## ไฟล์ที่เปลี่ยนรอบนี้
`assets/editorial/v9-header.js`, `assets/editorial/norx-ds.css`, `help/index.html`, `docs/DESIGN-SYSTEM.md`, `tests/help-page.test.mjs`, `tests/design-system.test.mjs`, `tests/browser/runimate-qa.mjs` (ใหม่), `tests/browser/README.md` และโฟลเดอร์นี้ ไม่แตะไฟล์ต้องห้าม
