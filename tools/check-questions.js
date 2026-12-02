#!/usr/bin/env node
/* Question bank checker. Run from the repository root:  node tools/check-questions.js
   Loads questions/s*.js and flashcards.js the same way the browser does (QB.add / window.FC),
   then checks structure, wiring (index.html + sw.js) and answer-guessing cues.
   Exits with code 1 if any ERROR is found; WARN lines are advisory. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

const root = path.resolve(__dirname, '..');
const qdir = path.join(root, 'questions');
const files = fs.readdirSync(qdir).filter(f => /^s\d\d\.js$/.test(f)).sort();
const isList = o => /^\d(, \d)* and \d$/.test(o);       // must match isList in app.js

let errors = 0, warns = 0;
const err = m => { errors++; console.log('ERROR ' + m); };
const warn = m => { warns++; console.log('WARN  ' + m); };

const QB = {sections: [], add(n, title, refs, items){ this.sections[n - 1] = {n, title, refs, items}; }};
const ctx = vm.createContext({QB, window: {}});
for (const f of files) {
  try { vm.runInContext(fs.readFileSync(path.join(qdir, f), 'utf8'), ctx, {filename: f}); }
  catch (e) { err(`${f}: does not load: ${e.message}`); }
}
vm.runInContext(fs.readFileSync(path.join(qdir, 'flashcards.js'), 'utf8'), ctx, {filename: 'flashcards.js'});
const FC = ctx.window.FC || [];

/* ---- structure ---- */
let total = 0;
const seenQ = new Map();
files.forEach((f, idx) => {
  const n = idx + 1, s = QB.sections[n - 1];
  if (f !== `s${String(n).padStart(2, '0')}.js`) err(`${f}: files must be numbered s01.js, s02.js … with no gaps`);
  if (!s) { err(`${f}: does not call QB.add(${n}, …)`); return; }
  if (!s.title || !s.refs) err(`section ${n}: missing title or syllabus refs`);
  s.items.forEach((it, i) => {
    const id = `s${n}#${i}`;
    total++;
    if (!Array.isArray(it) || it.length !== 5) return err(`${id}: item must be [question, answer, [3 distractors], explanation, source]`);
    const [q, a, d, x, src] = it;
    if (![q, a, x, src].every(v => typeof v === 'string' && v.trim())) err(`${id}: empty question, answer, explanation or source`);
    if (!Array.isArray(d) || d.length !== 3 || !d.every(v => typeof v === 'string' && v.trim())) return err(`${id}: needs exactly 3 non-empty distractors`);
    const opts = [a, ...d];
    if (new Set(opts.map(o => o.trim().toLowerCase())).size !== 4) err(`${id}: duplicate options`);
    const lists = opts.filter(isList).length;
    if (lists && lists !== 4) err(`${id}: mixes numbered-statement options ("1 and 3") with other options`);
    // Same stem with a different answer is allowed (e.g. "Which is a GENERAL management practice?").
    const key = (q + '\u0000' + a).trim().toLowerCase();
    if (seenQ.has(key)) warn(`${id}: same question and answer as ${seenQ.get(key)}`);
    else seenQ.set(key, id);
  });
});

/* ---- wiring: index.html and sw.js must list every section file ---- */
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
files.forEach(f => { if (!html.includes(`src="questions/${f}"`)) err(`index.html has no <script src="questions/${f}">`); });
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const m = sw.match(/length:\s*(\d+)\s*}/);
if (!m || +m[1] !== files.length) err(`sw.js FILES covers ${m ? m[1] : '?'} section files but there are ${files.length}`);

/* ---- guessing cues ---- */
const pairs = {}, triples = {};
let nonList = 0, longest = 0, wayLongest = 0;
QB.sections.forEach(s => s && s.items.forEach(it => {
  if (!Array.isArray(it) || it.length !== 5 || !Array.isArray(it[2])) return;
  const [, a, d] = it;
  if ([a, ...d].every(isList)) {
    const bucket = a.includes(',') ? triples : pairs;
    bucket[a] = (bucket[a] || 0) + 1;
    return;
  }
  nonList++;
  const maxD = Math.max(...d.map(o => o.length));
  if (a.length > maxD) longest++;
  if (a.length > maxD * 1.25) wayLongest++;
}));
const pct = v => (100 * v / (nonList || 1)).toFixed(1) + '%';
const spread = b => Object.entries(b).sort().map(([k, v]) => `${k}: ${v}`).join(', ') || 'none';
console.log(`\n${files.length} sections, ${total} questions, ${FC.length} flashcards`);
console.log(`Statement answers (pairs):   ${spread(pairs)}`);
console.log(`Statement answers (triples): ${spread(triples)}`);
console.log(`Correct answer is the longest option: ${pct(longest)} (chance is 25%)`);
console.log(`Correct answer >25% longer than every distractor: ${pct(wayLongest)}`);

const pv = Object.values(pairs), pSum = pv.reduce((x, y) => x + y, 0);
if (pv.length && Math.max(...pv) > Math.max(3, pSum * 0.3)) warn('one numbered-statement answer is used far more than the others; rebalance');
if (longest / (nonList || 1) > 0.35) warn('the longest option is the answer too often; lengthen distractors (target: under 35%)');

console.log(`\n${errors} error(s), ${warns} warning(s)`);
process.exit(errors ? 1 : 0);
