# AGENTS.md — guide for coding agents

Read this before changing anything in this repository. [README.md](README.md) is the user-facing description (features, sections table, install steps); this file is about **how the code works and how to change it safely**.

## What this project is

A free, static, browser-based mock exam for **ITIL® Foundation (Version 5)**:

- **Size:** 23 timed sections and 846 original multiple-choice questions.
- **Study tools:** flashcards, a weak-topic tracker, a review queue, score history and search.
- **Platform:** an installable, offline-capable PWA.
- **Hosting:** none of its own. There is no backend, no accounts and no build step. All user data lives in the browser's `localStorage`.

**Audience:** people revising for the ITIL v5 Foundation exam. Question quality matters as much as the code:

- every answer must be correct according to the ITIL (Version 5) Official Book and syllabus;
- the questions must not be guessable from cues such as option length or a favourite answer pattern.

## Hard constraints

1. **No build step, no dependencies, no frameworks.**
   - Plain HTML, CSS and ES2017+ JavaScript that runs straight from the files.
   - Do not add npm packages, bundlers, TypeScript or a `package.json` for the app itself.
   - Node is used only for the optional checker in `tools/`.
2. **It must work from `file://`.** Opening `index.html` from disk must work for everything except install and offline mode. So there are no ES modules, no `fetch()` of local JSON, and no absolute paths for app files.
3. **Original content only.**
   - Never copy live exam questions or reproduce long passages from the Official Book.
   - Never present the app as an official PeopleCert/AXELOS product, and never use their logos.
   - Keep the "practice only" and trademark disclaimers in the README.
4. **Privacy.**
   - No tracking beyond the existing Vercel Web Analytics snippet in `index.html`.
   - Do not send user progress anywhere.
   - Do not add third-party scripts. The only external resource is Google Fonts, which is optional.
5. **Accessibility and themes.**
   - Every UI change must work in light and dark themes (`:root` and `:root[data-theme="dark"]` CSS variables).
   - It must work at phone width (there is a `@media` block for small screens) and with keyboard only.
   - Animation must respect `prefers-reduced-motion`.

## File map

| File | What it is |
|---|---|
| `index.html` | All markup and **all CSS** (one `<style>` block, with theme tokens on `:root`). It also contains the small inline scripts listed below, then loads `questions/s01.js` … `s23.js`, `questions/flashcards.js` and `app.js`, in that order. |
| `app.js` | The whole app in one IIFE (`'use strict'`), so its functions are **not global**: exam engine, timer, review screen, resume, results and confetti, tracker, review queue, history chart, study, search and flashcards. It renders into `#app` with template strings. |
| `questions/sNN.js` | One question bank per section; each file calls `QB.add(...)` once. |
| `questions/flashcards.js` | `window.FC = [[term, definition, category 1–7], …]` |
| `sw.js` | Service worker: pre-caches every file, network-first for app files, cache-first for Google Fonts. **`VERSION` must be bumped on every release.** |
| `manifest.webmanifest`, `icons/`, `favicon.ico` | PWA metadata and icons. |
| `tools/check-questions.js` | Validator for the question bank and its wiring. Run it after any content change. |

The inline scripts in `index.html` are:

- the Vercel analytics snippet;
- an early theme apply, which reads `itil5quiz.theme` before the page draws to avoid a flash;
- the theme toggle;
- the `window.QB` registry.

## How `app.js` is organised

The sections below follow the file from top to bottom.

- **Constants:**
  - `PASS = 0.65`;
  - storage keys `KEY = 'itil5quiz.v1'` and `PROGRESS_KEY = 'itil5quiz.progress'`;
  - `EXAM_SECS_PER_Q = 90`;
  - helpers `esc` (HTML-escape; **always use it for any content placed in HTML**), `shuffle`, `isList` and `fmt`.
- **Syllabus topics:**
  - `CATS`: 7 categories.
  - `TOPICS`: 21 topics, `1.1` to `7.2`.
  - `SP`: maps sample-paper question numbers to topics.
  - `SEC_TOPIC`: the fallback topic for each section.
  - `topicOf(source, section)`: derives a question's topic from its `source` string, for example `"Syllabus 4.2.3"` gives `4.2`.
- **`ALL` / `BY_ID`:** a flat index of every question, `{id: "<section>-<index>", sec, i, it, topic}`.
- **Tracking:**
  - `recordAttempt()` updates `store.q[id] = {n, c, s, r}`: attempts, correct, current correct streak, and an in-review-queue flag.
  - It also updates `store.sec` (best and last scores) and `store.hist` (the most recent 300 attempts).
- **Building exams:**
  - `build(entries)` turns stored items into runtime questions.
  - It shuffles the options, or **sorts them when all four are numbered-statement options** (`isList`, for example `"1 and 3"`, `"1, 2 and 4"`), and records `ans` as the index of the correct option.
  - `launch()`, `startExam(n)`, `startMock()`, `startReview()`, `startTopic(t)` and `retake()` create exams.
- **Views:** `home()`, `topicsView()`, `historyView()`, `study(n)`, `search(term)` and `flashcards(cat)`.
- **Exam flow:**
  - `examIntro` → `examBegin` → `enterExam` (starts the 1 s `examTick`) → `examRender`.
  - Answering and moving: `examPick`, `toggleFlag`, `examGo`.
  - Ending: `openReview`/`reviewPanel` → `examEndAsk` → `examSubmit` → `results()`.
- **Resume:** `saveProgress()` writes the in-flight exam to `PROGRESS_KEY` every 5 s, and on `beforeunload` and hide. `resumeExam()` restores it.
- **Results:** `results()` renders the result sheet and review. On a pass it shows a `.congrats` banner and calls `celebrate(pct)` for the canvas confetti, which is skipped under reduced motion.
- **Other:** `modal()`, keyboard shortcuts (one `keydown` handler), and service worker registration (http(s) only).

The app is state-driven: a module-level `state` object describes the current exam, and each view function rebuilds `app.innerHTML`, then wires up handlers with `on(id, fn)`.

## Question format and content rules

Each section file looks like this:

```js
QB.add(7, "Section title", "Syllabus refs shown on the card", [
["Question text",
 "Correct answer",                       // ALWAYS the 2nd field; the app shuffles at runtime
 ["Distractor 1", "Distractor 2", "Distractor 3"],
 "Explanation: why the answer is right AND why the distractors are wrong",
 "Source, e.g. Syllabus 4.2.3 / Official Book 4.2 / Sample Paper 1, Q12"],
...
]);
```

Rules for writing or editing questions:

- **Exactly three distractors**, all different from each other and from the answer.
- **Correct per the Official Book / syllabus (v5.1).** If you are unsure, do not invent; flag the question to the user.
- **The `source` string drives topic tracking.**
  - Include a `Syllabus X.Y.Z` reference where possible; otherwise the section's fallback topic in `SEC_TOPIC` is used.
  - The `Sample Paper N, QM` format maps through `SP`.
- **Explanations must match the options.** If you reword or replace a distractor that the explanation names or quotes, update the explanation too.
- **No length cue.** The correct answer must not stand out as the longest or most detailed option.
  - Write distractors that are plausible, specific and of similar length.
  - Make one of them longer than the answer when the answer is long.
  - Target: the answer is the longest option in under 35% of questions (chance is 25%). Currently it is about 23%.
- **No pattern cue in numbered-statement questions** (for example "Which TWO statements are correct? 1. … 2. … 3. … 4. …"):
  - All four options must use the exact format `"1 and 3"` or `"1, 2 and 4"`, so the app sorts them into a stable order.
  - Spread the correct combination across all pairs. Don't default to "1 and 2". When you change which statements are true, renumber them in the question **and** update the explanation's statement numbers.
- **Typography:** use curly apostrophes and quotes (`’`, `‘ ’`). Strings are JS string literals, so escape `"` inside them as `\"`.
- Avoid "all of the above", "none of the above" and absolutes that give the answer away ("always" and "never" only on wrong options).

### ⚠️ Question IDs are positional

A question's id is `"<section>-<index in file>"`. Users' saved statistics, review queue and in-progress exams are keyed by it.

- Adding, removing or reordering items in the **middle** of a file silently attaches users' history to the wrong questions.
- **Append new questions to the end of a file.** Edit existing ones in place.
- If you must delete a question, prefer replacing it in place with a new one.
- Never renumber sections.

## Recipes

### Add or edit questions in an existing section

1. Edit `questions/sNN.js`, appending new items at the end.
2. Run `node tools/check-questions.js` and fix every ERROR. WARN lines point to likely cues or duplicates.
3. Bump `VERSION` in `sw.js`.
4. Update counts in `README.md` if they changed: totals of 846 questions and 23 sections appear in several places.

### Add a new section

1. Create `questions/s24.js` with `QB.add(24, …)`. Files must be numbered with no gaps.
2. Add `<script src="questions/s24.js"></script>` in `index.html` after the last section script and before `flashcards.js`.
3. In `sw.js`, change `Array.from({length: 23}, …)` to `24` and bump `VERSION`.
4. Add `24: '<topic>'` to `SEC_TOPIC` in `app.js`.
5. Add a row to the Sections table in `README.md` and update the counts.
6. Run the checker; it verifies steps 2–3.

### Add flashcards

Append `[term, definition, category]` to `questions/flashcards.js` (categories are the keys of `CATS`). Progress is keyed by the term text, so renaming a term resets its progress.

### Change UI or behaviour

- **Styles:** put them in `index.html`'s `<style>`.
  - Use existing tokens such as `--ink`, `--paper`, `--good`, `--bad` and `--navy`, never raw colours. Add any new token to **both** the light `:root` and `:root[data-theme="dark"]`.
  - Check the small-screen `@media` block.
- **Markup:** build it in the relevant view function in `app.js`. Escape all data with `esc()`, and wire up handlers after rendering with `on(id, fn)`.
- **Pass mark:**
  - It is `PASS` in `app.js`.
  - The text "65%" is also hard-coded in several places: the home page copy, the chart's pass line (`y(65)`), the topics page, the `.congrats` margin (`pct - 65`) and the README. Grep for `65` and update them together.
- **Timing:** it is `EXAM_SECS_PER_Q`. The README and the exam intro describe "60 minutes for 40 questions".
- **localStorage shape:** changes to `store` must stay backward-compatible with data already saved under `itil5quiz.v1`. Default missing fields the way the existing code does (`store.x = store.x || …`); do not rename keys.

### Release checklist (any change)

- [ ] `node tools/check-questions.js` passes (0 errors).
- [ ] `VERSION` in `sw.js` is bumped (for example `itil5-v9` → `itil5-v10`). Otherwise installed copies keep serving the old cached files when offline.
- [ ] The change is tested in a browser over http, in both themes and at phone width (see below).
- [ ] The README is updated if features, counts or instructions changed.

## Running and testing locally

There is no test suite beyond the checker. Verify in a real browser:

```powershell
python -m http.server 8000
```

Open http://localhost:8000.

- **Stale cache:** the service worker caches aggressively. When testing changes, use DevTools → Application → *Unregister* the service worker and *Clear site data*, or test in a private window.
- **Reaching internals:** because `app.js` is an IIFE, functions such as `startExam` and `results` are not on `window`. To simulate an exam quickly from the console, serve a temporary copy of `app.js` that sets `window.__t = {startExam, results, st: () => state}` just before the final `home();`. Do not commit that change.
- **Things to click through after relevant changes:**
  - start a section exam, answer with feedback on and off, flag a question, open the End Exam review, and submit;
  - check the result sheet, the pass banner and confetti, and retaking missed questions;
  - refresh mid-exam and check the resume prompt;
  - search, flashcards, the topics page and history;
  - the theme toggle.

## Deployment

- **Static hosting:** it can be served from any static host.
- **GitHub Pages:** the README describes it (root of `main`).
- **Vercel:** `index.html` includes Vercel Web Analytics (`/_vercel/insights/script.js`). On other hosts that request simply 404s, which is harmless.
- **No build or deploy config:** there is none in the repo.

## Git conventions

- Branch from `main` and open a pull request. Commit messages are short and imperative ("Add …", "Improve …").
- Commit or push only when the user asks.
- Do not commit scratch files, preview configs (`.claude/launch.json`) or debugging hooks like `window.__t`.
