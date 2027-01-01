# NORX Design System V1

[Claude] 26 Dec 2026. แมน approved Mockup V1 (home, product page, empty cart) and the typography sheet on 26 Dec 2026.
Source of truth for the code: `assets/editorial/norx-ds.css`. Tests: `tests/design-system.test.mjs`, `tests/dom/cart-empty.dom.mjs`.

## Feel
Independent running culture, rooted in Chiang Rai. Editorial, raw, outdoor, understated. Real photos of real people and places
carry the page; type makes the order; orange only where someone acts. No gradients for decoration, heavy shadows, cards inside
cards, arrows on buttons, or a commercial sports-shop feel. The glass header stays as it is (one fixed height).

## Where the rules live
- `norx-ds.css` is linked last on every public page (and the run page template in `src/event-page.mjs`), after `v9-buttons.css`.
- Put new rules there, scoped by page: `body[data-ds=product|cart|community|help]`, `.fl` (home), `body.v9-skin` + section ids (Events).
- The older per-page sheets are still there (see "Not done yet"); don't add another inline `<style>`.

## Colour
| Token | Value | Use |
|---|---|---|
| `--ink` | #161512 | text on light, dark grounds, black buttons |
| `--paper` | #EEEAE1 | light ground, text on dark |
| `--stone` | #E3DED3 | picture placeholders, quiet fills |
| `--line` | #C9C3B7 | thin rules (decorative, not for text) |
| `--orange` | #EB7947 | fills only: the main shop button, selection; text on it is `--ink` (6.4:1) |
| `--orange-text` | #A6461F | orange words on Paper (5.0:1), e.g. the time line on a club run |
| `--muted-dark` | #524F49 | secondary text on Paper (6.8:1) |
| `--muted-light` | #D2CEC5 | secondary text on Ink (11.6:1) |
Orange #EB7947 as text on Paper is only 2.4:1: never use it for words there.

## Type
Fonts are the files in `assets/fonts` (no Google Fonts): Arimo 400/700, Noto Sans Thai 400/700, Cousine 700.
`--font-sans: Arimo, "Noto Sans Thai", Arial, sans-serif` · `--font-thai: "Noto Sans Thai", Arimo, …` · `--font-mono: Cousine, "Noto Sans Thai", monospace`

| Role | Class | Font | Size (390px) | Line height | Tracking |
|---|---|---|---|---|---|
| Collection display | `.ds-display` | Arimo 700 | 40–48px | 1.0 | -0.055em |
| English section heading | `.ds-h-en` | Arimo 700 | 30–36px | 1.1 | -0.035em |
| Thai heading | `.ds-h-th` | Noto Sans Thai 700 | 24–28px | 1.35 | normal |
| Event title | `.ds-title-th` | Noto Sans Thai 700 | 20–22px | 1.4 | normal |
| Body | `.ds-body` | sans 400 | 16px | 1.6 | normal |
| Secondary | `.ds-small` | 400 | 14px | 1.55 | normal |
| Price | `.ds-price` | Arimo 700 | 18–20px | 1.4 | tabular numbers |
| Date number | `.ds-date-num` | Arimo 700 | 40px | 1 | -0.045em |
| Label | `.ds-label` | Cousine 700 | 12px | 1.5 | 0.12em, uppercase (English only) |
| Button | `.ds-btn` | Noto Sans Thai 700 | 16px | 1.5 | normal, min height 48px |

Rules: Thai text never gets negative tracking or the label tracking; English heading line heights are not used on Thai
headings; only weights that exist as files (400, 700). A computed-style sweep (every element with Thai text on the 8 public
pages) shows no Thai with tracking below -0.05px or above 0.6px, and every Thai run renders in Noto Sans Thai.
Cousine is a detail: DROP 03, LOCAL RUN CLUBS, PREORDER, YOUR CART. Not for Thai, not for paragraphs.

## Spacing
4 / 8 / 12 / 16 / 20 / 24 / 32 / 48 / 64px (`--s1`…`--s9`). Phone edge 16–20px (`--gutter`). Tap targets 44px (`--tap`),
main buttons 48px (`--btn-h`; the older 52/48/44 roles in `v9-buttons.css` still apply).

## Components
- `.ds-btn` black pill on Paper; `.is-accent` orange with ink text (shop actions); `.is-outline`; `.is-block` full width; `.ds-dark` parent for outline on Ink.
- `.ds-link` underlined text link with a 44px tap area.
- `.ds-n` numbered step in a CSS circle (replaces ① ② ③, which draw as empty boxes with these fonts in Chromium).
- `.ds-date` date block: day name / big number / "ธ.ค. 69" (homepage club cards).
- Club run card (home): `clubCard()` in `events/event-view.mjs` — date block left, thin line, time · distance · area in `--orange-text`, Thai title, club name (never "จัดโดย"), whole card is one link, last line looks like the black button "ดูรายละเอียดนัดนี้".
- Empty state: cart `#cartEmpty` (label, Thai heading, one line, both shirts from the catalog, "ดูเสื้อทุกรุ่น", delivery line).
- Fixed bottom bar: never over an empty cart; on shirt pages it steps aside while the page's own pick button or the order box is on screen.

## States the pages handle (homepage Next Run + Local Run Clubs)
A NORX run on: NORX first, club strip under it. B only club runs: club strip first, NORX line becomes one quiet sentence
(only after a good answer). C nothing on: short message, follow button, send-a-run link. D list unreadable: the unavailable
wording (never "no run"). E/F stale snapshot and recovery: unchanged logic in `events/events-live.mjs` (`data-events`).

## Not done yet (next rounds)
- The older inline sheets (home ~53KB, shirt and cart pages) still carry their own colours (#d77145, #191919…) and `!important`
  rules. V1 overrides them from `norx-ds.css`; a clean-up round should fold them into the tokens and delete the dead rules.
- พ.ศ./ค.ศ.: shop dates use พ.ศ. (2569), run dates use ค.ศ. (2026); the club card date block uses "69" as in the mockup. Needs one decision.

## Round 2 notes (Codex QA, 26 Dec 2026)

- Solid shop buttons turn orange only when they are not `.alt`; outline buttons keep their page's own colours (dark and light shirt themes).
- Grey text on Paper uses Muted Dark `#524F49` (7.0:1). `#7A756B` (3.81:1) is not used for text.
- Years: ค.ศ. everywhere on the public site (แมน, 26 Dec 2026). Club date block shows `ธ.ค. 2026`; shop dates use `th-TH-u-ca-gregory`.
- Shop data that can't be loaded is its own state (`body.shop-down`): no checkout steps or form, a retry and a way back to the shop. It is never shown as "ปิดรับ".
- Homepage: when NORX has no run and club runs are on, the club strip comes first in the HTML itself (SSR `pairOrderHtml`, browser `pairOrder`), so Tab order matches the screen. No positive tabindex.
- Below 260px wide (200% zoom) the header only tightens its side spacing so the cart and menu buttons fit; height and look stay.

## V1.1: C2 + H3 + top bar (26 Dec 2026)

แมน liked C2 ("สวยเลย") and then chose "H3 + แถบดำ" in the canvas "NORX × แนวคิดจาก Runimate". Ideas only were borrowed from
Runimate's share cards; no code, pictures or layouts were copied.

- **Section header line** (`.ds-folio`): `(01)  LOCAL RUN CLUBS ........ NORX · 2026` in Cousine with a 1.5px ink rule. The year
  follows Thailand's calendar. Used on the homepage for Local Run Clubs (01). Since 1 Jan 2027 (homepage flow, แมน "ใช้ทั้งชุด") the preorder steps live on /help/ and Field Notes on /community/, so the homepage has no (02) or (03).
  `.ds-folio.is-dark` is the paper version on a photo.
- **One phrase in orange** (`.ac`): orange-text `#A6461F` on Paper; the bright `#EB7947` only on the dark hero photo.
- **A number always says what it counts.** Club cards show "ระยะ 6 กม." and "เริ่ม 06:30 น."; Field Notes cards show the date
  and the distance (or the climb, or where it was); the Local Run Clubs heading carries the count ("นัดวิ่ง 2 นัดจากคลับในเชียงราย").
  Big numbers use **Anton** (`--font-num`, OFL, `assets/fonts/Anton-latin.woff2`, Latin only); units and labels stay in Noto Sans Thai.
- **Hero H3**: the logo stays in the top bar only. The photo is in colour (same photo look as the rest of the site), with the
  line "Find your pace, find your people." and a Next Run line + button "ดูนัดวิ่ง" taken from what the page shows (NORX's run first,
  then the nearest club run); with no run the line is hidden. Big NORX lettering was removed from the hero.
- **Top bar**: at the top of a page it looks the way that page draws it; it hides while scrolling down and comes back as a
  solid black bar (`#161512`, white logo and links) when scrolling up. It stays while the menu is open or a link in it has keyboard
  focus. Same height everywhere. No glass or blur any more. Reduced motion: no slide.

### V1.1 consistency pass (27 Dec 2026, from แมน's iPhone check)
- A button is always a pill (footer chat link and Woven Stride buttons included). A square frame is only a label: tags, status, countdown cells.
- Buttons that sit together share one width (shirt pages under the photo, end of the story page, community run cards). On phones below 360px wide a pair stacks full width.
- Boxes in one row share one size (Field Notes cards, home countdown cells). The order form and its cart summary on shirt pages and the cart page are left unequal on purpose: the summary follows you down the page.
- Top bar: hides after about 24px of scrolling down. Like Facebook, it comes back only on a quick flick up (faster than about 1.5px per ms, over at least 48px), never on a slow scroll up; at the top of the page it is always there. It comes back already black (no fade over the page) and ignores the bounce at either end of the page on iPhone.
- Home sections are numbered in page order: (01) Local Run Clubs, (02) Preorder, (03) Field Notes.
- Club cards side by side (desktop): their buttons line up at the bottom of the row.

### V1.2 square system + icon top bar (27 Dec 2026, แมน chose "เหลี่ยมดีกว่า" and menu "แบบ C ไอคอนขวา")
- Every corner is square: buttons, cards, photos, panels, fields. Only true circles stay round: social icons, numbered step dots, + and - quantity buttons, radio choices. This replaces the pill rule of V1.1.
- Labels you cannot press (run tags like 17K, "ปิดลงชื่อแล้ว" on Events, home countdown cells) are a flat stone fill with no outline, so they never read as a square button.
- Top bar: logo left; right side is a bag icon with an orange count (shown only when the cart has something) and, on phones, a three-line menu icon. Desktop keeps its text links. The words "ตะกร้า" and "เมนู" stay in the page for screen readers; tap area 44px; bar height unchanged.

### Admin keeps its own look (2 Jan 2027, แมน "ทำตามที่แนะนำ" on Codex audit #15)
- The rules above are for the public site. /admin/ is a work tool only the NORX team sees: it keeps its own theme (Sarabun, cream #F3F0EA, ink #20211F, accent #ED713B, 8px button corners, 16px panels, status colours and print sheets) from `admin-ui/style.css` and `admin-ui/theme.css` on deploy/orders-admin.
- Admin still follows the shared basics: 44px tap targets, visible focus, no arrow icons in buttons or links, plain Thai labels.
- Bringing Admin onto V1.2 (square corners, #EB7947) is a separate UI round that starts from a mockup.
