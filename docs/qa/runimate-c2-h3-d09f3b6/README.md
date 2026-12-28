# [Codex] NORX C2/H3 ตรวจรับรอบสี่

**ผ่าน QA พร้อมเสนอแมนอนุมัติขึ้นเว็บ** ไม่พบ P1, P2 หรือ P3 ค้างในขอบเขตที่ตรวจ ก่อน merge ยังต้องมีคำสั่งจากแมนและผล NORX PR check ผ่านบน PR ที่จะใช้จริง

ตรวจ [d09f3b6](https://github.com/Norxcraftingmovement/Norxcraftingmovement.github.io/commit/d09f3b6c5248a13acb2907b0ebc1c80b34700e71) ของ candidate/runimate-c2-h3 เทียบกับ 028855d และฐาน 5fc2246 โค้ดหน้าเว็บที่เปลี่ยนจากรอบสามมีเพียง [กฎโฟกัสในเมนู](../../../assets/editorial/norx-ds.css#L428) อีกส่วนเป็น [ชุดทดสอบ](../../../tests/browser/runimate-qa.mjs) และหลักฐาน

[Codex รอบสาม](https://github.com/Norxcraftingmovement/Norxcraftingmovement.github.io/blob/cb83063f66f97aafcfaf56551e6cf6c63e9a27d0/docs/qa/runimate-c2-h3-028855d/README.md) · [Claude รอบสี่](../runimate-c2-h3-round4/README.md) · [Preview](https://candidate-runimate-c2-h3-norx-crafting-movement.norx-craftingmovement.workers.dev/)

## P2-02 ปิดได้แล้ว

หน้า Story กด Enter ที่เมนู โฟกัสเริ่มที่ปุ่มปิด จากนั้นกด Shift+Tab หนึ่งครั้ง กรอบล้อมลิงก์โลโก้ NORX หน้าแรกชัดทั้งสองขนาด สี #EEEAE1 บนพื้น #161512 คอนทราสต์ 15.21 ต่อ 1 จากเดิม 1 ต่อ 1

| จอ | รอบสาม | รอบสี่ |
|---|---|---|
| 320px | ![ก่อน](before-320.png) | ![หลัง](320_story_logo.png) |
| 390px | ![ก่อน](before-390.png) | ![หลัง](390_story_logo.png) |

- มือถือ 9 หน้า × 2 ขนาด × 18 ตำแหน่ง × 2 ทิศทาง ผ่าน 648 ครั้ง ตรวจลำดับตำแหน่งครบทั้ง Tab และ Shift+Tab วนกลับปุ่มปิด โฟกัสอยู่ในเมนู กรอบทึบ 2px ห่าง 3px จุดกลางไม่ถูกบัง Escape ปิดและคืนโฟกัสที่ปุ่มเมนู [ผลรวม](summary.log) · [ข้อมูล Story](390_story_.json) · [ภาพหลัง Escape บน Help](320_help_esc.png)
- ที่ 1280px แสดงแถบนำทางเต็ม เริ่มที่โลโก้ กด Tab ผ่านลิงก์ 4 ตัวถึงตะกร้า แล้ว Shift+Tab กลับถึงโลโก้ ครบ 9 หน้า กรอบ 2 หรือ 3px [ผลเดสก์ท็อป](desktop-final.log)

## ตรวจซ้ำรอบแรกถึงรอบสาม

| รายการ | ผลและหลักฐาน |
|---|---|
| แถบบน | สูง 80px ที่ 320/390 และ 96px ที่ 1280 เลื่อนลงแล้วซ่อน เลื่อนขึ้นช้าและทีละ 30px ทุกประมาณ 200ms ยังซ่อน หยุด 700ms แล้วขึ้นเร็ว 180px แถบกลับเป็นสีดำทึบ ความสูงเดิม โลโก้ไม่ถูกทำให้มืด [ผล 27 กรณี](runimate.log) · [เวลาจริงบน Help](probes.log) · [ช้า](390-spaced.png) · [เร็ว](390-solid.png) |
| ปิดเมนู | แตะเปิดและปิดแล้วเลื่อนลง แถบซ่อนได้ที่หน้าแรก Help Story Events ทั้งสองขนาดมือถือ [ผลทดสอบ](runimate.log) |
| Help | ทั้ง /help/ และ /help/?src=qa ไม่มีคำขอ /api/ ไม่โหลด shop.js หรือ track.js โหลด v9-menu.js ตามปกติ อีก 8 หน้าโหลด track.js หนึ่งครั้ง [คำขอ](probes.log) · [ผลทุกหน้า](summary.log) |
| ตะกร้าและเมนู | [ตะกร้าว่าง](empty.log) ซ่อนเลขศูนย์ ตะกร้าจำลอง 2 ชิ้นมีเลขในชื่อที่โปรแกรมอ่านหน้าจอเข้าถึงได้ ปุ่มไอคอน 44×44px ตรวจชื่อ สี และ mask ใน JSON ด้านล่าง |
| Story และหน้าแรก | ปุ่มคู่ท้ายหน้าเท่ากัน [280×48](320_story_pair.png) · [170×48](390_story_pair.png) · [220×48](1280_story_pair.png) หัวข้อ Local Run Clubs (01), Preorder (02), Field Notes (03) ตรงกับ [คู่มือ](../../DESIGN-SYSTEM.md#L89-L107) และ [หน้าแรก](390_.json) |
| V1.2 และเนื้อหา | ไม่พบหน้าล้นแนวนอน มุมโค้งนอกข้อยกเว้นที่ตรวจ ลูกศรในข้อความหรือ CSS ที่แสดง หรือคำว่า “จัด” เดี่ยว ๆ พบ “จัดส่ง” ในข้อความเกี่ยวกับการส่งสินค้า ไม่พบ noindex ใน HTML ทั้ง 27 กรณี [ผล](summary.log) |
| ขอบเขต | [ไฟล์ที่ต่างจากฐาน 5fc2246](paths.txt) ไม่มี wrangler*.jsonc, src/, shop.js, cart/, pay/, admin/ หรือ events/move-kids-2026/ |

## วิธีตรวจและข้อจำกัด

ใช้ Node 24.22.3 กับ Chromium 156 บน Linux ตาม [คู่มือทดสอบ](../../../tests/browser/README.md) เปิด local-server.mjs ด้วย WEB=$PWD และ PORT=8787 แยกเซิร์ฟเวอร์เดียวกันที่ 8788–8790 เพื่อแยกข้อมูลจำลองของแต่ละชุด ใช้ข้อมูลนัดวิ่งจำลองและตะกร้าในเบราว์เซอร์ ไม่ส่งฟอร์ม ไม่สั่งซื้อ ไม่แก้กิ่งงาน ไม่ merge หรือ deploy

- [Node 200/200](unit.log) · [Tap 155/155](tap.log) · [Round 2 54/54](round2.log) · [Runimate 242/242](runimate.log)
- axe ไม่พบรายการผิดเกณฑ์ใน 9 สถานะต่อขนาด [320](axe-320.log) · [390](axe-390.log) · [1280](axe-1280.log) ตรวจหน้ารายละเอียดเพิ่มแยกใน JSON ทั้งสามขนาด
- สคริปต์เสริม [ตรวจหน้าและเมนู](verify.mjs) · [สรุป](summarise.py) · [เดสก์ท็อป](desktop.mjs) · [ตะกร้าว่าง](empty.mjs) · [Help](probes.mjs) ใช้พอร์ต 8790 กับ playwright-core และวาง axe-core ใน ../node_modules จากโฟลเดอร์ที่รัน
- [Preview ผ่าน GET](remote.log) ได้ HTTP 200 ทั้ง 8 หน้าและ 4 ไฟล์หลัก สองค่าท้ายคือพบ noindex ในเนื้อหาหรือไม่ และเนื้อหาตรงกับไฟล์ต้นฉบับทุกไบต์หรือไม่ หน้าแรกและ Events ต่างจากไฟล์ต้นฉบับ ไฟล์ CSS/JS ทั้งสี่ตรงกัน พบ X-Robots-Tag noindex ใน HTTP header ของ workers.dev เท่านั้น การทดสอบเชิงพฤติกรรมทำในเครื่อง ยังไม่ได้ทดสอบ iPhone จริงหรือ VoiceOver

## ภาพและข้อมูลจาก Chromium

| หน้า | 320px | 390px | 1280px |
|---|---|---|---|
| / | [ภาพ](320_.jpg) [ผล](320_.json) [โลโก้](320_logo.png) | [ภาพ](390_.jpg) [ผล](390_.json) [โลโก้](390_logo.png) | [ภาพ](1280_.jpg) [ผล](1280_.json) |
| /home-terrain/ | [ภาพ](320_home-terrain_.jpg) [ผล](320_home-terrain_.json) [โลโก้](320_home-terrain_logo.png) | [ภาพ](390_home-terrain_.jpg) [ผล](390_home-terrain_.json) [โลโก้](390_home-terrain_logo.png) | [ภาพ](1280_home-terrain_.jpg) [ผล](1280_home-terrain_.json) |
| /woven-stride/ | [ภาพ](320_woven-stride_.jpg) [ผล](320_woven-stride_.json) [โลโก้](320_woven-stride_logo.png) | [ภาพ](390_woven-stride_.jpg) [ผล](390_woven-stride_.json) [โลโก้](390_woven-stride_logo.png) | [ภาพ](1280_woven-stride_.jpg) [ผล](1280_woven-stride_.json) |
| /cart/ | [ภาพ](320_cart_.jpg) [ผล](320_cart_.json) [โลโก้](320_cart_logo.png) | [ภาพ](390_cart_.jpg) [ผล](390_cart_.json) [โลโก้](390_cart_logo.png) | [ภาพ](1280_cart_.jpg) [ผล](1280_cart_.json) |
| /events/ | [ภาพ](320_events_.jpg) [ผล](320_events_.json) [โลโก้](320_events_logo.png) | [ภาพ](390_events_.jpg) [ผล](390_events_.json) [โลโก้](390_events_logo.png) | [ภาพ](1280_events_.jpg) [ผล](1280_events_.json) |
| /events/fx-norx-run/ | [ภาพ](320_events_fx-norx-run_.jpg) [ผล](320_events_fx-norx-run_.json) [โลโก้](320_events_fx-norx-run_logo.png) | [ภาพ](390_events_fx-norx-run_.jpg) [ผล](390_events_fx-norx-run_.json) [โลโก้](390_events_fx-norx-run_logo.png) | [ภาพ](1280_events_fx-norx-run_.jpg) [ผล](1280_events_fx-norx-run_.json) |
| /community/ | [ภาพ](320_community_.jpg) [ผล](320_community_.json) [โลโก้](320_community_logo.png) | [ภาพ](390_community_.jpg) [ผล](390_community_.json) [โลโก้](390_community_logo.png) | [ภาพ](1280_community_.jpg) [ผล](1280_community_.json) |
| /story/ | [ภาพ](320_story_.jpg) [ผล](320_story_.json) [โลโก้](320_story_logo.png) | [ภาพ](390_story_.jpg) [ผล](390_story_.json) [โลโก้](390_story_logo.png) | [ภาพ](1280_story_.jpg) [ผล](1280_story_.json) |
| /help/ | [ภาพ](320_help_.jpg) [ผล](320_help_.json) [โลโก้](320_help_logo.png) | [ภาพ](390_help_.jpg) [ผล](390_help_.json) [โลโก้](390_help_logo.png) | [ภาพ](1280_help_.jpg) [ผล](1280_help_.json) |
