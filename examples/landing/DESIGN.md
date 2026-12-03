# Truway landing: design direction

## Direction

An audited annual report, not a startup page. The reader is a funder, a foundation, a public
body or an auditor who has to trust a number. The page behaves like a ledger: a strict grid,
1px rules, generous white space, figures in a monospaced face with tabular digits, and colour
only where it carries meaning (the Truway blue for the next action, green for "verified").

Chosen with the `ui-ux-pro-max` brief for fintech / infrastructure / institutional
transparency: high trust, low ornament, data first. `taste-skill` sets the layout rules (one
idea per screen, shared container, no fade-in on every section) and `diagram-design` the SVG
rules (4px grid, orthogonal connectors, one accent, 1px strokes).

## Tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#F7F6F2` | `#0B1220` | Page background |
| `--surface` | `#FFFFFF` | `#111A2C` | Ledger and panels |
| `--ink` | `#0B1220` | `#ECEAE4` | Text |
| `--muted` | `#565C69` | `#A3A9B6` | Secondary text (AA on paper and surface) |
| `--line` | `#D9D6CE` | `#26314A` | 1px rules |
| `--accent` | `#1E42D8` | `#8EA2FF` | The one accent: primary action, live state |
| `--accent-ink` | `#FFFFFF` | `#0B1220` | Text on accent |
| `--ok` | `#15803D` | `#5BBE7F` | Only the "verified" / "approved" state |
| `--bad` | `#B42318` | `#F07F72` | Only "does not match" |

Typography: **Newsreader** 500–600 for headings (sentence case, no decorative italics),
**IBM Plex Sans** 400/500 for text, **IBM Plex Mono** for hashes, amounts, IDs and function
names, always with `font-variant-numeric: tabular-nums`. Scale: 14 / 16 / 18 / 24 / 32 / 48 /
64px; body 17px, line height 1.55; headings `text-wrap: balance`, text `text-wrap: pretty`.

Spacing: 4px base (4, 8, 12, 16, 24, 32, 48, 64, 96, 128). Container 1120px, 12 columns,
24px gutter. Radii by function: buttons 6px, panels 10px, chips 999px. Shadows: none; panels
are separated by 1px rules and space.

## Motion

| Token | Value |
|---|---|
| `--ease` | `cubic-bezier(0.22, 1, 0.36, 1)` (fast start, long settle, no overshoot) |
| `--t-press` | 140ms (hover, press) |
| `--t-state` | 280ms (state changes, section transitions) |

Only six animated entries, each one telling the reader something:

1. **Hero ledger**: rows enter one by one (8px, opacity) and each is sealed with its real
   SHA-256, resolved left to right. Shows that every row is anchored.
2. **Money trail**: a line is drawn with the scroll (`stroke-dashoffset`) through seven
   steps; each step lights up as the line reaches it. Shows order and dependency.
3. **Two signatures**: the record stays pending until the second, distinct signature arrives.
   Shows that one person alone cannot approve.
4. **Verification**: the reader drops a file, the browser hashes it with `crypto.subtle` and
   the result is "Coincide" or "No coincide". Shows what anyone can check.
5. **Figures**: count up once, with tabular digits so nothing jumps.
6. **Architecture**: hovering or focusing a component highlights the flows it takes part in.
   The default frame already carries every fact.

Rules: animate only `transform`, `opacity` and `stroke-dashoffset`; never `transition: all`;
nothing loops unless something changes; press feedback `scale(0.96)`. Under
`prefers-reduced-motion` everything renders in its final state with 150ms fades and no scroll
sequence. Without JavaScript all content is visible.

## Why it fits an institutional audience

Serif headings and mono figures read as a report and a ledger, which is what the product
produces. One accent keeps the eye on the single action that matters ("Verifica un
registro"). Motion explains a mechanism (anchoring, two signatures, hashing) instead of
decorating, and stops once it has said it.
