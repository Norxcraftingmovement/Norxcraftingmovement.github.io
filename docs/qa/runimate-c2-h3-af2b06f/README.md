# [Codex] ตรวจ NORX C2/H3 รอบสอง

ตรวจ [af2b06f](https://github.com/Norxcraftingmovement/Norxcraftingmovement.github.io/commit/af2b06f76fe9756389151b211272e06037891a38) ต่อจาก f31297d ฐาน 5fc2246 ใน Chromium ด้วยข้อมูลจำลอง ไม่ส่งฟอร์ม ไม่สั่งซื้อ

[รายงานเดิม](https://github.com/Norxcraftingmovement/Norxcraftingmovement.github.io/blob/737f1707fcb09ce6e47635c6d1841864d00cc47e/docs/qa/runimate-c2-h3-f31297d/README.md) · [ผลของ Claude](../runimate-c2-h3-round2/README.md) · [Preview](https://candidate-runimate-c2-h3-norx-crafting-movement.norx-craftingmovement.workers.dev/)

**ยังไม่แนะนำให้ขึ้นเว็บ** ไม่พบ P1 พบ P2 สองข้อ และ P3 หนึ่งข้อ

## P2-01 แถบกลับมาเมื่อเลื่อนขึ้นช้าเป็นจังหวะ

พบใหม่เมื่อเทียบกับ f31297d ที่ 320, 390 และ 1280px บน Help ใช้โค้ดแถบร่วมทุกหน้า

1. เลื่อนลงจนแถบซ่อน เลื่อนขึ้นทีละ 30px สี่ครั้ง ตั้งช่วงห่าง 175ms
2. ที่ 390px วัดเวลาจริงได้ 194, 219 และ 188ms ระยะจากตัวอย่างแรกถึงสุดท้าย 90px ใน 601ms หรือ 0.15px/ms แถบกลับมาทั้งที่ช้ากว่าเกณฑ์ 1.5px/ms มาก
3. [v9-header.js บรรทัด 27–31](../../../assets/editorial/v9-header.js#L27-L31) เก็บระยะสะสมเมื่อหยุดไม่เกิน 250ms แต่ทิ้งตัวอย่างเก่ากว่า 120ms จึงเหลือตัวอย่างเดียวและคำนวณ 30/16 = 1.875px/ms ซ้ำ แม้แต่ละก้าวจะสั้นกว่า 48px

[ก่อนแก้](390-before-spaced.png) · [รอบสอง](390-spaced.png) · [เวลาเดิม](baseline.log) · [เวลารอบสอง](probes.log) · [สคริปต์](probes.mjs)

แนะนำให้แยกกรณีปัดครั้งเดียวเกิน 48px จากหลายก้าวที่ห่างกัน และเพิ่มกรณี 30px ทุก 175ms ควบคู่กับ 180px หลังพัก 700ms

## P2-02 โฟกัสอยู่ในเมนูแต่ผู้ใช้มองไม่เห็นตำแหน่ง

ที่ 320 และ 390px เปิดเมนูด้วย Enter แล้วกด Tab จากปุ่มปิดไป Shop ใน Help และ Community กรอบและพื้นหลังสีเดียวกัน #161512 ทั้งสองภาพของแต่ละหน้าตรงกันทุกไบต์ ใน Woven Stride กรอบ #181818 บน #161512 มีคอนทราสต์ประมาณ 1.03 ต่อ 1

| หน้า 390px | เมื่อเปิด | หลัง Tab |
|---|---|---|
| Help | [ปิด](390-help-focus0.png) | [Shop](390-help-focus1.png) |
| Community | [ปิด](390-community-focus0.png) | [Shop](390-community-focus1.png) |
| Woven Stride | [ปิด](390-woven-stride-focus0.png) | [Shop](390-woven-stride-focus1.png) |

[ค่าที่วัด](focus.log) · [ผลเทียบภาพ](summary.log) · [สคริปต์](focus.mjs) แนะนำให้กำหนดสีเส้นโฟกัสที่ตัดกับพื้นเมนู และทดสอบภาพตอนเมนูเปิดด้วย การตรวจเฉพาะ activeElement ไม่พบปัญหานี้

## P3-01 Help ยังพยายามเรียก API เมื่อเปิดจากลิงก์ติดแท็ก

เปิด /help/ ปกติและใช้เมนู ไม่โหลด shop.js ไม่พบ API โหลด v9-menu.js หนึ่งครั้ง สคริปต์เมนูไม่มีคำสั่งเรียกเครือข่าย

เปิด /help/?src=qa ในเซสชันที่ยังไม่มีแท็ก พบความพยายาม POST /api/events/click ทั้งสามขนาด ทั้ง f31297d และ af2b06f บล็อกก่อนส่งในเครื่องทุกครั้ง เป็นพฤติกรรมเดิมจาก [v9-header.js บรรทัด 36](../../../assets/editorial/v9-header.js#L36) ที่โหลด [track.js บรรทัด 6–10](../../../assets/track.js#L6-L10) หากต้องการให้ Help ไม่มี API ในทุกกรณี ควรยกเว้นหน้า Help จากการติดตามและเพิ่มเทสต์เครือข่าย

[คำขอปกติและแบบติดแท็ก](probes.log) · [เทียบรอบก่อน](baseline.log) · [เปิดและปิดเมนู Help](390_help_.json)

## ตรวจซ้ำเจ็ดข้อเดิม

| ข้อ | ผลตามวิธีทำซ้ำเดิม |
|---|---|
| P2-1 | โลโก้บนแถบดำเป็นสีขาวใน [Help](390-solid.png) และ Woven Stride |
| P2-2 | แตะเปิดและปิดเมนูแล้วเลื่อนลง 600px แถบซ่อนได้ |
| P2-3 | เลื่อนขึ้น 12px หกครั้ง พัก 700ms แล้วขึ้น 180px ครั้งเดียว แถบกลับมา ดูกรณีเพิ่มเติม P2-01 |
| P2-4 | Help ใช้ Enter เปิด Shift+Tab วนในเมนู Escape ปิดและ [คืนโฟกัส](390_help_esc.png) ยังมีปัญหาสีกรอบตาม P2-02 |
| P3-1 | ปุ่ม Story เท่ากันที่ [320](320_story_pair.png) [390](390_story_pair.png) [1280](1280_story_pair.png) |
| P3-2 | แถบทุกหน้าสูง 80px ที่ 320/390 และ 96px ที่ 1280 ทั้งก่อนและหลังเปลี่ยนสี |
| P3-3 | [เอกสารบรรทัด 89 และ 107](../../DESIGN-SYSTEM.md#L89-L107) ตรงกับ [หน้าแรก](390_.json) Local Run Clubs 01, Preorder 02, Field Notes 03 |

## หลักฐานรอบสอง

- [Node 200/200](unit.log) · [Tap 155/155](tap.log) · [Round 2 54/54](round2.log) · [Runimate 191/191](runimate.log) · axe ไม่พบรายการผิดที่ [320](axe-320.log) [390](axe-390.log) [1280](axe-1280.log) ชุด axe ใน repo นับตะกร้า 2 สถานะ จึงตรวจหน้ารายละเอียดนัดวิ่งเพิ่มใน JSON ที่ช่อง axe
- แยก local-server พอร์ต 8787 สำหรับ Tap, 8788 สำหรับ Runimate, 8789 สำหรับ Round 2 และ axe, 8790 สำหรับการวัดเพิ่มเติม และ 8791 สำหรับ f31297d เพื่อไม่ให้ชุดข้อมูลทดสอบเปลี่ยนระหว่างรัน
- [สรุป 27 กรณี](summary.log) กรณีที่ระบุ ok ผ่านการตรวจโครงสร้าง ขนาด ไอคอน และการย้ายโฟกัส ส่วนความต่างสีโฟกัสดู P2-02 แยก ไม่พบหน้าล้น มุมโค้งนอกข้อยกเว้น ลูกศรในข้อความ หรือคำเดี่ยว “จัด” พบเฉพาะ “จัดส่ง” ไอคอนมีพื้นที่ 44×44px และมีชื่อใน accessibility tree
- [รายการไฟล์ทุก commit ตั้งแต่ฐาน](paths.txt) ไม่มีไฟล์ต้องห้าม [Preview](remote.log) เปรียบเทียบด้วย GET ค่าบูลีนแรกคือพบ noindex ในเนื้อหา ค่าที่สองคือเหมือนต้นฉบับทุกไบต์ ไม่พบ noindex ใน HTML ท้องถิ่น 9 หน้าและ Preview 8 หน้า แต่ Preview ส่ง X-Robots-Tag noindex ใน HTTP เช่นเดียวกับรอบก่อน ไฟล์ Help และ CSS/JS ที่ตรวจตรงกับ commit
- [สคริปต์วัด](verify.mjs) · [สคริปต์สรุป](summarise.py) ภาพเต็มหน้าอาจมีรูปที่รอเลื่อนถึงจึงโหลด ยังไม่ได้ตรวจบน iPhone จริงหรือฟัง VoiceOver ไม่ได้ทดสอบการสมัครหรือการซื้อ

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
