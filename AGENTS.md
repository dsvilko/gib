# AGENTS.md — gibanje/gib

Static educational web app (HTML + inline JS) for practicing motion graphs (s/t, v/t, a/t). No build tools, no package manager, no tests.

## Run / Preview
- Open `index.html` directly in browser, or serve locally:
  ```bash
  python3 -m http.server 8000
  # then http://localhost:8000
  ```
- Uses external Chart.js from CDN (cdn.jsdelivr.net)

## Key Files
- `index.html` — main app (all HTML/CSS/JS in one file, ~6000 lines)
- `road5.html` — standalone demo of the animated road scene
- `analyze.py` — script to extract JS functions/variables from index.html
- `tests/` — headless Node harness for the core logic (no dependencies):
  - `tests/core.test.js` — invariant suite, run with `node tests/core.test.js`
  - `tests/debug.js` — deterministic task reproduction CLI
  - `tests/harness.js` — vm-sandbox loader (stubs browser APIs, seeds Math.random)
  - `tests/frequency.test.js` — tip-frequency scan across all gradivo×tezina combos (worker-based, watchdog)
  - `tests/hangdetect.test.js` — simple one-seed-per-worker hang search
  - `tests/hangdetect2.test.js` — harness-reuse hang search with per-seed timeout; also detects "GENERATION FAILED" logs when outer loop exhausts 5 attempts
- `svg/` — SVG assets for UI icons
- `svg/x/` — x-mode twins, maintained separately by hand (may differ from `svg/` beyond the `s`→`x` text swap)
- Global `S` in `index.html` (`'s'`|`'x'`) switches the position label in all UI
  text, chart axes and SVG hints (`svgPath()` resolves `svg/[x/][DM/]<name>.svg`)
- `pozadine/` — background/foreground images for road scenes
- `vozila/` — vehicle PNGs

## Architecture Notes
- Single HTML file with embedded `<style>` and `<script>`
- JS uses global variables and functions (no modules)
- Chart.js used for graph rendering (canvas)
- CSS custom properties for theming (`:root` variables)
- Simulation state managed in global vars (`trenutniZadatak`, `isSimulacijaAktivna`, etc.)

## Difficulty Levels (tezinaSelect)
0. Recognize motion type (vrsta; smjer too, except in s-mode where v>=0 so only vrsta)
1. Direct reading from graph
2. Changes between phases
3. Maximum slope
4. Slope/nagib value
5. Area under curve (displacement)
6. Multiple choice: which graph matches (shows 4 candidates)
7. Draw the missing segment: translate one phase of the shown graph into another graph type by clicking its endpoints on the (partial) target chart

## Motion Types (gradivoSelect)
- `jednoliko` — uniform motion only (a=0)
- `sva` — all types (uniform, accelerated, decelerated)
- `krivo` — curved s/t graphs (generated from v/t with acceleration)

## Common Tasks
- Modify graph generation logic: see `generirajZadatak()`, `generirajSiroveFaze()`, `izracunajKinematikuZaFaze()`
- Modify tezina-7 drawing logic: see `ciljniSegmentZaFazu()`, `moguciCiljniTipoviZaCrtanje()`, `provjeriCrtanjeSegmenta()`, `graniceYCiljnogGrafa()`, `prikaziCiljniGraf()`, `postaviPrikazCiljnogGrafa()`, `tockaCrtanjaIzDogadaja()`, `crtanjePlugin`
- Adjust validation: `provjeriValjanostKinematike()`, `provjeriZanimljivost()`
- Change UI: edit control panel (`.control-panel`), chart containers, or simulation scene (`.gib-scena`)
- Edit SVGs: edit `svg/*.svg` and `svg/x/` twins separately by hand
  (plus `svg/DM/` and `svg/x/DM/` dark variants, also by hand)
- Add backgrounds/vehicles: drop files in `pozadine/<name>/bg.jpg` + `fg.png`, `vozila/<name>.png`

## Testing / Headless Core Logic
Run after ANY change to generator/validation/question logic (`generirajZadatak`,
`generirajSiroveFaze`, `izracunajKinematikuZaFaze`, `provjeriValjanostKinematike`,
`provjeriZanimljivost`, `oblikujPitanjeIZadatak`, candidate signatures, tezina-7
drawing helpers/`ciljniTip` selection):

```bash
node tests/core.test.js                 # invariant suite, all gradivo x tezina combos
N=200 node tests/core.test.js           # more iterations per combo
node tests/debug.js --gradivo krivo --tezina 6 --seed 42 --dump   # reproduce one task
node tests/debug.js --n 1000 --find "z.tocanOdgovor === 0"        # hunt for cases
node tests/frequency.test.js            # tip frequencies per combo (N=200 default)
node tests/hangdetect2.test.js --gradivo jednoliko --tezina 4 --max-seeds 400  # find hangs & GENERATION FAILED
```

- Failures print `combo seed=N` — replay with `tests/debug.js --seed N`.
- Same seed ⇒ identical task (harness replaces Math.random with mulberry32).
- `index.html` is loaded UNCHANGED; `GIB_INDEX=/path/to/other.html` runs the
  suite against a different file (mutation testing).
- Each combo runs in a worker thread with a hang watchdog: if generation wedges,
  it is reported as `HANG` instead of blocking the suite.
- For visual/chart/simulation/UI issues use the browser instead (chrome-devtools
  MCP: serve the folder, then evaluate `generirajZadatak()`, read console, screenshot).

## Gotchas
- All JS is in `index.html` — search there first
- No lint/typecheck commands exist; tests are plain Node (`node tests/core.test.js`)

## More technical details
- see AGENTS2.md

## Notes
- 2026-09: position label switchable via global `S` (`'s'`/`'x'`) in `index.html`; s-mode and x-mode SVGs (`svg/` vs `svg/x/`, plus `DM/` dark variants) are maintained separately by hand.
- 2026-09: `chkXorS` toggle (x-t/s-t, before `chkLakse`) sets `S` + persists `gibanjeXorS`; stars stay shared across modes. S-mode (`S='s'`) constrains generation: `s(0)=0`, `v>=0` everywhere (conditioned `a` sampling in `generirajSiroveFaze`, gate in `provjeriValjanostKinematike`, tezina-6 levels `[1,3,3]`); x-t paths unchanged. `generirajZadatak` keeps the previous task on `GENERATION FAILED` instead of rendering kinematika-less faze. Headless s-mode: `postaviPostavke(g, t, lakse, true)`. Tezina 0 in s-mode asks `vrsta` only (`selectSmjer` hidden, smjer not checked); x-mode still asks vrsta+smjer.
- 2026-12: tezina 7 (`7. Nacrtaj.`) — production counterpart of tezina 6. Source graph shown complete; `#grafPreklop` toggle (visible only for tezina 7) is absolutely positioned inside `#chartContainer`'s top padding strip (Chart.js `layout.padding.top: 40`) — NOT in document flow, so it never shifts the chart/instruction/Provjeri row down (mobile vertical space); its button clicks `stopPropagation` so they don't hit the container draw handler. It switches the main chart to the partial target chart (`ciljniTip`, prefix phases drawn, drawn phase blank). Student click-clicks exactly one segment: phase 3 (`nacrtanaFaza=2`), x forced to the phase boundaries, y snapped to integers (`Math.round(getValueForPixel)`), pointermove preview; the side of the click (left/right half of the phase band by x) selects which endpoint is set/moved, so re-clicking a side moves that endpoint (e.g. click (5,2) then (5,3) moves the start point to y=3); if the FIRST click is on the end side, the start defaults to the previous segment's endpoint (`pocetnaTockaZaCrtanje()`) — but only for continuous targets (v/t, s/t), never for step targets (a/t, v/t-from-s/t) where that point would be wrong — so for most segments one click on the end point completes the drawing. State lives in global `crtanjeState` in data coordinates (survives view switches/resize/dark-mode recreation); rendering is `crtanjePlugin` (phase guides, segment, direktno-style dashed value bubbles), deliberately separate from `vizualnaPomocState`. Allowed matrix (`moguciCiljniTipoviZaCrtanje`): s/t→v/t, v/t-jednoliko→s/t, v/t→a/t, a/t→v/t, s/t-krivo→v/t only (krivo→a/t dropped as too hard — no continuity anchor; its explanation branch in `oblikujPitanjeIZadatak` is retained, just unreachable); curved s/t targets and a/t-from-a=0 excluded; the duplicate-task guard is segment-aware for tezina 7 (same tip + same `tocanOdgovor` segment = duplicate) so the single-tip krivo combo cannot lock into GENERATION FAILED; `provjeriCrtanjeSegmenta` gate requires integer segment endpoints. Target y-bounds are "fuzzy": full target range ± asymmetric random padding (≥2 units/side, cached once per task as `_ciljniYMin/_ciljniYMax` via `graniceYCiljnogGrafa`) so bounds fit the answer but never snugly. Empty/partial drawing submits as a normal wrong answer (no warning), and `provjeriOdgovor` auto-switches to the target view after checking so the correct dashed segment is visible. After checking, switching back to the source chart shows an overlay via `zadatak.pomocData`: `nagib_ili_delta` (chord + Δ arrows, only for sloped source segments; krivo also gets tangent lines at the phase boundaries via the optional `tangente` field in that plugin branch, labelled v₁/v₂) for derivative conversions, and `povrsina` (the existing tezina-5 area overlay — rectangle under the drawn phase = Δs odnosno Δv, nothing drawn for v=0/a=0, `pov` SVG hint) for the integral conversions v/t→s/t and a/t→v/t, whose explanations lead via površina and note the sign; the zero-height special cases (v=0 mirovanje in v/t→s/t, a=0 in a/t→v/t) instead get a short no-area/no-calculation explanation (tijelo nastavlja mirovati odnosno brzina se ne mijenja) and no `pov` SVG hint, while their `povrsina` pomocData still draws nothing — those two also get a red Δy visualisation on the TARGET chart after checking (`crtanjePlugin`: dashed guide at the segment's start level + thick Δ arrow at its right edge labelled Δ<i>s</i>/Δ<i>v</i> = area value with unit, direction = sign; skipped when Δ=0) — `vizualniAsistentPlugin` is gated off while the target view is shown so source coordinates never draw on the target chart. `combo.worker.js` `checkTezina7` asserts the pomocData tip/coordinates, the površina wording for nonzero integral conversions and the short zero-case wording. `crtanjeState` is cleared at the top of `generirajZadatak` (not only in the visibility switch), and the GENERATION FAILED path restores `prethodniZadatak` + the prior source/target view — otherwise stale drawn points/toggles leak into the next task. Headless: `tests/core.test.js` TEZINE includes 7, `combo.worker.js` `checkTezina7` (+ fuzzy-bounds invariants), harness SHIM exposes the drawing helpers. Stars/settings/`sve do` handling are generic (krivo+sve do maps 7→`slucajan([0,7])`).
