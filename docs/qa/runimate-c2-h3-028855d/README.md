# [Codex] NORX C2/H3 ตรวจรอบสาม

ตรวจ [028855d](https://github.com/Norxcraftingmovement/Norxcraftingmovement.github.io/commit/028855defa6240fdb8fa1e7d235f8e3103aba428) ต่อจาก af2b06f ฐาน 5fc2246 ด้วย Chromium และข้อมูลจำลอง ไม่ส่งฟอร์มหรือคำสั่งซื้อ

[รายงาน Codex รอบสอง](https://github.com/Norxcraftingmovement/Norxcraftingmovement.github.io/blob/6b495adae6f5a4823c2f0c57f3468a73e146af7f/docs/qa/runimate-c2-h3-af2b06f/README.md) · [หลักฐาน Claude รอบสาม](../runimate-c2-h3-round3/README.md) · [Preview](https://candidate-runimate-c2-h3-norx-crafting-movement.norx-craftingmovement.workers.dev/)

**ยังไม่แนะนำให้ขึ้นเว็บ** พบ P2 หนึ่งข้อ ไม่พบ P1 หรือ P3

## P2-02 กรอบโฟกัสหายที่โลโก้ในเมนู Story

อาการใหม่ใน 028855d ที่ 320 และ 390px บนหน้า /story/ เมื่อเปิดเมนูด้วย Enter โฟกัสเริ่มที่ปุ่มปิด กด Shift+Tab หนึ่งครั้งจะไปที่ลิงก์ “NORX หน้าแรก” ด้านซ้ายบน ผู้ใช้คีย์บอร์ดมองไม่เห็นว่าตอนนี้เลือกอะไรอยู่

| จอ | af2b06f | 028855d |
|---|---|---|
| 390px | ![เดิม มีกรอบสีส้ม](8791-390-story-1.png) | ![รอบสาม ไม่เห็นกรอบ](8790-390-story-1.png) |
| 320px | ![เดิม มีกรอบสีส้ม](8791-320-story-1.png) | ![รอบสาม ไม่เห็นกรอบ](8790-320-story-1.png) |

[บันทึกค่าและลิงก์ที่รับโฟกัส](logo.log) · [วิธีทดสอบ](logo.mjs) พอร์ต 8791 คือรอบสอง 8790 คือรอบสาม

- [Story บรรทัด 116 และ 123](../../../story/index.html#L116-L123) กำหนดสีลิงก์และพื้นเมนูเป็น #161512 ทั้งคู่ [กฎใหม่บรรทัด 428](../../../assets/editorial/norx-ds.css#L428) ใช้ currentColor เป็นสีกรอบ จึงได้คอนทราสต์ 1:1 แม้ :focus-visible จะเป็นจริง กรอบเดิมเป็น #A85829
- [เทสต์ใน repo](../../../tests/browser/runimate-qa.mjs#L75-L80) กด Tab หนึ่งครั้งแล้ววัดเฉพาะ Shop ขณะที่ลิงก์โลโก้เข้าถึงด้วย Shift+Tab จากปุ่มปิด
- แนะนำให้ใช้สีอ่อนชัดเจนกับกรอบของลิงก์โลโก้ในเมนู และเพิ่มเทสต์วัดสีหลัง Shift+Tab จากปุ่มปิด รวมทั้งไล่ทุกตำแหน่งในเมนู

## ผลตรวจสามข้อจากรอบสอง

| ข้อ | ผล | หลักฐาน |
|---|---|---|
| P2-01 | ผ่าน เลื่อนขึ้นทีละ 30px สี่ครั้ง เว้นช่วงประมาณ 200ms แถบยังซ่อนทั้ง 27 กรณี เมื่อหยุดแล้วขึ้นเร็ว 180px แถบกลับมาเป็นสีดำ | [ผลทุกหน้า](runimate.log) · [เวลาและตำแหน่ง Help](probes.log) · [ช้า](390-spaced.png) · [เร็ว](390-solid.png) |
| P2-02 | ผ่านในสามหน้าเดิม ยังเหลือโลโก้ Story ตามข้อข้างต้น | [Help](390_help_shop.png) · [Community](390_community_shop.png) · [Woven Stride](390_woven-stride_shop.png) |
| P3-01 | ผ่าน /help/ และ /help/?src=qa ทั้งสามขนาด ไม่มีคำขอ /api/ ไม่โหลด shop.js หรือ track.js ยังคงโหลด v9-header.js, cart-count.js และ v9-menu.js | [คำขอปกติและติดแท็ก](probes.log) · [สคริปต์](probes.mjs) |

## ผลตรวจเจ็ดข้อจากรอบแรก

1. โลโก้ Help และ Woven Stride บนแถบดำกลับเป็นสีขาว
2. แตะเปิดและปิดเมนูแล้วเลื่อนลง 600px แถบซ่อนได้
3. เลื่อนขึ้นช้า พัก 700ms แล้วเลื่อนขึ้นเร็ว 180px แถบกลับมา
4. Help ใช้ Enter เปิดเมนู Shift+Tab วนในเมนูและ Escape ปิดพร้อม [คืนโฟกัส](390_help_esc.png)
5. ปุ่ม Story ขนาดเท่ากัน [280×48](320_story_pair.png) · [170×48](390_story_pair.png) · [220×48](1280_story_pair.png)
6. ทุกหน้าแถบสูง 80px บนมือถือทั้งสองขนาดและ 96px บนคอม ความสูงคงที่
7. [เอกสารบรรทัด 89 และ 107](../../DESIGN-SYSTEM.md#L89-L107) ตรงกับ [หน้าแรก](390_.json) Local Run Clubs 01, Preorder 02, Field Notes 03

## ขอบเขตและหลักฐาน

- [Node 200/200](unit.log) · [Tap 155/155](tap.log) · [Round 2 54/54](round2.log) · [Runimate 242/242](runimate.log) · axe ไม่พบรายการผิดที่ [320](axe-320.log) [390](axe-390.log) [1280](axe-1280.log) ตรวจ axe เพิ่มในหน้ารายละเอียดนัดวิ่งด้วย ดูช่อง axe ใน JSON

- [สรุปผลรายหน้า](summary.log) ตรวจ 9 หน้า × 3 ขนาด รวมหน้ารายละเอียดนัดวิ่ง ใช้ [สคริปต์เปิดหน้าและกดคีย์บอร์ด](verify.mjs) และ [สคริปต์คำนวณคอนทราสต์](summarise.py) บนมือถือไล่ครบ 18 ตำแหน่ง × 9 หน้า × 2 ขนาด รวม 324 ครั้ง พบกรอบไม่ผ่าน 2 ครั้งที่โลโก้ Story บนคอมตรวจ Tab จากโลโก้ผ่านลิงก์หลักไปถึงตะกร้า
- ทุกหน้าเว้น Help โหลด track.js ครั้งเดียวและมีตัวนับทำงาน รวม 24 จาก 27 กรณี ดู requests และ track ใน JSON แต่ละหน้า ตรวจการโหลดเท่านั้น ไม่ได้ส่งข้อมูลเพื่อตรวจระบบนับปลายทาง
- [ตะกร้าว่าง](empty.log) ซ่อนเลข 0 ทั้ง 27 กรณี [สคริปต์](empty.mjs) บันทึกเลข ความกว้างตัวเลข มีไอคอน สี สถานะตัวนับ และความสูงแถบตามลำดับ ส่วนภาพเต็มหน้าและ JSON ใช้ตะกร้าจำลอง 2 ชิ้น ไอคอนมีชื่อใน accessibility tree และพื้นที่ 44×44px
- ไม่พบหน้าล้นแนวนอน มุมโค้งเกินข้อยกเว้น ลูกศรในข้อความหรือ CSS ที่แสดง หรือคำเดี่ยว “จัด” พบ “จัดส่ง” ในบริบทสินค้า ไม่พบ noindex ใน HTML ที่ทดสอบ
- [เส้นทางที่เปลี่ยนทุก commit นับจาก 5fc2246](paths.txt) ไม่มีไฟล์ต้องห้าม [ผล GET บน Preview](remote.log) ทั้ง 8 หน้าไม่พบ noindex ใน HTML แต่ HTTP ส่ง X-Robots-Tag noindex ตามเดิม ค่าบูลีนแรกคือพบ noindex ในเนื้อหาหรือไม่ ค่าที่สองคือเหมือนต้นฉบับทุกไบต์หรือไม่ ไฟล์ JS และ CSS ที่ตรวจตรงกับ commit หน้าแรกและ Events มีการสร้างเนื้อหาขณะให้บริการ
- รัน local-server แยกพอร์ตเพื่อให้แต่ละชุดใช้ข้อมูลจำลองของตัวเอง 8787 Runimate, 8788 Tap, 8789 Round 2 และ axe, 8790 ตรวจเพิ่ม, 8791 เทียบ Story กับ af2b06f ภาพเต็มหน้าบางรูปอาจรอเลื่อนถึงจึงโหลด ไม่ได้ตรวจ iPhone จริงหรือฟัง VoiceOver

## ภาพและค่าที่วัด

| หน้า | 320 | 390 | 1280 |
|---|---|---|---|
| / | [ภาพ](320_.jpg) [ผล](320_.json) [เมนู](320_shop.png) | [ภาพ](390_.jpg) [ผล](390_.json) [เมนู](390_shop.png) | [ภาพ](1280_.jpg) [ผล](1280_.json) |
| /home-terrain | [ภาพ](320_home-terrain_.jpg) [ผล](320_home-terrain_.json) [เมนู](320_home-terrain_shop.png) | [ภาพ](390_home-terrain_.jpg) [ผล](390_home-terrain_.json) [เมนู](390_home-terrain_shop.png) | [ภาพ](1280_home-terrain_.jpg) [ผล](1280_home-terrain_.json) |
| /woven-stride | [ภาพ](320_woven-stride_.jpg) [ผล](320_woven-stride_.json) [เมนู](320_woven-stride_shop.png) | [ภาพ](390_woven-stride_.jpg) [ผล](390_woven-stride_.json) [เมนู](390_woven-stride_shop.png) | [ภาพ](1280_woven-stride_.jpg) [ผล](1280_woven-stride_.json) |
| /cart | [ภาพ](320_cart_.jpg) [ผล](320_cart_.json) [เมนู](320_cart_shop.png) | [ภาพ](390_cart_.jpg) [ผล](390_cart_.json) [เมนู](390_cart_shop.png) | [ภาพ](1280_cart_.jpg) [ผล](1280_cart_.json) |
| /events | [ภาพ](320_events_.jpg) [ผล](320_events_.json) [เมนู](320_events_shop.png) | [ภาพ](390_events_.jpg) [ผล](390_events_.json) [เมนู](390_events_shop.png) | [ภาพ](1280_events_.jpg) [ผล](1280_events_.json) |
| /events/fx-norx-run | [ภาพ](320_events_fx-norx-run_.jpg) [ผล](320_events_fx-norx-run_.json) [เมนู](320_events_fx-norx-run_shop.png) | [ภาพ](390_events_fx-norx-run_.jpg) [ผล](390_events_fx-norx-run_.json) [เมนู](390_events_fx-norx-run_shop.png) | [ภาพ](1280_events_fx-norx-run_.jpg) [ผล](1280_events_fx-norx-run_.json) |
| /community | [ภาพ](320_community_.jpg) [ผล](320_community_.json) [เมนู](320_community_shop.png) | [ภาพ](390_community_.jpg) [ผล](390_community_.json) [เมนู](390_community_shop.png) | [ภาพ](1280_community_.jpg) [ผล](1280_community_.json) |
| /story | [ภาพ](320_story_.jpg) [ผล](320_story_.json) [เมนู](320_story_shop.png) | [ภาพ](390_story_.jpg) [ผล](390_story_.json) [เมนู](390_story_shop.png) | [ภาพ](1280_story_.jpg) [ผล](1280_story_.json) |
| /help | [ภาพ](320_help_.jpg) [ผล](320_help_.json) [เมนู](320_help_shop.png) | [ภาพ](390_help_.jpg) [ผล](390_help_.json) [เมนู](390_help_shop.png) | [ภาพ](1280_help_.jpg) [ผล](1280_help_.json) |
