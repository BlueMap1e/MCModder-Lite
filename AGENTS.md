**Language: English by default** — it is what agents read, and it keeps the mixed
code/identifier/path text unambiguous. Chinese is fine where the text quotes site/UI copy;
keep code identifiers and paths verbatim.

# MCModder-Lite agent notes

**Objective function — read this first.**

**The user's requirement is the goal. Everything below is defaults, facts and guardrails.**

- When a default conflicts with the requirement, execute the requirement and state the
  deviation in the deliverable. **Never silently downscale a requirement** — either
  implement it, or come back with the tradeoff and let the user decide.
- Drafts are cheap: settle the target composition before implementing (layout work: the
  user's real viewport + grep the site CSS constraints), then build + on/off screenshot +
  show. **Commits happen at approval, not later**: when the user signs off, commit in
  that turn and report the hash; accepted work is never left uncommitted. **「看一下 /
  盯一下 / 评估」 is read-only**: report, change nothing, propose fixes instead of
  applying them. Full gates run once, after the user signs off, before a release.
  Breaking a draft and fixing it in the next screenshot round is the expected loop, not
  a violation.
- Timidity is a failure mode. Moving fast on the requirement outranks procedural caution;
  the defaults below exist to prevent _released_ damage, not to slow down drafts.
- **Do not expand scope.** Do what the user named, nothing more. Every delivery classifies its
  changes into 「你要求的 / 规格里我替你定的 / 我顺手加的」; the third category is not done
  without asking first (2026-12-02: an unrequested `object-fit: cover` on thumbnails and an
  unrequested auto-select after list edits both shipped inside "fix" rounds and were reverted).
  A specification the user approved covers what it says — not "obvious improvements" around it.
- **Never claim an action without doing and verifying it.** "Rewrote the document" means the
  file's mtime/lines changed and you can show it; "fixed and verified" means a command or probe
  output exists in that turn (2026-12-02: two false "已重写" claims, user had to catch them).
- **Outward submission is allowed with a short, readable summary** (2026-12-02 ruling,
  replaces the 2026-11-30 blanket ban): site forms / 词条提交 and upstream PR / issue
  comments may be submitted on the user's behalf. The edit summary or comment states what
  changed in one or two plain sentences — no boilerplate, no process narrative. 「看不懂
  （细节）」「你定」 or an explicit go-ahead counts as authorization; when the submission is
  uncertain or risky (irreversible, involves other people, wide public visibility) hold it
  and say why. Probes still fill only, never submit.
- Do not touch anything the user has frozen; when frozen, wait for the trigger.

A trimmed hard fork of [Mcmodder](https://github.com/Charcoal-Black/Mcmodder) (AGPL-3.0).
Removed modules (attitudes/Supabase, GIF editor, ECharts dashboards, achievements, GTCEu,
structure editor, entertainment extras) stay removed unless the user explicitly asks.
**JSON 导入辅助 / 请求队列族是例外**：它们在 2026-11-28 ~ 12-02 被重做并从零重建（见
HANDOFF §二 与 `Repos\JSON-GUI-SPEC.md`），不是死代码，别按旧清单删掉。
Campaign histories, closed campaigns and post-mortems live in `Repos\PROJECT-HISTORY.md`
(next to HANDOFF.md, outside the repo).

## T0 — hard red lines (never violate; everything else is a default)

1. **Injection safety**: host-page content, remote responses and user JSON are untrusted.
   Never build HTML from them (text nodes / `setAttribute`; `Utils.escapeHTML` at the final
   sink). Validate URLs with `Utils.safeURL` before writing `href`/`src`.
2. **Identity**: never change the userscript `namespace`
   (`https://github.com/BlueMap1e/MCModder-Lite`) — it orphans every install's settings.
3. **Upstream boundary**: `Charcoal-Black/Mcmodder` is a reference and a PR target, not a
   merge source — never merge it into `main` (no `git merge upstream/*`; port by hand).
   The upstream channel is live and productive (8 PRs merged as of 2026-12-02), so a bug
   shared by both sides may be fixed on a branch cut from `upstream/dev` and offered
   upstream. Nothing lands in upstream space (push / PR / issue / comment) without the
   user's explicit instruction. One topic per branch, only where the upstream counterpart
   is structurally identical — never a Lite-only feature, a module removal, or a
   branding/doc change.
4. **No cross-repo issue references** in commit messages (`owner/repo#N`): GitHub's push
   scan posts a permanent `referenced` event that survives force push. Write 「上游 issue N」.
5. **Never read or write `_uuid`**; multi-account stays out (the browser's job).
6. **No `@require`, no runtime remote loads** — everything bundles at build time
   (`package.json` + `import`).

## Commands

```bash
npm run dev      # vite-plugin-monkey dev server; install the served script into Tampermonkey for HMR
npm run build    # vue-tsc (type check) && vite build  ->  dist/mcmodder-lite.user.js
npm run lint     # eslint src
npm run format   # prettier --write src
npm run verify   # lint + lint:config + format:check + cycle gate (the static local gate)
npm run check    # full gate: verify + build + public smoke + security smoke (read-only, ~2 min)
npm run test:logic  # logic tests for pure-decision modules (plain node via tsx, no site)
npm run smoke:public    # public-page smoke only (Chromium + GM shim, no login)
npm run smoke:security  # XSS regression only (payload injected as page text before the script)
GF_UNMINIFIED=1 npm run build   # unminified debug bundle (debug only)
```

- `npm run build` is the release gate: `vue-tsc` runs first, so type errors and unused
  locals/parameters fail it.
- No browser/unit test suite; DOM behavior is validated by smokes + real-page exercise.
  **Pure-decision logic has logic tests** (`npm run test:logic`): `.ts` suites in
  `scripts/logic-tests/`, run by `tsx` with a GM stub (see `tsconfig.test.json`). Suites
  live there, NOT in `src/`: `src/` stays browser-pure (no module-scope
  `window`/`document`, no unguarded `import.meta.glob`).
- Manual-only checks: the user release procedure is `docs/release-checklist.md`; the
  agent-side manual surfaces (editor dialogs, night mode, BBS) are listed in `HANDOFF.md`
  §五. The logged-in E2E harness is **not** committed (lives outside the repo) and its GM
  shim is not Tampermonkey's sandbox (no Xray, no HttpOnly cookies, no `@connect`
  enforcement, no cross-tab sync) — changes on those faces passing the harness prove
  nothing; verify dist metadata or a real browser.
- The shippable artifact is `dist/mcmodder-lite.user.js` (copy into Tampermonkey).

## Technical facts (how the code and site actually behave)

- `ConfigRepository.getSettings` returns the live cached object (StorageBuffer shares one
  array/object per key) — in-place mutation corrupts the cache; copy first
  (`[...arr].reverse()`).
- `Utils.addStyle` injects CSS through jQuery `.html()`, which parses the text as HTML —
  pass bare CSS, never a literal `<style>` tag string (it would split the stylesheet in two).
- `ItemTabInit` is instantiated directly by `ItemPageInit` / `OredictPageInit` even though
  `canRun()` returns false — `canRun()` alone never proves a file dead.
- Editor globals / UEditor DOM may be absent on 404 or restricted pages — guard `editor`,
  wrap `init()` in try/catch, skip rather than throw.
- Changing a setting's `value:` default only affects users who never toggled it — persisted
  settings win. Forcing everyone over needs a one-off migration.
- The cycle gate (`scripts/check-cycles.mjs`, verify's 4th step): a cycle is benign iff at
  least one edge is a pure `import type`; all-value-import cycles fail the gate.
- The shipped bundle is ~1.8 MB; `?raw` CSS is comment/whitespace-stripped at build by the
  `minifyRawCss` plugin in `vite.config.ts` — deliberately NOT esbuild CSS minify, whose
  cross-position rule merging rewrites cascade order.
- The script runs at `document-start` inside mcmod.cn pages. Host globals (`$`/jQuery,
  `editor`, `swal`, `PublicLangData`, `echarts`, ...) are declared in `src/Mcmod.d.ts` but
  only exist on real pages, so they are touched inside `Init.run()` / event callbacks, not
  at module scope. Nothing in `src/` runs under plain Node.
- App data lives in GM storage through the `$` alias (`import { GM_getValue } from "$"`,
  `vite-plugin-monkey/client`); `localStorage`/`sessionStorage` belong to the host page
  realm, not to the script.
- All network traffic goes through `Mcmodder.web.createRequest` (`WebFetchUtils`; rate
  limit via `minimumRequestInterval`, log to `mcmodderLogger`, automatic `yxd_token`
  retry) — a raw `GM_xmlhttpRequest` silently loses all three. `GM_cookie` is used only
  for `yxd_token` (write is deliberately `httpOnly: false` — site-native shape; see
  `WebFetchUtils.ts`).
- Host pages ship different jQuery versions (measured: homepage 1.8.2, `/tools/cbcreator/`
  1.7.2, list pages 2.1.0) — shared code stays jQuery-1.7-compatible. mcmod.cn's own
  libraries (jQuery, `swal`, Bootstrap, UEditor, `echarts`) are the API; they are not
  replaced with npm packages.
- `pangu` is evaluated inside the content iframe: its `spacingPage` XPath binds to the
  evaluating realm's global `document`, so a bundled module would silently space the wrong
  document.
- Dynamic `import()` requires `inlineDynamicImports` (already set in `vite.config.ts`) —
  without it the dynamic chunk becomes a separate file a single-file userscript cannot
  carry. The GM-shim harness cannot reproduce this; loading-structure changes get clicked
  once on a real machine.
- Site-JS-rendered DOM (verify.html lists, center pages, editor surfaces) may not exist when
  the script starts — poll for readiness (300ms × 20 pattern, see `callEditor` /
  `pollCompacted`) before structural DOM changes; inject style only after the structural
  change succeeded.
- `center.mcmod.cn` is an SPA: content renders only after data fetches, so observers there
  attach unconditionally (no `main()`-time gating). Where several defensive skips stack on
  one call path, each is correct alone yet can silence the path together — check the whole
  path when touching it.

## Working defaults (deviate when the requirement demands; state the deviation)

- **User-facing text** (comments, config titles/descriptions, UI copy) is Chinese,
  matching the existing style.
- **`CHANGELOG.md` is the public release history**: user-facing behavior changes only — no
  internal process or decision narrative (HANDOFF / PROJECT-HISTORY / commit messages).
  Version bumps, release timing and the announcement post stay the user's call.
- **Settings discipline**: every panel key is read by code (dead toggles were a known
  regression); new user-visible features default ON but are killable; bug fixes, startup
  plumbing and security pipelines may be unswitched — a tweak too small for a key gets a
  "deliberately unswitched" comment.
- **A setting gates its entire behavior surface — CSS included.** Rules that restyle
  site-native DOM for a gated feature are scoped under a marker class that the feature's
  `run()` adds to `<html>`; prefer styling the feature's own namespaced DOM (`.mcmodder-*`).
  `mcmodderUI.css` is the legacy skin layer (gated by `mcmodderUISkin`, default on; contains
  no night rules).
- `eslint.config.ts` exemptions are closed lists — new files don't get added to silence
  code.
- Refactoring is allowed when the task calls for it; keep the diff explainable by the task.
- `import type` for type-only imports (`verbatimModuleSyntax`); unused locals/parameters
  fail the build.
- Default: no bulk CSS deletes — deviate with CSS-coverage evidence and before/after
  screenshots of every affected page (`base.css` / `mcmodderUI.css` / `bbs.css` are the
  three big legacy-override sheets; they have broken night mode before).
- **Global CSS rules are page-density multipliers** — a rule touching element classes
  (`.btn`, `.form-control`, `.col-lg-6`, bare `input`) fires on EVERY page. Enumerate the
  page types a rule touches; single-page exemptions use compound selectors with a comment
  naming the page. Layout flips go through the draft-screenshot loop, which surfaces
  night-mode fallout before release.
- **Informational text walls on site pages (banners, notes, usage hints) are condensable
  or removable under an opt-in gate** — they are content, not workflow. The workflow
  red line protects functional controls, not text.
- Avoid full-DOM `getComputedStyle` passes; prefilter with `[style]`.
- Gate always-on observers by page / selector and give them a timeout (the SPA exception
  is in Technical facts).
- Global keyboard shortcuts return early when the target is an `input`, `textarea`,
  `select` or `isContentEditable` (otherwise native Ctrl+A/C/Z get swallowed). Before
  picking a shortcut, check browser menu accelerators and site-native bindings; prefer
  taking over a site-native documented key via capture phase.
- **Warnings for destructive actions belong ON the destructive action, shown once**;
  persisted one-time hints / hover text / setting descriptions are the passive channels;
  recurring modals are the last resort.
- `uploadFileButton` rides on undocumented UEditor endpoints (`uploadfile`/`listfile`) —
  fails silently if the site changes them; off by default;
  `Values.ueditorFileAccept` lists every extension the description promises.
- ConfigInteractor passes input components the **`mcmodder-setting-` prefixed DOM id**
  (uBO collision fix), not the raw config id — components deriving identity from
  `props.id` with strict equality silently misroute (the background pool's day/night
  slot routing shipped every upload into the day slot, f738acc). Derive with
  `includes`, or have the parent pass an explicit raw-id prop.
- **Night-mode icon fixes on bbs use CSS mask + inline data-URI SVG** (no FontAwesome sheet
  there; GIF/PNG sprites are 1-bit hard transparency): `::before` with
  `mask: url("data:image/svg+xml;utf8,...") center / contain no-repeat` +
  `background-color: currentColor`, hand-drawn SVGs on a unified bounding box. Avoid flex
  on containers that also hold non-item children.
- **Toolbar/control wording: a button's label names the action or the target mode, never the
  current state.** Current-state labels ("矿词精简" when compact is already on) force the user
  to invert them, and noun pairs without an inherent direction (标准↔更多, 省略↔完整) have no
  direction to invert from — 2026-12-02 user report: three adjacent toggles used three
  different conventions in one row (one target-state, two current-state, one whose `title`
  contradicted its label). For "choose between two named modes" use a **segmented control**
  (`[ 标准 │ 更多 ]`, both options visible, active one filled, `aria-pressed`); for a real
  on/off use a stable-label checkbox; use a plain target-state label only when the word pair
  has an obvious direction (开/关, 展开/收起). Keep label width stable (no reflow on toggle) and
  give interactive groups stable `data-*` hooks so probes do not click by copy text.
  **When a control does not fit, re-group the layout — never shrink copy to fit.** Labels are
  the requirement, width is the constraint (the same 2026-12-02 report: a draft compressed
  labels to two characters to keep one row; the user rejected it — a first-time user reads
  「标准/更多/精简/全显/省略/完整」 and learns nothing).
- **Buttons inside Lite's own popovers/dialogs use plain `.btn`** so the skin layer colors them
  with the user's theme; `btn-success`/`btn-warning`/`btn-danger` are fixed semantic colors and
  belong only where the semantics matter (destructive action). Upstream Mcmodder's `btn-success`
  is a fixed green — transplanting it verbatim leaves one odd green button in a themed row
  (2026-12-02 user report: 导入外链 + 应用; also unify a single row — 「五颜六色」).
- **A dialog that re-renders while the user drags a control must have fixed geometry**: give the
  preview stage a locked width/height and give the title a `min-height`; otherwise the popup
  reflows on every slider tick / batch step (2026-12-02 user report: 「整菜单拉伸再回位」).
  Batch operations get one stable progress state instead of swapping the per-item preview.
- **List panels need a visible bulk-select entry** (全选/取消全选) — Ctrl/Shift click exists in
  `ImageList` but is undiscoverable, and "delete one by one" is the report that follows
  (2026-12-02, 背景图池).
- **Selection follows platform semantics and has ONE visual state**: plain click = select
  exactly one (it must enter the selection set, not merely move a "current" pointer), Ctrl/⌘
  click = toggle that one without touching the others, Shift click = range from the last anchor
  (Ctrl click moves the anchor). Do **not** give "preview focus" and "selected" two different
  looks — no OS distinguishes them, and two looks make the same state read differently depending
  on how you got there (2026-12-02: over-designed border-vs-fill, user called it out). One style:
  border + **opaque** fill (base color + alpha gradient); a translucent fill lets the panel's
  backdrop texture show through and reads as a grid.
- **Do not put `.mcmodder-iconbg` (the transparency checker) on wallpaper previews/thumbnails**:
  it is a GIF-frame affordance, and on letterboxed 16:10 thumbnails or a full-width centred
  preview it paints checker bars everywhere (2026-12-02: 「整个页面图片全是网格底」). Remove the
  checker and let the image `object-fit: contain` — **never crop a wallpaper thumbnail**
  (`cover` cut the sides off and made the list unreadable; user rejected it the same day).
- **Alignment in a column is decided by design, not by text length**: text labels in a column go
  **left**-aligned (CJK labels differ by a glyph; right-aligning leaves a one-character hole at
  the left edge — 2026-12-02 report on 压缩面板), numbers/amounts go right-aligned (comparable
  digits). A label column keeps a fixed width and its value column shares one left edge; lock it
  with a probe (`getBoundingClientRect().left` deduped === 1), not with eyeballs.
- **Dialogs inside host pages build their own structure**: sections with a fixed spacing scale
  (8/14px, dividers only at real boundaries), headings 14px/600, descriptions 13px muted, and
  our own footer buttons — not swal's buttons, `<hr>`, or the site's `.title` class (their
  spacing is inherited from the host and reads as random). Avoid semantic container tags
  (`footer`/`header`/`nav`) in injected UI: the host CSS claims them (a `<footer>` footer picked
  up the site's white footer background, 2026-12-02). swal auto-focuses its cancel button when it
  is the only button, so a two-entry dialog must not rely on it (Enter closed the panel).
- Conventions live here (rules) and in HANDOFF.md (environment facts) — a rule recorded
  anywhere else is a rule nobody can find.

## Where to change what

- **Page-specific feature** -> new `Init` subclass in `src/init/` (`canRun()` = URL/DOM gate,
  `run()` = DOM work), registered in `src/loader/InitLoader.ts`. `src/main.ts` is the
  bootstrap — page logic lives in Init subclasses.
- **Eval-time early injection** (document-start level, bypasses InitLoader) -> leaf module
  following the `earlySplash.ts` / `CodeBrushInit.ts` pattern: only the `$` alias imported,
  host-side logic injected as page-context script text in `String.raw` (no backticks, no
  `${` in the content). Justification for bypassing InitLoader lives in each module's header.
- **SPA-like pages** (center, admin) -> sub-inits in `src/init/center/` / `src/init/admin/`
  dispatched by `MutationObserver`, following `CenterInit` / `AdminInit`. `AdminBaseInit`
  subclasses are matched by their `h1.title` and run on every navigation: repeatable
  rendering in `run()`, one-time listeners/timers in `firstRun()`.
- **bbs.mcmod.cn features** -> leaf modules installed from the `main.ts` bbs branch:
  the bbs domain never constructs `Mcmodder`/`InitLoader`/`ConfigRepository`, settings
  are read raw via `GM_getValue("mcmodderSettings")`, and a missing key means the panel
  default applies (gate with `!== false` semantics). Module body goes in `src/init/`
  with a header note explaining the bypass (precedent: `BbsImageAspectFix.ts`).
- **Editor behavior** -> `src/ueditor/`: `UEditor` (DOM unwrap, styles, table-wall
  normalization, dialog styling) and `AdvancedUEditor` (Markdown/HTML editors, stats,
  autolink, tools). `Mcmodder.editorLoad()` instantiates them; there is no `Init` subclass
  for the editor.
  - **Table-wall watchdog invariants** (`UEditor.init` / `scheduleBodySync`):
    `contentChange` and the body `MutationObserver` are "content really changed" signals →
    `scheduleBodySync(true)`; `selectionchange` and the 1.5 s watchdog → `scheduleBodySync()`
    (cheap, idempotent trailing-paragraph check only). `updateEditorStats()` serializes the
    whole body and forces layout — it stays off the cheap path.
  - `ensureTrailingParagraph()` returns whether it changed the DOM, is idempotent, and does
    not rebuild the trailing paragraph's `innerHTML` (UEditor bookmarks/caret live there):
    add a `<br>`, strip `nowrap` declarations, leave other nodes alone.
- **New setting** -> add the key to `Settings` (`src/types/types.d.ts`), add one declarative
  entry to the `settings` array in `src/loader/ConfigLoader.ts` (id, title, description, type,
  default, optional `visible`), and reuse the matching control in `src/vue/components/input/`.
  Add the reader in the same change. Place the entry by page/workflow domain (合成表
  features -> the 合成表 section, review-list items -> 后台管理), never by mechanism —
  mixed-domain sections defeat the panel hierarchy; sections render folded by default.
  Internal keys may live in `Settings` without a panel row (precedent: `markdownIt`,
  `lastRequestTime`) — they still need a reader.
- **Persisted state / context-bound helpers** -> `ConfigRepository` (`getSettings`/`setSettings`,
  reactive `getSettingsRef`/`get*WritableRef`, number-list variants, `*Profile` per uid,
  `*Class` per classID, keybinding matching, class-name maps, item-type lookups). Prefer it
  over raw `GM_*Value` calls for keys it covers.
- **Network requests** -> `WebFetchUtils`: call `mcmodder.web.createRequest(...)` (see
  Technical facts for what that layer carries).
- **Pure static helpers** -> `Utils`.
- **Reactive/storage-cached keys** -> register with `StorageBuffer.addCacheableItem` in
  `src/loader/StorageBufferLoader.ts`; global config-to-behavior watchers (night mode, page
  width) live in `Mcmodder.watchRef()`.
- **Scheduled tasks** -> `src/schedulerequest/` (only auto check-in remains). Add a
  `ScheduleRequestType` in `src/schedulerequest/types/` and register it in
  `src/loader/ScheduleRequestLoader.ts`.
- **JSON storage layer** -> `src/jsonframe/repository/` (`ItemRepository`: GM storage vs
  Dexie/IndexedDB, switched by the `itemRepository` setting under 数据存储). It feeds the
  auto-link local search in `src/vue/components/AutoLink.vue`.
- **Self-contained feature modules** -> own top-level `src/<name>/` directory with
  its own storage, decision logic and its own test surface: either a `__logic-test.cjs`
  runnable with plain node, or a `scripts/logic-tests/<name>.ts` suite importing the real
  source through the GM memory stub (`npx tsx --tsconfig tsconfig.test.json …`; the stub's
  `GM_getValue`/`GM_setValue` are a real in-memory store now — `background-repository.ts` /
  `background-pool.ts` are the exemplars).
  Host-DOM rewriting / host-element restyling breaks that contract — the coupling is what
  killed TabEditInit (PROJECT-HISTORY 2026-11-21). Cross-domain data goes through GM storage —
  IndexedDB is origin-isolated. (Exemplar: `src/background/`.)
- **Vue components** -> not an SPA: mount ad hoc into host DOM nodes with
  `createApp(Component, { parent: mcmodder })`; components take a `parent: Mcmodder` prop.
- **Plain-DOM widgets** -> `src/widget/*` (`MainText`, draggable/compare frames,
  `Swiper`, `TimerUtils`). **Editable tables** -> `src/table/*`, command/undo pattern
  (`Command` + `src/table/command/`). **Field indexes** -> `src/fieldindex/`.
- **Popovers** -> `src/widget/popover/`: `PopoverController.ts` is the type-agnostic
  machinery, `InputListPopoverController.ts` is the remaining singleton subclass. Vue side
  shared through `src/vue/composables/usePopoverHost.ts`. Popover.vue positions itself
  with `position: absolute` + document coords (`Utils.getAbsolutePos`) — the offset
  parent must be `body`: controllers mount into `createPopoverContainer()`, Vue hosts
  wrap in `<Teleport to="body">`; in-tree mounting lets positioned ancestors (`.center`
  and friends are all `position:relative`) reinterpret the coordinates into a constant
  offset.
- **Global CSS** -> `src/css/*.css`, collected by `src/loader/StyleLoader.ts` into the
  `--mcmodder-*` palette plus one injected `<style>`. Component CSS is auto-collected by the
  `cssSideEffects` hook into `<style data-mcmodder-vue-css>`. UEditor dialog iframes get the
  same `parent.css` injected after their `<html>` is tagged with the
  `mcmodder-ueditor-dialog` marker class; dialog-specific rules live in `base.css` scoped by
  that class.
- **`bbs.css` is not in `StyleLoader`.** It is imported raw by `src/main.ts` and injected only
  when `initBbsDarkMode()` runs (bbs domain + `bbsNightMode` on). Rules in it never apply on
  the main site — night rules for main-site DOM belong in `base.css`.

## Key files

- `src/main.ts` — `document-start` bootstrap: anti-flash overlay, `bbs.mcmod.cn` night mode,
  waits for host jQuery, then constructs `Mcmodder`.
- `src/init/CodeBrushInit.ts` — eval-time leaf module (see "Eval-time early injection"):
  code-highlight registration / preview bridge / language self-detection.
- `src/Mcmodder.ts` — composition root: services, `InitLoader`, `StyleLoader`, `main()`.
- `src/loader/*` — `ConfigLoader`, `StyleLoader`, `StorageBufferLoader`,
  `ScheduleRequestLoader`, `MenuCommandLoader`, `InitLoader`.
- `src/config/` — `ConfigUtils` (option registration) and `ConfigRepository` (typed GM-storage
  facade plus context-bound helpers: keybinding matching, class-name maps, item-type lookups).
- `src/WebFetchUtils.ts` — stateful network layer, constructed once as `Mcmodder.web`.
- `src/StorageBuffer.ts` — GM key -> Vue `shallowRef` cache with cross-tab sync via
  `GM_addValueChangeListener`.
- `src/types/types.d.ts` — global types: `AppStorage`, `Settings`, `Profile`, `Class`, `Item`,
  table types; `src/types/props.d.ts` / `emits.d.ts` hold component contracts.
- `src/Values.ts` — constants: hostname, asset URLs, menu commands, defaults.
- `src/editrule/` — item/class/tab edit rules used by the editor init flow.

## Versioning and release

- Bump `version` in both `package.json` and `vite.config.ts` (userscript metadata) together.
- Add a `## [x.y.z] - YYYY-MM-DD` section to `CHANGELOG.md` for the version being released
  (the section title must match `package.json` exactly); the release job extracts that
  section into the GitHub release notes — a mismatched title means empty notes.
- CI (`.github/workflows/build.yaml`): push triggers only when code/build paths change
  (docs-only pushes skip CI entirely) and runs **build only** (verify + vue-tsc + vite —
  deterministic, zero false red). Both smokes run only as the weekly cron sentry
  (Mon 05:00 UTC+8) and via manual `workflow_dispatch`. Publishing is restricted to `main`
  **push events** and waits for build only — behavioral verification happens pre-release
  via local `npm run check` (2026-11-28 ruling: smokes never caught a real regression,
  only false reds). The tag is created at the pushed commit (`--target`), and
  `release.cjs` refuses to publish unless the first `## [...]` heading in `CHANGELOG.md`
  equals `package.json`'s version. `npm run pack` enforces the same check.
- The literal `[release]` anywhere in a push's head commit message triggers the release job.
  Later commits touching a released version avoid that literal — `release.cjs` skips when
  the tag already exists, but keeping it out of messages keeps CI history clean.
