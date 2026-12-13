'use strict';

// Worker: runs invariant checks for ONE gradivo x tezina combo.
// Posts {type:'heartbeat', i} after each task and {type:'done', result} at end,
// so the main thread can detect hangs (e.g. the unbounded retry loop in
// generirajZadatak) and terminate the worker.

const { parentPort, workerData } = require('node:worker_threads');
const { createHarness } = require('./harness');

const { gradivo, tezina, N, baseSeed } = workerData;
const STRIDE = Number(process.env.STRIDE || 7919);

function approx(a, b, eps = 1e-9) {
    return Math.abs(a - b) <= eps;
}
function finite(...vals) {
    return vals.every(v => Number.isFinite(v));
}

const failures = [];
let ctx = '';
let totalChecks = 0;

function ok(cond, msg) {
    totalChecks++;
    if (!cond) failures.push(`${ctx}: ${msg}`);
}

function checkBasicShape(z, h) {
    ok(z && typeof z === 'object', 'no trenutniZadatak produced');
    if (!z) return false;
    ok(['s/t', 'v/t', 'a/t', 's/t-krivo'].includes(z.vrstaGrafa), `bad vrstaGrafa ${z.vrstaGrafa}`);
    ok(['jednoliko', 'sva', 'krivo'].includes(z.gradivo), `bad gradivo ${z.gradivo}`);
    ok(z.tezina >= 0 && z.tezina <= 7, `bad tezina ${z.tezina}`);
    const tekst = h.getElementById('tekstPitanja').innerHTML;
    ok(typeof tekst === 'string' && tekst.length > 10, 'empty/short question text');

    const faze = z.faze;
    ok(Array.isArray(faze) && faze.length === 3, `expected 3 faze, got ${faze && faze.length}`);
    if (!Array.isArray(faze) || faze.length !== 3) return false;

    ok(faze[0].t0 === 0, `first phase must start at t=0 (got ${faze[0].t0})`);
    for (let i = 0; i < 3; i++) {
        const f = faze[i];
        ok(Number.isFinite(f.t0) && Number.isFinite(f.t1) && f.t1 > f.t0, `phase ${i} bad time span`);
        ok(finite(f.y0, f.y1), `phase ${i} non-finite y values`);
        if (i > 0) ok(f.t0 === faze[i - 1].t1, `phase ${i} not contiguous with previous`);
    }
    return true;
}

function checkKinematika(z) {
    const faze = z.faze;
    for (let i = 0; i < 3; i++) {
        const f = faze[i];
        const k = f.kinematika;
        ok(k && typeof k === 'object', `phase ${i} missing kinematika`);
        if (!k) continue;
        ok(finite(k.s0, k.v0, k.a, k.s1), `phase ${i} non-finite kinematika`);

        const dt = f.t1 - f.t0;
        const expectedS1 = k.s0 + k.v0 * dt + 0.5 * k.a * dt * dt;
        ok(approx(k.s1, expectedS1, 1e-6 * Math.max(1, Math.abs(expectedS1))),
            `phase ${i} s1 violates motion formula (${k.s1} vs ${expectedS1})`);

        if (i > 0) {
            const p = faze[i - 1];
            const pdt = p.t1 - p.t0;
            ok(approx(k.s0, p.kinematika.s1),
                `phase ${i} s0 (${k.s0}) != previous s1 (${p.kinematika.s1})`);
            if (z.vrstaGrafa === 'a/t') {
                const prevV1 = p.kinematika.v0 + p.kinematika.a * pdt;
                ok(approx(k.v0, prevV1),
                    `a/t phase ${i} v0 (${k.v0}) != previous end velocity (${prevV1})`);
            }
        }

        if (z.vrstaGrafa === 'v/t' || z.vrstaGrafa === 's/t-krivo') {
            // displayed y IS velocity; horizontal segments may jump between phases
            ok(approx(k.v0, f.y0), `phase ${i} v0 (${k.v0}) != displayed y0 (${f.y0})`);
            ok(approx(k.a, (f.y1 - f.y0) / dt), `phase ${i} a != segment slope of y`);
            ok(approx(k.v0 + k.a * dt, f.y1), `phase ${i} end velocity != displayed y1`);
        }
        if (z.vrstaGrafa === 's/t') {
            ok(Math.abs(k.a) < 1e-9, `s/t phase ${i} must have a=0 (got ${k.a})`);
            const slope = (f.y1 - f.y0) / dt;
            ok(approx(k.v0, slope), `s/t phase ${i} v0 != segment slope`);
            ok(approx(k.s0, f.y0) && approx(k.s1, f.y1), `s/t phase ${i} s must match displayed y`);
        }
        if (z.vrstaGrafa === 'v/t' && z.gradivo === 'jednoliko') {
            ok(Math.abs(k.a) < 1e-9, `jednoliko v/t phase ${i} must have a=0 (got ${k.a})`);
            ok(approx(f.y0, f.y1), `jednoliko v/t phase ${i} must be horizontal`);
        }
        if (z.vrstaGrafa === 'a/t') {
            ok(approx(k.a, f.y0), `a/t phase ${i} acceleration must equal displayed y0`);
        }
    }
}

function checkSimulacijaScale(z, h) {
    // Scene scale: fixed SIRINA_SCENE_M window, centred; generation gate keeps
    // the real excursion >= MINIMALNI_RASPON_M (20% of the scene width).
    const api = h.gib.api;
    const p = z.simulacijaProps;
    ok(p && typeof p === 'object', 'missing simulacijaProps');
    if (!p) return;
    ok(finite(p.minS, p.maxS, p.prikazMinS, p.prikazMaxS), `simulacijaProps non-finite: ${JSON.stringify(p)}`);
    if (!finite(p.minS, p.maxS, p.prikazMinS, p.prikazMaxS)) return;

    const raspon = api.rasponPolozaja(z.faze);
    ok(approx(raspon.minS, p.minS, 1e-6) && approx(raspon.maxS, p.maxS, 1e-6),
        `simulacijaProps min/max (${p.minS}..${p.maxS}) != rasponPolozaja (${raspon.minS}..${raspon.maxS})`);

    const stvarniRaspon = p.maxS - p.minS;
    ok(stvarniRaspon >= api.MINIMALNI_RASPON_M - 1e-9,
        `excursion ${stvarniRaspon} below minimum ${api.MINIMALNI_RASPON_M}`);

    const ocekivaniPrikaz = Math.max(stvarniRaspon, api.SIRINA_SCENE_M);
    ok(approx(p.prikazMaxS - p.prikazMinS, ocekivaniPrikaz, 1e-6),
        `display window ${p.prikazMaxS - p.prikazMinS} != max(range, scene width) ${ocekivaniPrikaz}`);
    ok(approx((p.prikazMinS + p.prikazMaxS) / 2, (p.minS + p.maxS) / 2, 1e-6),
        'display window must be centred on the motion range');

    // Car position over time stays inside the centred window
    // [50 - range/prikaz*50, 50 + range/prikaz*50].
    const polovica = (stvarniRaspon / ocekivaniPrikaz) * 50;
    const tEnd = z.faze[2].t1;
    for (let k = 0; k <= 20; k++) {
        const st = api.izracunajStanjeGibanja((tEnd * k) / 20);
        ok(finite(st.postotak) && st.postotak >= 50 - polovica - 1e-6 && st.postotak <= 50 + polovica + 1e-6,
            `car postotak ${st.postotak} outside centred window [${50 - polovica}, ${50 + polovica}] at sample ${k}`);
    }
}

function checkAnswerShape(z) {
    const t = z.tezina;
    if (t === 0) {
        const a = z.tocanOdgovor;
        ok(a && typeof a === 'object', `tezina 0 answer must be {vrsta,smjer}, got ${JSON.stringify(a)}`);
        if (a) {
            ok(typeof a.vrsta === 'string' && a.vrsta.length > 0, 'tezina 0 missing vrsta');
            ok(typeof a.smjer === 'string' && a.smjer.length > 0, 'tezina 0 missing smjer');
        }
    } else if (t === 6) {
        ok(Number.isInteger(z.tocanOdgovor) && z.tocanOdgovor >= 1 && z.tocanOdgovor <= 4,
            `tezina 6 answer must be 1..4, got ${z.tocanOdgovor}`);
    } else if (t === 5 && z.odgovorTip === 'visestruki-izbor') {
        ok(Number.isInteger(z.tocanOdgovor) && z.tocanOdgovor >= 0 && z.tocanOdgovor <= 2,
            `tezina 5 multiple-choice answer must be 0..2, got ${z.tocanOdgovor}`);
    } else if (t === 7) {
        const a = z.tocanOdgovor;
        ok(a && typeof a === 'object', `tezina 7 answer must be a segment {t0,y0,t1,y1}, got ${JSON.stringify(a)}`);
        if (a) {
            ok(finite(a.t0, a.y0, a.t1, a.y1), `tezina 7 segment endpoints must be finite, got ${JSON.stringify(a)}`);
            ok(Number.isInteger(a.y0) && Number.isInteger(a.y1),
                `tezina 7 segment y endpoints must be integers, got ${a.y0}/${a.y1}`);
        }
    } else {
        ok(typeof z.tocanOdgovor === 'number' && Number.isFinite(z.tocanOdgovor),
            `tezina ${t} answer must be a finite number, got ${JSON.stringify(z.tocanOdgovor)}`);
    }
}

function checkTezina7(z, h) {
    ok(z.nacrtanaFaza === 2, `tezina 7 MVP draws phase 3, got nacrtanaFaza=${z.nacrtanaFaza}`);
    ok(['s/t', 'v/t', 'a/t'].includes(z.ciljniTip), `tezina 7 bad ciljniTip ${z.ciljniTip}`);
    const kanonskiIzvor = (z.vrstaGrafa === 's/t-krivo') ? 's/t' : z.vrstaGrafa;
    ok(z.ciljniTip !== kanonskiIzvor, `tezina 7 ciljniTip must differ from source (${z.vrstaGrafa} -> ${z.ciljniTip})`);
    ok(typeof z.tip === 'string' && z.tip.includes('->'), `tezina 7 tip must encode source->target, got ${z.tip}`);

    const f = z.faze[z.nacrtanaFaza];
    const k = f.kinematika;
    const dt = f.t1 - f.t0;
    let expY0, expY1;
    if (z.ciljniTip === 's/t') { expY0 = k.s0; expY1 = k.s1; }
    else if (z.ciljniTip === 'v/t') { expY0 = k.v0; expY1 = k.v0 + k.a * dt; }
    else { expY0 = k.a; expY1 = k.a; }

    const a = z.tocanOdgovor || {};
    ok(approx(a.t0, f.t0) && approx(a.t1, f.t1), `tezina 7 segment times must span drawn phase (${a.t0}..${a.t1} vs ${f.t0}..${f.t1})`);
    ok(approx(a.y0, expY0, 1e-6) && approx(a.y1, expY1, 1e-6),
        `tezina 7 segment must match kinematika-derived target (${a.y0},${a.y1} vs ${expY0},${expY1} in ${z.ciljniTip})`);
    if (z.ciljniTip === 's/t') {
        ok(Math.abs(k.a) < 1e-9, 'tezina 7 s/t target only allowed for a=0 (straight) phases');
    }

    // Fuzzy y bounds: integer, contain the segment with >= 2 units to spare,
    // and are strictly wider than the segment itself (no snug-fit hint).
    const granice = h.gib.api.graniceYCiljnogGrafa;
    ok(typeof granice === 'function', 'harness must expose graniceYCiljnogGrafa');
    if (typeof granice === 'function') {
        const [lo, hi] = granice(z.faze, z.ciljniTip);
        ok(Number.isInteger(lo) && Number.isInteger(hi) && hi > lo, `tezina 7 y bounds must be integers hi>lo (${lo}..${hi})`);
        const segLo = Math.min(expY0, expY1), segHi = Math.max(expY0, expY1);
        ok(lo <= segLo - 2 + 1e-9 && hi >= segHi + 2 - 1e-9,
            `tezina 7 y bounds (${lo}..${hi}) must leave >=2 margin around segment (${segLo}..${segHi})`);
        ok(hi - lo > segHi - segLo, 'tezina 7 y bounds must not fit the segment snugly');
    }

    // Source-chart pomoc overlay shown after checking (oblikujPitanjeIZadatak,
    // tezina 7): integral conversions (v/t->s/t, a/t->v/t) get a 'povrsina'
    // overlay over the drawn phase's source segment (area = Δs odnosno Δv);
    // sloped-source conversions get 'nagib_ili_delta'; horizontal
    // non-integral sources (npr. s/t mirovanje) get no overlay.
    const pd = z.pomocData;
    const jeIntegralni = (z.vrstaGrafa === 'v/t' && z.ciljniTip === 's/t')
        || (z.vrstaGrafa === 'a/t' && z.ciljniTip === 'v/t');
    if (jeIntegralni) {
        ok(pd && pd.tip === 'povrsina', `tezina 7 integral conversion (${z.vrstaGrafa}->${z.ciljniTip}) pomocData must be povrsina, got ${JSON.stringify(pd)}`);
        if (pd && pd.tip === 'povrsina') {
            ok(approx(pd.t0, f.t0) && approx(pd.t1, f.t1) && approx(pd.y0, f.y0) && approx(pd.y1, f.y1),
                `tezina 7 povrsina must span drawn phase source segment (${pd.t0},${pd.y0}..${pd.t1},${pd.y1} vs ${f.t0},${f.y0}..${f.t1},${f.y1})`);
        }
        // Nulti slučaj (v=0 mirovanje odnosno a=0): kratko pojašnjenje bez
        // površine i računa - položaj odnosno brzina se ne mijenja.
        const jeNula = Math.abs(f.y0) < 1e-9;
        if (jeNula) {
            ok(typeof z.tekstObjasnjena === 'string' && z.tekstObjasnjena.includes('ne mijenja')
                && !z.tekstObjasnjena.includes('površin'),
                'tezina 7 zero-height integral explanation must be short rest/unchanged wording without površina');
        } else {
            ok(typeof z.tekstObjasnjena === 'string' && z.tekstObjasnjena.includes('površin'),
                'tezina 7 integral-conversion explanation must lead via površina');
        }
    } else {
        const izvorY0 = z.vrstaGrafa === 's/t-krivo' ? k.s0 : f.y0;
        const izvorY1 = z.vrstaGrafa === 's/t-krivo' ? k.s1 : f.y1;
        if (Math.abs(izvorY1 - izvorY0) > 1e-9) {
            ok(pd && pd.tip === 'nagib_ili_delta', `tezina 7 sloped-source pomocData must be nagib_ili_delta, got ${JSON.stringify(pd)}`);
        } else {
            ok(!pd, `tezina 7 horizontal non-integral source must have no pomocData, got ${JSON.stringify(pd)}`);
        }
    }
}

function checkTezina6Candidates(z) {
    const k = z.kandidati;
    ok(Array.isArray(k) && k.length === 4, `tezina 6 needs 4 candidates, got ${k && k.length}`);
    if (!Array.isArray(k) || k.length !== 4) return;
    const correctIdx = k.map((c, i) => (c.ispravan ? i : -1)).filter(i => i >= 0);
    ok(correctIdx.length === 1, `exactly one candidate must be correct, found ${correctIdx.length}`);
    ok(correctIdx[0] === z.tocanOdgovor - 1,
        `tocanOdgovor (${z.tocanOdgovor}) does not point at correct candidate (${correctIdx[0] + 1})`);
    for (let i = 0; i < 4; i++) {
        const cf = k[i].faze;
        ok(Array.isArray(cf) && cf.length === 3, `candidate ${i + 1} malformed faze`);
        ok(cf && cf.every(f => f.kinematika), `candidate ${i + 1} missing kinematika`);
    }
}

try {
    const h = createHarness({ seed: baseSeed });
    h.gib.postaviPostavke(gradivo, tezina, false);

    let nGen = 0;
    let firstHangSeed = null;
    for (let i = 0; i < N; i++) {
        const seed = baseSeed + i * STRIDE;
        h.reseed(seed);
        try {
            h.gib.api.generirajZadatak();
        } catch (err) {
            failures.push(`${gradivo}/t${tezina} seed=${seed}: generirajZadatak threw: ${err.message}`);
            continue;
        }
        nGen++;
        const z = h.gib.zadatak;
        ctx = `${gradivo}/t${tezina} seed=${seed}`;
        if (checkBasicShape(z, h)) {
            checkKinematika(z);
            checkSimulacijaScale(z, h);
            checkAnswerShape(z);
            if (z.tezina === 7) checkTezina7(z, h);
            if (z.kandidati) checkTezina6Candidates(z);
        }
        parentPort.postMessage({ type: 'heartbeat', i });
    }
    parentPort.postMessage({
        type: 'done',
        result: { combo: `${gradivo}/t${tezina}`, nGen, failures: failures.slice(), totalChecks },
    });
} catch (err) {
    parentPort.postMessage({
        type: 'done',
        result: { combo: `${gradivo}/t${tezina}`, nGen: -1, failures: [`${gradivo}/t${tezina}: worker crashed: ${err.message}`], totalChecks },
    });
}
