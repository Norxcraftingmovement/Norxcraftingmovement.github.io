# Label postcode display — development only

Owner requested the recipient postcode once, as the final prominent address line. The sender postcode remains
in the sender address. This change affects rendering only; saved addresses, phone numbers and order data are unchanged.

The renderer removes the last standalone occurrence of the selected recipient postcode from the displayed address
body, including an adjacent Thai postcode label when present, then prints it once immediately below the remaining
address/notes. It preserves other building/phone numbers and delivery instructions. The shared rule covers A5 two-up,
A6 and A4 labels. A5 geometry, official logo and the small lower-right NORX order reference remain unchanged.

Validation (developer-reported, solo self-review): affected label/PDF tests22/22; final full preflight328 tests,
327pass/1existing skip/0fail; sensitive scan0/hygiene pass. Source/generated assets regenerated together.
Actual browser renderer produced a synthetic two-order PDF; exported bytes were parsed and rendered for visual
inspection: one148x210mm A5 page,1748x2480px,300PPI,DeviceGray,~6.9–7mm ink margins,no clipping. No browser errors.
Sample uses fake recipients/sender only. Real paper and courier acceptance are still owner checks.

No Cloudflare/production/V1/data write or deployment. This candidate must be reviewed and separately approved
before any Admin deployment. The synthetic PDF sample is delivered locally outside the repository.


## 2 Dec — portrait packing label on A5 (development only)
Owner chose the original portrait hierarchy: logo, recipient, address/postcode, packing details, sender, small store reference. A5 rotates each whole 105×148 mm label clockwise into two 148×105 mm slots on a 148×210 mm portrait sheet; no scaling. A6/A4 retain the upright portrait layout.
The owner-only label API includes each selected order's purchased product/fit snapshots, sleeve, size and quantity, without current-catalog joins or data writes. Each variant prints separately with its quantity; the total is derived from those lines. Prices are omitted. Packing text shrinks only to 8 pt; overflow warns and blocks export/print rather than silently omitting items. Recipient postcode remains once after the address; sender data stays intact.
Validation: affected layout/API tests plus rotated canvas partial-sheet/page-break coverage; full preflight recorded in PR. Actual browser PDF export inspected: one A5 page, 300 PPI, margins about 7 mm, no clipping, two synthetic orders with distinct variants and quantities. Developer-reported, solo self-review. No deployment or production-data writes. Owner physical print at Actual size 100% remains pending.

A5 on-screen preview rotates the sheet counterclockwise so both labels read upright side by side. Downloaded PNG/PDF and printing retain the original portrait A5 sheet and two rotated labels; preview never mutates export layouts.
