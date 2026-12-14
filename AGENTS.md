# AGENTS.md — gibanje/gib

Static educational web app (HTML + inline JS) for practicing motion graphs
(s/t, v/t, a/t). No build tools, no package manager; headless Node tests in
`tests/` (no dependencies). Deep code map: `AGENTS2.md`.

## Run / Preview

Open `index.html` directly, or serve locally:

```bash
python3 -m http.server 8000
# then http://localhost:8000
```

> **For agents:** do not start your own HTTP server — the user normally already
> has one running at `http://localhost:8000`; use that. Chrome (via the
> devtools tools) should normally be available for testing — reload
> (`ignoreCache`) to pick up changes instead of launching anything new.

Chart.js is loaded from CDN (cdn.jsdelivr.net).

## Key files

- `index.html` (~6500 lines) — the whole app: HTML/CSS/JS inline, globals only.
- `road5.html` — standalone demo of the animated road scene.
- `analyze.py` — extracts JS function/variable locations from `index.html`
  (use it instead of trusting line numbers in docs).
- `tests/` — headless core-logic harness (see Testing below):
  `core.test.js` invariant suite, `debug.js` one-task reproduction CLI,
  `harness.js` vm-sandbox loader (stubs browser APIs, seeds `Math.random`),
  `frequency.test.js` / `hangdetect*.test.js` scans (worker-based, watchdog).
- `svg/` — UI icon SVGs; `svg/x/` s→x twins, `svg/DM/` + `svg/x/DM/` dark
  variants. All four trees are maintained separately, by hand.
- `pozadine/<ime>/bg.jpg` + `fg.png` — road background/foreground images.
- `vozila/<ime>.png` — vehicle sprites.

## Architecture

- Single HTML file, embedded `<style>`/`<script>`, no modules.
- Chart.js (canvas) renders graphs; theme via CSS custom properties on `:root`.
- State lives in globals: `trenutniZadatak`, `isSimulacijaAktivna`, etc.
  (details in `AGENTS2.md`).

## Concepts

### Gradivo (`gradivoSelect`)

- `jednoliko` — uniform motion only (a=0)
- `sva` — all motion types (uniform, accelerated, decelerated)
- `krivo` — curved s/t graphs generated from v/t with acceleration

### Tezina / difficulty (`tezinaSelect`)

0. Recognize motion type (vrsta; + smjer, except s-mode — see below)
1. Direct reading from graph
2. Changes between phases
3. Maximum slope
4. Slope (nagib) value
5. Area under curve (displacement)
6. Multiple choice: which of 4 candidate graphs matches
7. Draw one phase segment into another graph type by clicking endpoints
   (two variants — see `AGENTS2.md` "Tezina 7")

### Position label: `s` vs `x` (global `S`)

- `S` is `'s'` or `'x'` (default `'x'` internally the graph key stays `s/t`);
  `svgPath()` resolves `svg/[x/][DM/]<name>.svg`. The `chkXorS` toggle
  (before `chkLakse`) sets it and persists `gibanjeXorS`; stars are shared.
- S-mode (`S='s'`) constrains generation: `s(0)=0`, `v>=0` everywhere
  (conditioned `a` sampling in `generirajSiroveFaze`, gate in
  `provjeriValjanostKinematike`, tezina-6 levels `[1,3,3]`).
- Tezina 0 in s-mode asks `vrsta` only (`selectSmjer` hidden, smjer unchecked);
  x-mode asks vrsta+smjer.
- `generirajZadatak` keeps the previous task on `GENERATION FAILED` instead
  of rendering kinematika-less faze.
- Headless s-mode: `postaviPostavke(g, t, lakse, true)` in the harness.
  The core suite runs x-mode only — check s-mode wordings manually.

## Common tasks — where to edit

- Graph generation: `generirajZadatak()`, `generirajSiroveFaze()`,
  `izracunajKinematikuZaFaze()`; validation: `provjeriValjanostKinematike()`,
  `provjeriZanimljivost()`; question/answer: `oblikujPitanjeIZadatak()`,
  `provjeriOdgovor()`.
- Tezina-7 drawing: `ciljniSegmentZaFazu()`, `moguciCiljniTipoviZaCrtanje()`,
  `moguciCiljniTipoviIzRijeci()`, `provjeriCrtanjeSegmenta()`,
  `graniceYCiljnogGrafa()`, `prikaziCiljniGraf()`, `postaviPrikazCiljnogGrafa()`,
  `tockaCrtanjaIzDogadaja()`, `crtanjePlugin`.
- UI/layout: `.control-panel`, chart containers, simulation scene `.gib-scena`.
- SVGs: edit each of `svg/`, `svg/x/`, `svg/DM/`, `svg/x/DM/` by hand.
- New art: drop files into `pozadine/<ime>/` or `vozila/` (see Key files).

Function-level map (which function for which symptom): `AGENTS2.md`.

## Testing / headless core logic

Run after ANY change to generator/validation/question logic
(`generirajZadatak`, `generirajSiroveFaze`, `izracunajKinematikuZaFaze`,
`provjeriValjanostKinematike`, `provjeriZanimljivost`,
`oblikujPitanjeIZadatak`, candidate signatures, tezina-7 helpers/`ciljniTip`):

```bash
node tests/core.test.js                 # invariant suite, all gradivo x tezina
N=200 node tests/core.test.js           # more iterations per combo
node tests/debug.js --gradivo krivo --tezina 6 --seed 42 --dump
node tests/debug.js --n 1000 --find "z.tocanOdgovor === 0"
node tests/frequency.test.js            # tip frequencies (N=200 default)
node tests/hangdetect2.test.js --gradivo jednoliko --tezina 4 --max-seeds 400
```

- Failures print `combo seed=N` — replay with `tests/debug.js --seed N`.
- Same seed ⇒ identical task (harness replaces `Math.random` with mulberry32).
- `index.html` is loaded UNCHANGED; `GIB_INDEX=/path/other.html` runs the
  suite against another file (mutation testing).
- Each combo runs in a worker with a hang watchdog → reported as `HANG`.
- Visual/chart/simulation/UI issues: use the browser (serve the folder,
  evaluate `generirajZadatak()`, read console, screenshot).

## Gotchas

- All JS is in `index.html` — search there first.
- Croatian identifiers are the norm; don't rename them when patching.
- No lint/typecheck; tests are plain Node (`node tests/core.test.js`).
