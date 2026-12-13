# AGENTS2.md — gibanje/gib (deep map for local agents)

Companion to `AGENTS.md`. That file covers what the project is and how to
run/test it; this one covers where to look inside `index.html`. Functions are
named, not line-numbered (they drift — grep for the name, or run `analyze.py`).

## Mental model

A "zadatak" (task) is 3 consecutive motion phases (`faze`), each a straight
segment on the chosen graph type (s/t, v/t, a/t, or curved "s/t-krivo"). The
generator picks raw phase endpoints, derives full kinematics per phase,
validates the result isn't degenerate/boring, turns it into question text +
correct answer, and drives three renderers off the same `trenutniZadatak`
object: the Chart.js graph, a road/car simulation scene, and (tezina 6) four
candidate mini-graphs.

## Core data structures

### `trenutniZadatak` (global, built in `generirajZadatak()`)

The single source of truth for the current question. Key fields:

- `vrstaGrafa` — `'s/t' | 'v/t' | 'a/t' | 's/t-krivo'`
- `faze` — the 3 phase objects (graph data, see `Faza` below)
- `gradivo`, `tezina` — selected material/difficulty
- `tocanOdgovor` — correct answer; shape depends on tezina (see table below)
- `interakcija` — main-chart click behavior: `'faza' | 'direktno' | 'crtanje' | ''`
- `simulacijaProps`, `papirTrakaConfig` — scene/paper-tape scaling, set after
  the graph is built
- Tezina 6 only: `pitaniTip`, `kandidati` (4 × `{faze, ispravan, razinaOdbacivanja}`)
- Tezina 7 only: `ciljniTip` (target graph type), `nacrtanaFaza` (drawn phase
  index), `_ciljniYMin/_ciljniYMax` (cached fuzzy target y-bounds),
  `nacinZadatka7` (`'prijevod' | 'rijec'`), `opis` (rijec variant text)

Inspect/mutate this object first when debugging "wrong answer accepted",
"graph looks off", or "simulation scale wrong".

### `Faza` (element of `faze[]`)

```js
{
  t0, t1,            // phase start/end time (s)
  y0, y1,            // start/end value AS PLOTTED for vrstaGrafa:
                     //   s/t -> position; v/t, s/t-krivo -> velocity;
                     //   a/t -> acceleration (constant per phase)
  kinematika: { s0, v0, a, s1 }  // physics ground truth, filled in by
                     // izracunajKinematikuZaFaze():
                     // s1 = s0 + v0*t + 0.5*a*t^2
}
```

`y0/y1` are the display numbers; `kinematika` is derived afterward and drives
all physics-correct answers, the simulation, and validity checks. For
`s/t`, `kinematika.a` is always 0 and `v0` is the slope. For `v/t` /
`s/t-krivo`, position is reconstructed by integrating velocity; for `a/t`,
velocity by integrating acceleration (carried over between phases).

**"Numbers on the graph / displacement answer wrong" → look at `kinematika`,
not `y0/y1`.**

### Difficulty (`tezina`) → answer shape

| tezina | meaning | `tocanOdgovor` shape |
|---|---|---|
| 0 | recognize vrsta (+smjer; vrsta only in s-mode) | `{vrsta, smjer}` strings |
| 1 | direct graph reading | number |
| 2 | change between phases | number |
| 3 | max slope (gradivo `krivo`: when did the body stop / speed peak — numeric seconds, `interakcija='direktno'`) | number |
| 4 | slope (nagib) value | number |
| 5 | area under curve (displacement) | number |
| 6 | pick the matching graph of 4 candidates | number 1-4 (index into `kandidati`) |
| 7 | draw one phase segment into another graph type (see "Tezina 7" below) | `{t0, y0, t1, y1}` segment (= `tocanSegment`) |

### Chart click interactions (`zadatak.interakcija`)

Set in `oblikujPitanjeIZadatak()`, consumed by `procesirajKlikNaGrafove()`
(the `#chartContainer` click handler) and `provjeriOdgovor()`:

- `'faza'` — clicking the graph picks the phase under the cursor and
  **auto-submits** it (tezina 3, one tezina-5 variant).
- `'direktno'` — axis-reading aid: clicks near an axis place dashed value
  markers (state in global `vizualnaPomocState`); up to two per axis, second
  minus first gives a delta. No auto-submit. The band branch runs before
  `'faza'`, so markers work even on faza tasks.
- `'crtanje'` — tezina 7 only, on the target chart (see below). State in
  global `crtanjeState` (data coordinates, separate from `vizualnaPomocState`).
- `''` / undefined — clicks only toggle the "other graphs" reveal.

### Tezina 7 (draw the segment)

Two variants, picked in `generirajZadatak()` and stored as
`zadatak.nacinZadatka7`:

- **`prijevod`** — source graph shown complete; student switches to the
  partial target chart (`ciljniTip`, `#grafPreklop` toggle) and draws phase 3
  (`nacrtanaFaza=2`). Endpoints' x are forced to the phase boundaries, y
  snapped to integers; which endpoint a click sets depends on which side of
  the phase band was clicked.
- **`rijec`** — only phase 1 (`nacrtanaFaza=0`) is described in words
  (`opisPrveFazeRijecima()` templates; stored on `zadatak.opis`); student
  draws it into an empty prepared target chart, free-ended (end time must be
  derived).

Shared mechanics:

- Target y-bounds are deliberately fuzzy (`graniceYCiljnogGrafa()`), cached
  once per task — set explicit chart `min`/`max`, never auto-scale (that
  would clip the endpoint to be drawn), and pass `plugins.skolskaOs.simbol/
  jedinica` explicitly for the target type.
- Allowed source→target conversions live in `moguciCiljniTipoviZaCrtanje()`
  (prijevod) and `moguciCiljniTipoviIzRijeci()` (rijec, identity allowed);
  `provjeriCrtanjeSegmenta()` is the validity gate (integer endpoints,
  straight-line target).
- Rendering is `crtanjePlugin` (guides, segment, value bubbles), gated on
  the target view being shown. After checking, `provjeriOdgovor()` switches
  to the target view so the correct segment is visible, and the source chart
  gets a `zadatak.pomocData` explanation overlay (`nagib_ili_delta` for
  derivative conversions, `povrsina` for integral ones) — `pomocData` is
  `null` for the rijec variant (no source chart).
- The duplicate-task guard in `generirajZadatak()` is segment-aware for
  tezina 7 (same `tocanOdgovor` segment = duplicate), otherwise the
  single-target krivo combo would lock into `GENERATION FAILED`.

### Level/progress state

```js
levelStars    // {"<gradivo>-<tezina>-<lakse>": 0-5}
levelMastered // {"<gradivo>-<tezina>-<lakse>": bool}
currentLevelKey
```

Settings persist via `spremiPostavke()`/`ucitajPostavke()` to `localStorage`
(`gibanjeGradivo`, `gibanjeTezina`, `gibanjeLakse`, `gibanjeXorS`); dark mode
is a separate `localStorage['darkMode']` flag (global `DM`).

### Simulation-scene state

Globals `isSimulacijaAktivna`, `isSimulacijaPauzirana`,
`trenutnoVrijemeSimulacije`, `animacijaFrameId`, pause-timing vars — drive the
requestAnimationFrame loop in `pokreniAnimaciju()`.

## Function map (by pipeline stage)

### 1. Task generation ("wrong numbers", "impossible graph", "always same answer")

- `generirajZadatak()` — orchestrator; retry loop (5 outer attempts) until a
  valid+interesting task exists, builds `trenutniZadatak`. On failure keeps
  the previous task (`GENERATION FAILED`) instead of rendering broken faze.
- `generirajSiroveFaze(trajanja, vrstaGrafa, gradivo, tezina)` — random raw
  `y0/y1` per phase per graph-type/gradivo rules; returns `{faze, isDobar}`.
- `izracunajKinematikuZaFaze(faze, vrstaGrafa)` — fills `faze[i].kinematika`
  in place. **The physics engine.**
- `provjeriValjanostKinematike(...)` — rejects degenerate tasks (e.g. >1
  resting phase, velocity zero-crossing mid-phase where that breaks tezina
  0/5, s/t-krivo segments too short to visibly curve).
- `provjeriZanimljivost(...)` — rejects "boring" tasks (nothing to compare).
- Tezina-6 candidates: `odaberiCiljaneRazine()` + `OBRASCI_TEZINE_KANDIDATA`
  (how close distractors should be), `izracunajPotpiseZaGraf()` /
  `usporediPotpise()` (phase-sequence signatures used to rank candidates).
- Tezina-7 helpers (see "Tezina 7" above): `ciljniSegmentZaFazu()`,
  `moguciCiljniTipoviZaCrtanje()`, `moguciCiljniTipoviIzRijeci()`,
  `opisPrveFazeRijecima()`, `provjeriCrtanjeSegmenta()`, `graniceYCiljnogGrafa()`.
- `getYAtT(faze, t)` — linear interpolation by display y (early bounds only,
  not simulation).

### 2. Question text + answer ("wrong wording", "typo", "wrong unit")

- `oblikujPitanjeIZadatak(zadatak)` — **huge**, one big if/else by `tezina`:
  builds question HTML, sets `tocanOdgovor`, picks explanation/hint. Jump
  straight to the `tezina === N` branch for wording/answer changes. Question
  text goes straight to the DOM (`tekstPitanja.innerHTML`) — it is **not**
  stored on `trenutniZadatak`.
- `formatirajVrstuGrafa(vrsta)` — italicizes "s/t"-style labels for HTML.
- `provjeriOdgovor()` — reads user input, compares to `tocanOdgovor`, shows
  feedback/explanation, reveals other graphs, starts the simulation.
- `odbaceni(broj)` — formats a rejected/incorrect option.

### 3. Chart.js rendering ("graph/axis/colors look wrong")

- `izracunajTockeZaGraf(faze, vrsta, brojTocaka)` — samples phases into
  `{x,y}` points (handles the s/t-krivo curve via `kinematika`).
- `prikaziGraf(zadatak)` — builds/updates the main chart; `prikaziCiljniGraf(zadatak)`
  / `postaviPrikazCiljnogGrafa(bool)` — tezina-7 target chart (prefix phases
  only; also what `#grafPreklop` and post-check auto-switch call).
- `nacrtajMiniGraf()` / `nacrtajPitanjeGraf()` — mini graphs and tezina-6
  candidates; `prikaziOstaleGrafove()` / `sakrijOstaleGrafove()` — the
  "other two graph types" reveal.
- `nacrtajOznakeFaza(chart)`, `nacrtajDijeloveTeksta(...)` — canvas phase
  labels / mixed italic-symbol+unit text helpers for the plugins.
- Registered plugins — search the literal comments `CHART.JS PLUGIN`
  (school axes, minimal axes, visual-help overlays), plus
  `vizualniAsistentPlugin` (help overlays; early-returns while the tezina-7
  target view is shown, since its coordinates are source-typed),
  `crtanjePlugin` (tezina-7 drawing), and the red simulation-progress line.
- `skalirajSveGrafove()` — responsive resize pass; `klikMiniGraf(broj)` /
  `procesirajKlikNaGrafove()` — click handling.

### 4. Road/car simulation scene ("car/speedometer/arrow doesn't match the graph")

- `izracunajStanjeGibanja(t)` — evaluates `faze[*].kinematika` at time `t`.
  **The single function to check if the car's motion doesn't match.**
- `azurirajAuto(t)` (incl. acceleration arrow), `azurirajBrzinomjer(...)` —
  move the car sprite / rotate the speedometer needle.
- `pokreniAnimaciju()` / `zaustaviSimulaciju()` / `toggleSimulacijaPauza()` —
  rAF loop and pause/resume/stop.
- Dots/paper-tape trail: `dodajTockicu()`, `ocistiTockice()`,
  `azurirajTockice(t)`, `dodajFazneLinije()`, `izracunajPapirTrakaConfig()`.
- `generirajNoviKrajolik()` (+ `mulberry32`, `shuffle`, small random helpers)
  — picks/randomizes background, foreground, vehicle from `pozadine/` and
  `vozila/`. A legacy "STARI KRAJOLIK" block is kept for reference — grep
  `gibPozadina`/`gibPrednji` to see which path is actually live before
  assuming.

### 5. UI chrome / misc

- Dark mode/theme: `toggleDarkMode()`, `updateSimulationColors()`,
  `cssVar(name)`, `svgPath(name)` (resolves `svg/[x/][DM/]<name>.svg`).
  Theme colors are CSS custom properties on `:root` — edit those, don't
  hardcode colors.
- Help modal: `openHelpOverlay()`/`closeHelpOverlay()`,
  `updateHelpOverlayImages()`, `updateExplanationBoxImages()`.
- Stars/level select: `updateStarDisplay()`, `triggerLevelUpConfetti()`;
  cheat sheet: `updateShalabahterImage()`.
- Persistence: `spremiPostavke()` / `ucitajPostavke()`.

## Notes for agents

- Croatian variable/function names are the norm; don't rename them when
  patching — mixed-language diffs make future greps harder.
- Run `node tests/core.test.js` after any generator/validation/question
  change (see `AGENTS.md` "Testing"). The retry loop can silently mask a
  broken constraint by picking a different random task — the suite checks
  invariants, not intent, so review `oblikujPitanjeIZadatak()` wording diffs
  carefully.
- For tezina 6, `zadatak.tip` is never assigned (stays undefined) — relevant
  to the duplicate-task check in `generirajZadatak()`.
