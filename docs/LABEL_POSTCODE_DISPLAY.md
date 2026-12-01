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
