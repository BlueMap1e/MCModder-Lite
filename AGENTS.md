**Language: English by default** — keeps code/identifier/path text unambiguous. Chinese is fine when quoting site/UI copy; keep identifiers and paths verbatim.

# MCModder-Lite Agent Notes

A trimmed hard fork of [Mcmodder](https://github.com/Charcoal-Black/Mcmodder) (AGPL-3.0). Removed modules (attitudes/Supabase, GIF editor, ECharts dashboards, achievements, GTCEu, structure editor, entertainment extras) stay removed unless explicitly asked. **JSON 导入辅助 / 请求队列族 are retained core** (`..\KB.md` §四). Live state: `..\HANDOFF.md`; active queue: `..\TODO.md`; stable technical knowledge: `..\KB.md` (all versioned in `BlueMap1e/MCModder-Notes`).

## Collaboration & Boundaries

- **One goal at a time; confirm before editing.** Explain root cause and plan in plain language and wait for user confirmation before modifying code. **User feedback or a problem report is NOT authorization to edit.**
- **Do not guess or silently downscale.** If a request is ambiguous or rests on a wrong premise, say so and ask. If a default conflicts with the requirement, surface the tradeoff or execute and state the deviation.
- **No unrequested scope expansion.** No unrequested full-repo audits or checklist-grinding. Classify deliverables into 「你要求的 / 规格里我替你定的 / 我顺手加的」 — never do the third without asking.
- **Verify every claim.** Never claim a file edit or fix without showing actual file change or command/probe output in that turn. Commit only upon user approval and report the hash.
- **Stateful god-SFC guardrail.** The 6 large stateful SFCs (`JsonHelper`, `ImageList`, `VersionHelper`, `GenericTable`, `CenterSettings`, `InputList` — plus any `>600L` Vue SFC) are **do not touch proactively**. When the user asks to fix one, extract pure state logic and add `npm run test:logic` edge-case tests **before** editing the `.vue` file.
- **Scope guardrails & releases:**
  - `src/css/matrix/` and `src/css/base*.css`: **no unrequested AI redesigns** — agents do not proactively overhaul aesthetics, while user-requested UI/UX fixes (white blocks, contrast, spacing, site changes) are always fair game.
  - `src/init/admin/` (and unreachable surfaces): **lazy-maintained only** — static gates pass and structurally faithful to upstream; never claim real-page verification; shelve risky changes.
  - Releases: **user's call** — no cadence cap; version bumps and release timing are entirely up to the user.
- **Outward submission (wiki forms / 词条提交):** Explicit user go-ahead required; use a plain 1–2 sentence summary (no boilerplate/process narrative). Hold when reach is unclear or action is risky/irreversible; probes fill only, never submit.
- **Upstream PRs / issues / `gh` actions are never auto-submitted.** You may prepare a fix branch, diff, and draft title/body (`docs/pr-template.md`), then **stop** and present all three plus verification status (harness ≠ 真机). Push, PR, issue, comment, and fork push require explicit per-action user go-ahead; follow-ups on open PRs are passive (zero proactive polling).

## T0 — Hard Red Lines (never violate)

1. **Injection safety:** Host-page content, remote responses, and user JSON are untrusted. Never build HTML from them (use text nodes / `setAttribute`; `Utils.escapeHTML` at the final sink). Validate URLs with `Utils.safeURL` before writing `href`/`src`.
2. **Identity:** Never change the userscript `namespace` (`https://github.com/BlueMap1e/MCModder-Lite`) — it orphans every install's settings.
3. **Upstream boundary:** `Charcoal-Black/Mcmodder` is a reference and PR target, never a merge source (no `git merge upstream/*`; port by hand). Shared bugs may be fixed on a branch cut from `upstream/dev` (one topic per branch, structurally identical counterpart only — never Lite-only features, removals, or branding/doc edits). Nothing lands upstream without explicit user instruction.
4. **No issue references (`#N`) anywhere in commit messages — subject AND body both count** (`owner/repo#N`, bare `#N`, or `github.com/.../issues|pull/N` URL). Every pushed generation posts a permanent `referenced` event; force push does not retract it and re-amending creates another entry. Write 「上游 issue N」 in prose; hex colors (`#99aabb`, `#fff`) are fine, pure-digit hex (`#333`) -> write 「color 333」. Push only from clones carrying the T0-4 gate (`gate/lib.sh`, `gate/t04-fixtures.sh`).
5. **Never read or write `_uuid`**; multi-account stays out.
6. **No `@require`, no runtime remote loads** — bundle everything at build time (`package.json` + `import`).

## Commands

```bash
npm run dev            # vite-plugin-monkey dev server (HMR in Tampermonkey)
npm run build          # vue-tsc && vite build -> dist/mcmodder-lite.user.js
npm run verify         # lint + lint:config + format:check + cycle gate
npm run test:logic     # pure-decision logic tests (scripts/logic-tests/, tsx + GM stub)
npm run check          # full release gate: verify + build + smoke:public + smoke:security
npm run check:docs     # read-only doc fact check (version triple, paths, hashes, probes)
npm run smoke:public   # Chromium + GM shim public-page smoke (fast-skips on 403)
npm run smoke:security # offline XSS regression (zero network)
npm run format         # prettier --write src
GF_UNMINIFIED=1 npm run build   # unminified debug bundle (debug only)
```

- `npm run build` runs `vue-tsc` first (type errors and unused locals/parameters fail it). Shippable artifact: `dist/mcmodder-lite.user.js`.
- Keep `src/` browser-pure (no module-scope `window`/`document`, no unguarded `import.meta.glob`); logic test suites live in `scripts/logic-tests/` (see `tsconfig.test.json`).
- The external logged-in E2E harness uses a GM shim, not Tampermonkey's sandbox (no Xray, HttpOnly cookies, `@connect`, or cross-tab sync) — verify dist metadata or a real browser for those surfaces. User release steps: `docs/release-checklist.md`; manual surfaces: `..\KB.md` §三.

## Technical Facts & Working Defaults (details in `..\KB.md` §四)

- `ConfigRepository.getSettings` returns a live cached object — copy before mutating.
- `Utils.addStyle` parses via jQuery `.html()` — pass bare CSS only, never `<style>` tags.
- Network requests use `Mcmodder.web.createRequest` (`WebFetchUtils`); persisted host data uses GM storage (`$` alias), not `localStorage`.
- Host globals (`$`/jQuery 1.7+, `editor`, `swal`) are only touched inside `Init.run()` / callbacks, never at module scope.
- `pangu` is injected only via `?raw` into the UEditor iframe (never regular main-window import); dynamic `import()` relies on `inlineDynamicImports`; cycle gate requires at least one `import type` edge per cycle (`verbatimModuleSyntax`).
- Site-JS-rendered DOM (`verify.html`, `center`, UEditor) requires readiness polling (`300ms × 20`) or unconditional SPA observers; guard `editor` on restricted/404 pages.
- **User-facing text** (UI copy, config titles/descriptions, code comments) is Chinese.
- **Settings discipline:** Every panel key must be read by code; new user-visible features are killable; gated CSS is scoped under an `<html>` marker class or `.mcmodder-*`. Descriptions must **not** restate defaults (the panel appends `（默认：…）`; `settings-contract` enforces this). `uploadFileButton` stays off by default.
- Global keyboard shortcuts return early when target is `input`, `textarea`, `select`, or `isContentEditable`. Avoid full-DOM `getComputedStyle` passes (prefilter `[style]`). Gate observers by page/selector with a timeout (except SPA observers).
- `eslint.config.ts` exemptions are closed lists — do not add new files to silence lint errors.
- Guidance affecting submission correctness is not decoration (never drop it; host copy stays host copy).

## Where to Change What

- **Page-specific feature:** `Init` subclass in `src/init/` (`canRun()` gate, `run()` work), registered in `src/loader/InitLoader.ts`. Bootstrap: `src/main.ts`.
- **Eval-time early injection** (document-start): leaf module (`earlySplash.ts`, `CodeBrushInit.ts`) importing only `$` alias; page-context code via `String.raw` (no backticks or `${`).
- **SPA-like pages (center, admin):** sub-inits in `src/init/center/` / `src/init/admin/` dispatched by `MutationObserver` (`CenterInit` / `AdminInit`). `AdminInit` lazy-instantiates its `AdminBaseInit` sub-inits inside `run()` (not on every page): repeatable work in `run()`, one-time listeners in `firstRun()`.
- **bbs.mcmod.cn features:** leaf modules in the `src/main.ts` bbs branch (never constructs `Mcmodder`/`InitLoader`/`ConfigRepository`; reads raw `GM_getValue("mcmodderSettings")`, gate `!== false`; e.g. `BbsImageAspectFix.ts`). `src/css/bbs.css` is imported raw by `src/main.ts`, not in `StyleLoader`.
- **Editor behavior:** `src/ueditor/` (`UEditor`, `AdvancedUEditor`, instantiated by `Mcmodder.editorLoad()`); edit rules in `src/editrule/`. Watchdog invariants -> `..\KB.md` §四.
- **New setting:** key in `Settings` (`src/types/config.ts`) + declarative entry in `ConfigLoader.settings` + matching control and reader in one change; place by page/workflow domain.
- **Persisted state / helpers / constants:** `ConfigRepository` (over raw `GM_*Value`), `StorageBuffer.addCacheableItem` (`src/loader/StorageBufferLoader.ts` for reactive GM-backed refs + cross-tab sync), `Utils` (pure helpers), `src/Values.ts` (constants).
- **Scheduled tasks / JSON storage:** `src/schedulerequest/` (`ScheduleRequestLoader`); `src/jsonframe/repository/` (`ItemRepository`: GM vs Dexie/IndexedDB, feeds AutoLink).
- **Vue / widgets / popovers:** Vue mounts ad hoc via `createApp(Component, { parent: mcmodder })`. Plain-DOM widgets: `src/widget/*`; editable tables: `src/table/*`. Popovers (`src/widget/popover/`, `usePopoverHost.ts`) use document coords, so offset parent must be `body` (`createPopoverContainer()` / `<Teleport to="body">`).
- **Global CSS (`StyleLoader`):**
  - `base` 5-file order (do not reorder): `base.css` → `base-night.css` → `base-lite.css` → `base-features.css` → `base-shared.css`.
  - UI pair: `mcmodderUIBase.css` (always on: Lite UI / night / bearing geometry / A-fix) → `src/css/matrix/` (`00-reset.css` → `01-controls.css` → `02-layout.css` → `pages/*.css`, `mcmodderUISkin`-gated).
  - quiet / Matrix layers: L1 tokens in `StyleLoader.ts` `:root`; L2 primitives at the end of `src/css/mcmodderUIBase.css`; page rules in Vue `<style>`; site-DOM Matrix rules in `src/css/matrix/`. Merged string stored on `parent.css` (also reaches UEditor dialog iframes).

## Commit Messages

- `type(scope): subject` — one line, display width ≤ 50 cols (CJK = 2, ≈25 汉字), no trailing period; blank line + short bullets (≤ 72 cols) only for why/background/evidence the diff cannot show. One topic per commit; long narrative belongs in Notes repo.
- Enforced locally by `.husky/commit-msg` (T0-4 scan + subject width) and pre-push unpushed scan. Never rewrite pushed history.
- **Gemini co-author trailer:** when Gemini substantively participates, append `Co-authored-by: Gemini <noreply@google.com>` at the end of the commit body (preceded by a blank line).

## Versioning & Release

- Bump `version` in `package.json` and `vite.config.ts` together, with a matching `## [x.y.z] - YYYY-MM-DD` section in `CHANGELOG.md` (user-facing behavior changes only — no internal process narrative).
- CI (`.github/workflows/build.yaml`) runs `verify` + `vue-tsc` + `vite` on push (skips docs-only); smokes run on weekly cron / `workflow_dispatch`. `npm run pack` (`scripts/release-pack.mjs`) enforces the version triple; `[release]` in head commit triggers publishing.
