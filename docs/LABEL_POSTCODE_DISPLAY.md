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


## Production deployment — 2 Dec 2026
Owner explicitly approved this Admin deployment in chat. Source83028d3 uploaded and activated as norx-orders cc97bad0 at100%; bundle matched the prepared SHA-256. Account/source/live-version/bindings were checked before activation and a private read-only D1 safety export was retained. No migrations or customer/order-status/printed-counter writes were made.
Independent GET retest confirmed Admin100%, unchanged Public692f8f0c/storefrontf8fb8eb1, routes and all version bindings. Anonymous Access gates passed8/8. This independent metadata/Access check is separate from the developer's visual review.
Developer opened Overview, Orders, Production, Shipping, Products, Settings and Website, plus legacy Events/Media; loaded operational pages rendered and captured JS error logs were empty. Website management remains disabled per unchanged production configuration. Shipping displayed an upright909×641 preview with purchased packing details, no overflow warning and printing enabled. No actual order was marked printed or shipped. Automated browser download capture was inconclusive; owner subsequently confirmed “ได้แล้ว พิมพ์ได้” (printing works). Exact physical scale was not separately measured.
Rollback: reactivate prior Admin19608c4b at100%, preserving current D1 rather than restoring the safety export. Full version ids and activation/before metadata remain private under .staging/admin-label-deploy-20261202/. No Public/storefront/routes/Access policy/Events/Media changes.
