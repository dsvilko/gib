'use strict';

// Unit tests for the numeric-answer parser (parsirajBroj) and the
// stepper arithmetic (novaVrijednostKoraka) in index.html.
// Run:  node tests/parser.test.js

const assert = require('node:assert/strict');
const { createHarness } = require('./harness');

const h = createHarness({ seed: 1 });
const { parsirajBroj, novaVrijednostKoraka } = h.gib.api;

let n = 0;
function eq(actual, expected, label) {
    n++;
    assert.strictEqual(actual, expected, `${label}: expected ${expected}, got ${actual}`);
}
function nan(actual, label) {
    n++;
    assert.ok(Number.isNaN(actual), `${label}: expected NaN, got ${actual}`);
}

// --- parsirajBroj: separators, signs, whitespace ---
eq(parsirajBroj('-3.8'), -3.8, 'dot separator');
eq(parsirajBroj('-3,8'), -3.8, 'comma separator (hr)');
eq(parsirajBroj('−3.8'), -3.8, 'Unicode minus U+2212');
eq(parsirajBroj('–3,8'), -3.8, 'en-dash minus');
eq(parsirajBroj('  -3,80 '), -3.8, 'surrounding spaces');
eq(parsirajBroj('\u00A0-3.8\u00A0'), -3.8, 'non-breaking spaces');
eq(parsirajBroj('+4'), 4, 'leading plus');
eq(parsirajBroj('3.'), 3, 'trailing dot');
eq(parsirajBroj('.5'), 0.5, 'leading dot');
eq(parsirajBroj(',5'), 0.5, 'leading comma');
eq(parsirajBroj('0'), 0, 'zero');
eq(parsirajBroj('-0'), -0, 'negative zero');
eq(parsirajBroj('1 234,5'), 1234.5, 'internal space as thousands separator');

// --- parsirajBroj: invalid input ---
nan(parsirajBroj(''), 'empty');
nan(parsirajBroj('   '), 'spaces only');
nan(parsirajBroj('-'), 'lone minus');
nan(parsirajBroj('+'), 'lone plus');
nan(parsirajBroj('abc'), 'letters');
nan(parsirajBroj('-3.8abc'), 'trailing letters');
nan(parsirajBroj('3.8.1'), 'two dots');
nan(parsirajBroj('3,8,1'), 'two commas');
nan(parsirajBroj('--3'), 'double minus');
nan(parsirajBroj('1e2'), 'exponent notation rejected');
nan(parsirajBroj(null), 'null');
nan(parsirajBroj(undefined), 'undefined');

// The reported bug: comma decimal must now match the -3.8 correct answer.
n++;
assert.ok(Math.abs(parsirajBroj('-3,8') - (-3.8)) < 0.01, 'comma input matches -3.8 within tolerance');

// --- novaVrijednostKoraka (±1 stepper) ---
eq(novaVrijednostKoraka('', 1), '1', 'empty + up');
eq(novaVrijednostKoraka('', -1), '-1', 'empty + down');
eq(novaVrijednostKoraka('  ', 1), '1', 'blank + up');
eq(novaVrijednostKoraka('3,8', 1), '4.8', 'comma value steps up');
eq(novaVrijednostKoraka('-3,8', 1), '-2.8', 'negative comma value steps up');
eq(novaVrijednostKoraka('-3.8', -1), '-4.8', 'negative value steps down');
eq(novaVrijednostKoraka('0', -1), '-1', 'zero steps down');
eq(novaVrijednostKoraka('2.6', 1), '3.6', 'no float artifacts (up)');
eq(novaVrijednostKoraka('0.1', 1), '1.1', 'no float artifacts (0.1)');
eq(novaVrijednostKoraka('abc', 1), null, 'invalid text up');
eq(novaVrijednostKoraka('abc', -1), null, 'invalid text down');
eq(novaVrijednostKoraka('-', 1), null, 'lone minus is invalid, not empty');

// Stepping must round-trip through the parser.
for (const start of ['-3,8', '0', '7.5', '42']) {
    n++;
    const stepped = novaVrijednostKoraka(start, 1);
    assert.strictEqual(parsirajBroj(stepped), parsirajBroj(start) + 1, `round-trip ${start} -> ${stepped}`);
}

console.log(`parser.test.js: all ${n} checks passed`);
