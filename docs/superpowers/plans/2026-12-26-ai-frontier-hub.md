# AI Frontier Research Hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a static-hosted personal AI Frontier Intelligence Hub, Digital Garden, Interactive Architecture Evaluation Workbench, Interview Flashcard Bank, and Triggerable Source Sniffer using Astro + React Islands.

**Architecture:** Astro 5 manages Markdown/MDX Content Collections (`src/content/notes/`) and static JSON single-source-of-truth datasets (`src/data/*.json`) deployed to Cloudflare Pages (compatible with Vercel / GitHub Pages). Interactive workspaces (Command Center radar & heatmap, Garden Explorer & Sniffer Inbox, Eval Workbench, Skill Tree, Interview Flashcards, `Ctrl/Cmd + K` Global Search) run as React 19 islands that merge repository data with browser `localStorage` deltas and export clean JSON for Git sync.

**Tech Stack:** Astro 5, React 19, TypeScript (strict), Tailwind CSS v4, Vitest, Node 24 native `fetch` (for CLI sniffer).

**Spec:** `docs/superpowers/specs/2026-12-26-ai-frontier-hub-design.md`

## Global Constraints

- Pure static build (`output: 'static'`): zero backend database, zero authentication, zero server-hosted LLM API keys.
- Single Source of Truth: repository files (`src/content/notes/*.md`, `src/data/*.json`) are canonical; `localStorage` holds unsynced deltas merged at runtime and exportable as JSON.
- Design & Motion Craft (`emil-design-eng` philosophy):
  - Keyboard-initiated UI (`Ctrl/Cmd + K` command palette) MUST have **0ms animation** (instant open/close).
  - Pressable buttons MUST have tactile press feedback: `transform: scale(0.97)` on `:active` with `transition: transform 160ms var(--ease-out)`.
  - Custom easing tokens: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` and `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`. Never use `ease-in`; never use `transition: all`.
  - UI element transitions stay under `300ms`; entry animations never start from `scale(0)` (use `scale(0.96)` + `opacity: 0`).
  - Gate hover transforms behind `@media (hover: hover) and (pointer: fine)`.
  - Respect `@media (prefers-reduced-motion: reduce)` by removing transform motion while preserving subtle opacity transitions.
  - Use `font-variant-numeric: tabular-nums` on all scores, counters, percentages, and dates.
- Four capability dimensions (`coding`, `architecture`, `domain`, `frontier`), scores clamped to `[1.0, 5.0]`.
- Initial baseline scores: `domain: 3.2`, `frontier: 3.0`, `coding: 2.6`, `architecture: 2.5`.

## Review Focus

1. **Markdown-fenced or malformed AI grading JSON**: AI assistants often wrap JSON in ```` ```json ```` blocks, omit required fields, or emit out-of-range scores; `parseAndValidateAiGradingJson` must strip fences, validate all fields and bounds (`[1.0, 5.0]`), and return a clear Chinese error without corrupting state (tested in Task 1).
2. **Corrupt `localStorage` payload**: Malformed JSON or mismatched schema in `localStorage` must fall back cleanly to empty deltas without crashing any React island (tested in Task 1).
3. **Mixed CJK + English full-text search**: Queries like `"KV Cache"`, `"动态本体"`, or `"Anthropic agent"` must match case-insensitively across titles, tags, summaries, and body text without requiring spaces between Chinese words (tested in Task 3).
4. **Duplicate sync records / double daily check-ins**: Importing an already-archived grading record or checking in twice on the same date must deduplicate deterministically rather than inflating heatmap counts or radar averages (tested in Task 1).
5. **Partial feed failure in `scripts/sniff.mjs`**: If one RSS/Atom feed returns HTTP 500, times out, or has invalid XML, the sniffer must warn and still persist items from healthy feeds without wiping existing `src/data/inbox.json` (tested in Task 7).

---

### Task 1: Project Scaffolding, Design System Tokens & Core Domain Engine (TDD)

**Files:**
- Create: `package.json`, `astro.config.mjs`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`
- Create: `src/styles/global.css`
- Create: `src/lib/types.ts`
- Create: `src/lib/scoring.ts`
- Create: `src/lib/storage.ts`
- Test: `tests/scoring.test.ts`, `tests/storage.test.ts`

**Interfaces:**
- Produces:
  - Types in `src/lib/types.ts`: `DimensionKey`, `MaturityLevel`, `NoteType`, `TrackKey`, `RubricCriterion`, `RubricScore`, `EvalRecord`, `ProfileData`, `SkillStatus`, `SkillNode`, `Challenge`, `Prediction`, `ActivityMode`, `ActivityEntry`, `InterviewCategory`, `MasteryStatus`, `InterviewItem`, `SourceConfig`, `InboxItem`, `SearchDocument`, `LocalDeltaState`
  - Functions in `src/lib/scoring.ts`:
    - `computeDimensionScores(baseline: Record<DimensionKey, number>, records: EvalRecord[]): Record<DimensionKey, number>`
    - `findWeakestDimension(scores: Record<DimensionKey, number>): DimensionKey`
    - `buildRubricPrompt(challenge: Challenge, answers: Record<string, string>): string`
    - `parseAndValidateAiGradingJson(raw: string, expectedChallengeId?: string): { ok: true; record: EvalRecord } | { ok: false; error: string }`
  - Functions in `src/lib/storage.ts`:
    - `loadLocalDelta(): LocalDeltaState`
    - `saveLocalDelta(delta: LocalDeltaState): void`
    - `mergeRecords(archived: EvalRecord[], local: EvalRecord[]): EvalRecord[]`
    - `mergeActivity(archived: ActivityEntry[], local: ActivityEntry[]): ActivityEntry[]`
    - `mergeSkills(archived: SkillNode[], localOverrides: Record<string, SkillStatus>): SkillNode[]`
    - `mergePredictions(archived: Prediction[], local: Prediction[]): Prediction[]`
    - `countUnsyncedChanges(delta: LocalDeltaState): number`
    - `buildExportPayloads(repo: { profile: ProfileData; activity: ActivityEntry[]; skills: SkillNode[]; predictions: Prediction[] }, delta: LocalDeltaState): { profile: ProfileData; activity: ActivityEntry[]; skills: SkillNode[]; predictions: Prediction[] }`

- [ ] **Step 1: Initialize git repo and scaffold Astro 5 + React 19 + Tailwind CSS v4 + Vitest**

Create `package.json` with scripts (`dev`, `build`, `preview`, `test`, `sniff`, `new:note`), `astro.config.mjs` (static output, `@astrojs/react`, Tailwind v4 Vite plugin), `tsconfig.json` (`astro/tsconfigs/strict`, `@/*` path alias), `vitest.config.ts`, and `.gitignore`. Run `git init` and `npm install`.

- [ ] **Step 2: Create `src/styles/global.css` with Emil Kowalski design tokens**

Define CSS custom properties (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`, zinc/slate monochrome light & dark surfaces, crisp 1px border colors, semantic dimension/maturity tokens), `.btn-press` (`:active { transform: scale(0.97) }`), `@media (hover: hover) and (pointer: fine)` hover rules, `@media (prefers-reduced-motion: reduce)`, and `.tabular-nums`.

- [ ] **Step 3: Define canonical domain types in `src/lib/types.ts`**

Export all interfaces listed in `Produces` above so every subsequent task shares one exact contract.

- [ ] **Step 4: Write failing tests in `tests/scoring.test.ts` and `tests/storage.test.ts`**

`tests/scoring.test.ts` asserts:
- `computeDimensionScores` returns exact baseline when `records` is empty; smoothly blends baseline with recent records; clamps values to `[1.0, 5.0]`.
- `findWeakestDimension` returns `'architecture'` for `{ domain: 3.2, frontier: 3.0, coding: 2.6, architecture: 2.5 }`.
- `buildRubricPrompt` includes challenge title, all rubric criteria, user answers, and strict JSON output schema instructions.
- `parseAndValidateAiGradingJson` succeeds on plain JSON and ```` ```json ... ``` ```` fenced JSON; rejects missing fields, non-JSON text, out-of-range scores (`< 1` or `> 5`), invalid dimension, and mismatched `expectedChallengeId` with Chinese error messages.

`tests/storage.test.ts` asserts:
- `loadLocalDelta` returns empty `LocalDeltaState` when `localStorage` contains corrupt JSON.
- `mergeRecords` deduplicates by `${challengeId}:${date}` with local overriding archived.
- `mergeActivity` deduplicates by `date`, keeping the higher-effort entry or latest local update.
- `countUnsyncedChanges` accurately sums local records, activities, skill overrides, predictions, and interview mastery changes.
- `buildExportPayloads` outputs complete, sorted JSON objects ready to replace `src/data/*.json`.

- [ ] **Step 5: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL (modules `scoring.ts` / `storage.ts` not implemented).

- [ ] **Step 6: Implement `src/lib/scoring.ts` and `src/lib/storage.ts`**

Implement recency-weighted smoothing (`0.4 * baseline + 0.6 * weightedRecentAvg`, clamped to `[1.0, 5.0]`, rounded to 2 decimals), fenced JSON extraction, strict field validation, safe `localStorage` read/write (SSR-safe `typeof window === 'undefined'` guard), deterministic deduplication, and export payload builder.

- [ ] **Step 7: Run tests to verify they pass and commit**

Run: `npm test`
Expected: PASS (all tests in `scoring.test.ts` and `storage.test.ts`).

```bash
git add package.json package-lock.json astro.config.mjs tsconfig.json vitest.config.ts .gitignore src/styles/global.css src/lib/ tests/
git commit -m "feat: scaffold Astro+React workspace, design tokens, and core scoring/storage engine"
```

---

### Task 2: Seed Data, Content Collections & First-Batch Knowledge Assets

**Files:**
- Create: `src/content.config.ts`
- Create: `src/data/profile.json`, `src/data/skills.json`, `src/data/challenges.json`, `src/data/predictions.json`, `src/data/activity.json`, `src/data/sources.json`, `src/data/inbox.json`, `src/data/interview.json`
- Create: `src/content/notes/2026-12-26-meta-openai-2027-self-improvement.md`
- Create: `src/content/notes/2026-12-26-us-cn-frontier-labs-framework.md`
- Create: `src/content/notes/2026-12-26-mini-agent-runtime-from-scratch.md`
- Create: `src/content/notes/2026-12-26-multi-agent-game-dynamic-ontology.md`
- Test: `tests/data-integrity.test.ts`

**Interfaces:**
- Consumes: types from `src/lib/types.ts`
- Produces: Astro `notes` collection (`getCollection('notes')`) and validated static JSON datasets in `src/data/*.json`

- [ ] **Step 1: Define Astro Content Collection schema in `src/content.config.ts`**

Define `notes` collection (`glob({ pattern: '**/*.md', base: './src/content/notes' })`) with Zod validation for `title`, `date`, `type`, `maturity`, `track`, `labs`, `tags`, `summary`, optional `sourceUrl`, `published`, `relatedSkills`.

- [ ] **Step 2: Write failing integrity test in `tests/data-integrity.test.ts`**

Assert:
- `profile.json` baseline has exact initial values (`domain: 3.2, frontier: 3.0, coding: 2.6, architecture: 2.5`).
- `skills.json` has `>= 16` unique nodes covering all 4 dimensions and every `linkedChallenges` ID exists in `challenges.json`.
- `challenges.json` has `>= 5` unique challenges covering all 4 dimensions, each with 4 rubric criteria.
- `interview.json` has `>= 16` unique Q&As covering all 4 categories (`python`, `llm`, `agent`, `ai-engineering`), each with `keyPoints`, `answer`, `followUps`, `pitfalls`.
- `sources.json` includes Anthropic, OpenAI, Meta, DeepMind, DeepSeek, Qwen, Seed, Zhipu, Kimi entries with valid `https://` URLs.
- `inbox.json` and `predictions.json` and `activity.json` parse cleanly with unique IDs/dates.

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/data-integrity.test.ts`
Expected: FAIL (data files not created yet).

- [ ] **Step 4: Author all `src/data/*.json` seed files and 4 starter Markdown notes**

Author high-substance, realistic seed content tailored to the user:
- 4 notes (Meta/OpenAI 2027 self-improvement observation with the user's YouTube source URL, US/CN frontier labs framework including Anthropic's classic engineering posts, From-Scratch Mini Agent Runtime without LangGraph/Dify, Multi-Agent Game + Dynamic Ontology runtime schema evolution).
- 5 challenges (multi-agent 50+ game simulation orchestration, dynamic ontology conflict resolution, From-Scratch Mini Agent Executor, multi-agent offline Eval benchmark, Anthropic Agent engineering vs DeepSeek/Qwen trade-off).
- 18 CS-Base-style interview Q&As across Python, LLM, Agent, AI Engineering (with concise key points, Mermaid flow diagrams in Markdown where helpful, interviewer follow-ups, and pitfalls).
- 20 skill nodes across 4 dimensions including From-Scratch milestones.
- Primary sources list (`sources.json`) with working RSS/Atom/GitHub Releases URLs for sniffing + 3 realistic starter `inbox.json` items.

- [ ] **Step 5: Run tests and commit**

Run: `npm test`
Expected: PASS (all integrity tests pass).

```bash
git add src/content.config.ts src/data/ src/content/notes/ tests/data-integrity.test.ts
git commit -m "feat: add content collection schema, seed notes, eval challenges, skill tree, and interview bank"
```

---

### Task 3: App Shell, Instant `Ctrl/Cmd + K` Full-Text Search & Sync Drawer

**Files:**
- Create: `src/lib/search.ts`
- Create: `src/pages/search-index.json.ts`
- Create: `src/components/Toast.tsx`
- Create: `src/components/CommandPalette.tsx`
- Create: `src/components/SyncControl.tsx`
- Create: `src/components/Navbar.astro`
- Create: `src/layouts/BaseLayout.astro`
- Test: `tests/search.test.ts`

**Interfaces:**
- Consumes: `src/lib/types.ts`, `src/lib/storage.ts`, `src/content/notes/*`, `src/data/*.json`
- Produces:
  - `searchDocuments(docs: SearchDocument[], query: string, limit?: number): Array<{ doc: SearchDocument; snippet: string; score: number }>` in `src/lib/search.ts`
  - Static endpoint `/search-index.json`
  - `showToast(message: string, tone?: 'default' | 'success' | 'error'): void` in `src/components/Toast.tsx`
  - `BaseLayout.astro` wrapping all pages with persistent Navbar, instant `Ctrl/Cmd + K` CommandPalette, SyncControl, and Toast container.

- [ ] **Step 1: Write failing tests in `tests/search.test.ts`**

Assert `searchDocuments`:
- Matches Chinese substrings without spaces (e.g. query `"动态本体"` matches a doc containing `"运行时动态本体演化"`).
- Matches mixed CJK + English case-insensitively (e.g. query `"anthropic agent"` or `"KV Cache"`).
- Ranks title/tag matches above body-only matches.
- Returns empty array for blank query and respects `limit`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/search.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/search.ts` and `src/pages/search-index.json.ts`**

Implement whitespace-splitting + CJK substring matching with weighted scoring (title 5x, tags/labs 3x, summary 2x, body 1x) and contextual snippet extraction. Build `/search-index.json` at compile time from `notes`, `interview.json`, `challenges.json`, and `skills.json`.

- [ ] **Step 4: Build `Toast.tsx`, `CommandPalette.tsx`, `SyncControl.tsx`, `Navbar.astro`, and `BaseLayout.astro`**

Key craft details (`emil-design-eng`):
- `CommandPalette.tsx`: opens/closes with **0ms animation** on `Ctrl/Cmd + K` or Escape; supports Up/Down/Enter keyboard navigation; lazy-fetches `/search-index.json` once and caches in memory.
- `SyncControl.tsx`: listens to custom `'hub-delta-updated'` window events, displays badge when `countUnsyncedChanges > 0`, opens a crisp drawer/modal (`200ms var(--ease-out)`, starting from `scale(0.96)`) letting user copy or download updated `profile.json` / `activity.json` / `skills.json` / `predictions.json` or reset local delta.
- `Navbar.astro`: links to `/` (控制台), `/garden` (情报花园), `/eval` (实战评测), `/skills` (能力图谱), `/interview` (面试八股), `/plan` (计划与信源), plus Search trigger button (`Ctrl K`), Sync button, and Light/Dark theme toggle.

- [ ] **Step 5: Run tests and verify build, then commit**

Run: `npm test`
Expected: PASS.

```bash
git add src/lib/search.ts src/pages/search-index.json.ts src/components/ src/layouts/ tests/search.test.ts
git commit -m "feat: add app shell, instant Ctrl+K full-text search, sync drawer, and toast system"
```

---

### Task 4: Command Center Homepage (`/`) — 4D Radar, 16-Week Heatmap & Daily Check-In

**Files:**
- Create: `src/components/RadarChart.tsx`
- Create: `src/components/ActivityHeatmap.tsx`
- Create: `src/components/DashboardWidgets.tsx`
- Create: `src/pages/index.astro`

**Interfaces:**
- Consumes: `BaseLayout.astro`, `src/lib/scoring.ts`, `src/lib/storage.ts`, `src/components/Toast.tsx`, `src/data/{profile,activity,challenges,skills}.json`, `notes` collection
- Produces: Complete `/` homepage with live merged 4D Radar, 16-week Heatmap + 15-min check-in, weakest-dimension recommendation card, and latest intel/blog feed.

- [ ] **Step 1: Build `src/components/RadarChart.tsx`**

Custom responsive SVG 4-axis radar chart (L1–L5 concentric grid rings, dashed polygon for baseline, solid accent polygon for current merged scores, tabular-nums dimension readouts, weakest-dimension highlight badge).

- [ ] **Step 2: Build `src/components/ActivityHeatmap.tsx`**

16-week (112-day) GitHub-style calendar heatmap with 4 intensity levels (`none`, `minimal` 15m, `standard` 120m, `deep` 180m+), current streak counter, and two tactile `:active` buttons:「今日 15 分钟保底打卡」and「今日 2 小时标准打卡」that persist to `localStorage`, dispatch `'hub-delta-updated'`, and trigger a toast.

- [ ] **Step 3: Build `src/components/DashboardWidgets.tsx` and `src/pages/index.astro`**

Combine RadarChart + ActivityHeatmap + "当前短板诊断与推荐下一题" card (automatically picks an uncompleted challenge matching `findWeakestDimension`) + Skill mastery summary bar; below the interactive top section, render Astro-static "最新中美实验室前沿情报" and "精选博客与拆解" cards.

- [ ] **Step 4: Verify build passes and commit**

Run: `npm run build`
Expected: Static build succeeds with `/` generated and zero TypeScript errors.

```bash
git add src/components/RadarChart.tsx src/components/ActivityHeatmap.tsx src/components/DashboardWidgets.tsx src/pages/index.astro
git commit -m "feat: build Command Center homepage with 4D radar chart and 16-week heatmap"
```

---

### Task 5: Frontier Intelligence & Digital Garden (`/garden`, `/garden/[slug]`) + Sniffer Inbox

**Files:**
- Create: `src/components/GardenExplorer.tsx`
- Create: `src/components/CopyMarkdownButton.tsx`
- Create: `src/pages/garden/index.astro`
- Create: `src/pages/garden/[slug].astro`

**Interfaces:**
- Consumes: `BaseLayout.astro`, `notes` collection, `src/data/inbox.json`, `src/data/skills.json`, `src/lib/storage.ts`, `src/components/Toast.tsx`
- Produces: Filterable `/garden` explorer with Sniffer Inbox panel, and `/garden/[slug]` article reader with TOC, maturity badges, source link, related skills, and one-click clean Markdown copy.

- [ ] **Step 1: Build `src/components/GardenExplorer.tsx`**

Implement:
- Collapsible top **「前沿嗅探收件箱（Inbox）」** panel showing unread items from `inbox.json` (with local dismiss/promote status in `localStorage`), a button to open GitHub Actions `Run workflow` (configurable repo URL in `sources.json`), and a button to copy a ready-to-use natural-language sniffing prompt for the AI assistant.
- Multi-dimensional filter pills: Lab (`Anthropic`, `OpenAI`, `Meta`, `DeepSeek`, `Qwen`, `Seed`, etc.), Track (`前沿边界`, `博弈/本体`, `系统架构`, `底层编码`), Maturity (`🌱 观察`, `🌿 拆解`, `🌳 沉淀`), Type (`情报`, `笔记`, `精选博客`), plus instant keyword filter.

- [ ] **Step 2: Build `src/components/CopyMarkdownButton.tsx` and `/garden` pages**

Create `src/pages/garden/index.astro` and `src/pages/garden/[slug].astro` (static paths via `getStaticPaths`). Detail page renders clean prose typography, right-side/collapsible TOC from Astro headings, metadata bar (maturity badge, labs, original `sourceUrl` link, related skill chips linking to `/skills`), and `CopyMarkdownButton` (copies raw Markdown body for WeChat/Zhihu distribution with toast feedback).

- [ ] **Step 3: Verify build and commit**

Run: `npm run build`
Expected: `/garden/index.html` and all 4 `/garden/<slug>/index.html` routes build cleanly.

```bash
git add src/components/GardenExplorer.tsx src/components/CopyMarkdownButton.tsx src/pages/garden/
git commit -m "feat: add Digital Garden explorer, Sniffer Inbox panel, and note detail reader"
```

---

### Task 6: Interactive Evaluation Workbench (`/eval`, `/eval/[id]`), Predictions Log & Skill Tree (`/skills`)

**Files:**
- Create: `src/components/EvalCenter.tsx`
- Create: `src/components/EvalWorkbench.tsx`
- Create: `src/components/SkillTreeBoard.tsx`
- Create: `src/pages/eval/index.astro`
- Create: `src/pages/eval/[id].astro`
- Create: `src/pages/skills/index.astro`

**Interfaces:**
- Consumes: `BaseLayout.astro`, `src/lib/scoring.ts`, `src/lib/storage.ts`, `src/components/Toast.tsx`, `src/data/{challenges,profile,predictions,skills}.json`, `notes` collection
- Produces: `/eval` (Challenges + Predictions Log), `/eval/[id]` (Interactive Workbench with AI Rubric Prompt + JSON Import), and `/skills` (Interactive 4D Skill Tree with reverse note/challenge links).

- [ ] **Step 1: Build `src/components/EvalCenter.tsx` and `src/pages/eval/index.astro`**

Two clean tabs:
- **实战评测题库**：Filter by dimension / difficulty / status (未做 / 已评), show latest score per challenge, link to `/eval/[id]`.
- **前沿预测回溯日志（Predictions Log）**：Display archived + local predictions with confidence bar, review date, status (`进行中` / `已复盘`), and inline form to add a new prediction or score an existing one on review date (persisted to `localStorage`, triggers `'hub-delta-updated'`).

- [ ] **Step 2: Build `src/components/EvalWorkbench.tsx` and `src/pages/eval/[id].astro`**

Split-pane layout:
- Left pane: Scenario description, hard constraints, estimated time, and 4-item Rubric table with weights.
- Right pane: Sectioned Markdown textarea(s) matching `challenge.prompts` (auto-saved to `localStorage` draft key), **「一键生成 AI 严苛评审 Prompt」** button (uses `buildRubricPrompt` + copies to clipboard + toast), **「导入 AI 评分 JSON」** panel (paste textarea + validate via `parseAndValidateAiGradingJson` + show inline Chinese error or save to local records + dispatch `'hub-delta-updated'`), and historical grading report cards showing rubric breakdown, strengths, gaps, and next action.

- [ ] **Step 3: Build `src/components/SkillTreeBoard.tsx` and `src/pages/skills/index.astro`**

Grouped by the 4 dimensions (`coding`, `architecture`, `domain`, `frontier`), showing progress bar per dimension, L1–L5 badges, clickable status cycle (`待学` → `学习中` → `已掌握`, saved to `localStorage`), and expandable reverse links to matching challenges (`/eval/[id]`) and notes (`/garden/[slug]`).

- [ ] **Step 4: Verify build and commit**

Run: `npm run build`
Expected: `/eval/index.html`, all 5 `/eval/<id>/index.html`, and `/skills/index.html` build cleanly.

```bash
git add src/components/EvalCenter.tsx src/components/EvalWorkbench.tsx src/components/SkillTreeBoard.tsx src/pages/eval/ src/pages/skills/
git commit -m "feat: build interactive Eval Workbench, Predictions Log, and 4D Skill Tree"
```

---

### Task 7: Interview Flashcard Bank (`/interview`), Plan & Sources (`/plan`), CLI Sniffer & GitHub Actions

**Files:**
- Create: `src/components/InterviewBank.tsx`
- Create: `src/pages/interview/index.astro`
- Create: `src/pages/plan/index.astro`
- Create: `scripts/sniff-lib.mjs`
- Create: `scripts/sniff.mjs`
- Create: `scripts/new-note.mjs`
- Create: `.github/workflows/sniff-frontier.yml`
- Test: `tests/sniff.test.ts`

**Interfaces:**
- Consumes: `BaseLayout.astro`, `src/data/{interview,sources,inbox}.json`, `src/lib/storage.ts`, `src/components/Toast.tsx`
- Produces:
  - `/interview` interactive flashcard bank (Python / LLM / Agent / AI Engineering)
  - `/plan` daily cadence, primary source radar (including Anthropic Engineering classics), and multi-device deployment guide
  - `parseFeedXml(xml: string, source: SourceConfig): InboxItem[]` and `mergeInboxItems(existing: InboxItem[], incoming: InboxItem[]): InboxItem[]` in `scripts/sniff-lib.mjs`
  - Executable CLI commands `npm run sniff` and `npm run new:note`, plus `.github/workflows/sniff-frontier.yml`

- [ ] **Step 1: Write failing tests in `tests/sniff.test.ts`**

Assert:
- `parseFeedXml` parses standard RSS 2.0 `<item>` and Atom `<entry>` feeds into `InboxItem[]` (extracting title, link, pubDate/updated, summary).
- `mergeInboxItems` deduplicates by `url` while preserving existing `status` (`dismissed`/`promoted`) and sorting newest first.
- `runSniffWithFetcher` tolerates a failing/throwing feed source without losing existing items or aborting healthy sources.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sniff.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `scripts/sniff-lib.mjs`, `scripts/sniff.mjs`, `scripts/new-note.mjs`, and `.github/workflows/sniff-frontier.yml`**

Use Node 24 native `fetch` with a 10s AbortSignal timeout per source, zero extra npm dependencies for XML parsing (clean RSS/Atom tag extraction), safe write to `src/data/inbox.json`, interactive CLI note generator (`scripts/new-note.mjs`), and GitHub Actions workflow supporting `workflow_dispatch` + commented/optional weekly cron that commits updated `src/data/inbox.json`.

- [ ] **Step 4: Build `src/components/InterviewBank.tsx`, `src/pages/interview/index.astro`, and `src/pages/plan/index.astro`**

- `InterviewBank.tsx`: Category tabs (`全部`, `Python 工程`, `LLM 原理`, `Agent 架构`, `AI 应用落地`), toggle「仅看待复习（不会/模糊）」, search input, mastery progress summary, and collapsible flashcard items (question + frequency badge visible by default; click to reveal key points, detailed answer, interviewer follow-up questions, pitfalls, and mastery buttons `不会` / `模糊` / `秒答` persisted to `localStorage`).
- `/plan`: Daily 2h schedule (1:2:1), 15-min minimum guarantee rules, curated primary source directory (with dedicated Anthropic Engineering classics card + OpenAI/Meta/DeepMind/DeepSeek/Qwen/Seed/Zhipu/Kimi), and step-by-step Cloudflare Pages + GitHub multi-device sync & sniffing guide.

- [ ] **Step 5: Run full test suite, production build, and live browser smoke check**

Run: `npm test; npm run build`
Expected: All Vitest suites PASS; `astro build` exits 0 with all routes generated cleanly.

```bash
git add src/components/InterviewBank.tsx src/pages/interview/ src/pages/plan/ scripts/ .github/ tests/sniff.test.ts
git commit -m "feat: add Interview Flashcard Bank, Plan & Sources page, and triggerable CLI/GitHub Actions sniffer"
```
