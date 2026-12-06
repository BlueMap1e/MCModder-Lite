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
- **Outward submission, wiki forms / 词条提交** (2026-12-02 ruling, replaces the
  2026-11-30 blanket ban): allowed with a short, readable summary — what changed in one
  or two plain sentences, no boilerplate, no process narrative. 「看不懂（细节）」「你定」
  or an explicit go-ahead counts as authorization; when the submission is uncertain or
  risky (irreversible, involves other people, wide public visibility) hold it and say
  why. Probes still fill only, never submit.
- **Upstream PRs / issues are never auto-submitted** (2026-12-06 ruling, after PR #145;
  tightens the 2026-12-02 ruling and restates T0-3): the agent may prepare a fix branch,
  the diff, and a draft title/body — then MUST stop and present all three, plus what was
  and was not verified (harness ≠ 真机), for review. Push, PR, issue and comment happen
  only on the user's explicit per-action go-ahead; 「帮他们修了」「顺手修」 authorize the
  fix draft, never the submission, and 「你定」 never covers the upstream direction.
  PR drafts follow the user's format (`docs/pr-template.md`: 问题 / 原因 / 修复 / 验证 /
  备注；标题 `fix: …` — the user's finalized version wins). The follow-up queue on an
  open upstream PR (maintainer replies, CI, merge decisions) runs through the same gate
  and is passive: report when encountered or asked, zero proactive polling. The logged-in `gh` CLI is the user's identity: every act
  through it on upstream-facing repos (fork pushes included) is an outward act. This
  gate outranks the 「timidity is a failure mode」 speed default. The principle
  underneath (user's framing, 2026-12-06): technical tinkering is cheap — the user's
  own repos are free-tinker zones; what stays rare is anything that puts the user in
  front of other people to explain or take responsibility for agent work. When in
  doubt whether an act belongs to that class, treat it as belonging.
- Do not touch anything the user has frozen; when frozen, wait for the trigger.

A trimmed hard fork of [Mcmodder](https://github.com/Charcoal-Black/Mcmodder) (AGPL-3.0).
Removed modules (attitudes/Supabase, GIF editor, ECharts dashboards, achievements, GTCEu,
structure editor, entertainment extras) stay removed unless the user explicitly asks.
**JSON 导入辅助 / 请求队列族是例外**：它们在 2026-11-28 ~ 12-02 被重做并从零重建（见
HANDOFF §二 与 `..\archive\JSON-GUI-SPEC.md`），不是死代码，别按旧清单删掉。
Campaign histories, closed campaigns and post-mortems live in `..\PROJECT-HISTORY.md`
(next to HANDOFF.md; the root docs — HANDOFF/TODO/PROJECT-HISTORY — are versioned in the
private `BlueMap1e/MCModder-Notes` repo, commit + push after substantive edits).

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
4. **No issue references (`#N`) anywhere in a commit message — subject AND body both
   count** (owner/repo#N or a bare `#N`, which in a PR branch resolves against the base
   repo). GitHub posts a permanent `referenced` event per pushed generation; force push
   does not retract it, and every re-push generation posts a fresh one (2026-12-06
   incident: two permanent entries on upstream #144 from 「issue #144 报告的形态」 in a
   commit **body** — a clean subject is not compliance). Write 「上游 issue N」 in prose.
   Before any upstream-facing push: `git log --format=%B <commits> | grep -E '#[0-9]'`
   must be empty. Never re-amend to "clean" an already-pushed reference — that pushes
   another generation and adds another permanent entry. Upstream-facing pushes go ONLY
   from the clones that carry the pre-push T0-4 gate (currently the `Mcmodder` reference
   clone's hook and this repo's husky pre-push); a bare clone has no tripwire. A
   server-side commit-message ruleset was probed on 2026-12-06 and is unavailable on a
   free-plan fork (all pattern rules 422 "Invalid rule" while non-pattern rules create
   fine) — the exact ready-made JSON is archived in PROJECT-HISTORY for the day a paid
   plan exists.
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
npm run check:docs  # doc fact check: version triple, doc paths/hashes, HANDOFF+KB probe list vs e2e (read-only; warnings don't fail)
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
  agent-side manual surfaces (editor dialogs, night mode, BBS) are listed in the Notes
  repo's `KB.md` §三. The logged-in E2E harness is **not** committed (lives outside the repo) and its GM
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
- `canRun()` alone never proves a file dead — pair it with a zero-reference check before
  declaring anything dead (2026-12-06: the `ItemTabInit` empty shell — `run()` fully
  commented, yet instantiated by `ItemPageInit` / `OredictPageInit` — was removed).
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
  Version bumps and release timing stay the user's call.
- **Settings discipline**: every panel key is read by code (dead toggles were a known
  regression); new user-visible features default ON but are killable; bug fixes, startup
  plumbing and security pipelines may be unswitched — a tweak too small for a key gets a
  "deliberately unswitched" comment. **Descriptions must not restate the default**: the panel
  appends `（默认：…）` for every non-`dropdownMenu` type, and the `settings-contract` logic
  test rejects a trailing 默认开/关.
- **A setting gates its entire behavior surface — CSS included.** Rules that restyle
  site-native DOM for a gated feature are scoped under a marker class that the feature's
  `run()` adds to `<html>`; prefer styling the feature's own namespaced DOM (`.mcmodder-*`).
  `mcmodderUI.css` is the legacy skin layer (gated by `mcmodderUISkin`, default on; contains
  no night rules).
- `eslint.config.ts` exemptions are closed lists — new files don't get added to silence
  code.
- Refactoring is allowed when the task calls for it; keep the diff explainable by the task.
- **Unreachable surfaces** (admin.mcmod.cn and anything the user's account cannot reach):
  maintain them the ordinary way — the bar is 「能跑通」(static gates pass: vue-tsc / build /
  logic tests, structurally faithful to upstream); real-page verification stays impossible,
  never claim it. Port upstream changes in these areas by direct imitation (照猫画虎)；
  fix rather than mirror where upstream itself is known-buggy. A genuinely dangerous
  change — silent breakage no one could observe, or leakage into shared startup paths /
  reachable pages (AdminInit constructs its sub-Inits on every mcmod.cn page) — gets
  shelved with a one-line note (TODO §四) instead (2026-12-06 ruling).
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
  or removable under an opt-in gate** — they are content, not workflow; the red lines
  protect functional controls, not text.
- **Guidance that can change submission correctness is not decoration.** A compact mode may
  move a host hint into the host's own help surface (or collapse it behind one clear link),
  never drop it; and host copy stays host copy — don't re-style a site hint as a Lite control
  (2026-12-03: 合成表 GUI 注意事项 was hidden by the compact layout, then re-hosted in 编辑帮助
  as a plain expandable link after the user called the in-form widget a foreign object).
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
  (uBO collision fix), not the raw config id — components deriving identity from `props.id`
  with strict equality silently misroute (background pool's day/night routing shipped every
  upload into the day slot, f738acc). Derive with `includes` or take an explicit raw-id prop.
- **Night-mode icon fixes on bbs use CSS mask + inline data-URI SVG** (no FontAwesome sheet
  there; GIF/PNG sprites are 1-bit hard transparency): `::before` with
  `mask: url("data:image/svg+xml;utf8,...") center / contain no-repeat` +
  `background-color: currentColor`, hand-drawn SVGs on a unified bounding box. Avoid flex
  on containers that also hold non-item children.
- **Toolbar/control wording names the action or the target mode, never the current state.**
  Two named modes → segmented control (`[ 标准 │ 更多 ]`, both visible, active filled,
  `aria-pressed`); on/off → stable-label checkbox; a plain target-state label only where the
  pair has an obvious direction (开/关, 展开/收起). Keep label width stable and give interactive
  groups `data-*` hooks so probes don't click by copy text. **Never shrink copy to fit — re-group
  the layout**; labels are the requirement, width is the constraint (2026-12-02: three adjacent
  toggles used three conventions, one `title` contradicting its own label; a draft compressed
  six labels to two characters and the user rejected it).
- **Buttons inside Lite's own popovers/dialogs use plain `.btn`** so the skin layer themes
  them; `btn-success`/`btn-warning`/`btn-danger` are fixed semantic colors and belong only
  where the semantics matter (destructive action). Upstream's fixed green leaves one odd
  button in a themed row (2026-12-02: 导入外链 + 应用).
- **A dialog that re-renders while the user drags a control needs fixed geometry** — lock the
  preview stage's width/height and give the title a `min-height`, or the popup reflows on
  every slider tick / batch step (2026-12-02: 「整菜单拉伸再回位」). Batch operations get one
  stable progress state, not a swapped per-item preview.
- **List panels need a visible bulk-select entry** (全选/取消全选): Ctrl/Shift click in
  `ImageList` is undiscoverable, and "delete one by one" is the report that follows
  (2026-12-02, 背景图池).
- **Selection follows platform semantics and has ONE visual state**: plain click = select
  exactly one; Ctrl/⌘ click = toggle that one; Shift click = range from the last anchor
  (Ctrl moves the anchor). Do not give "preview focus" and "selected" two looks — no OS
  distinguishes them (2026-12-02: over-designed border-vs-fill). One style: border +
  **opaque** fill; a translucent fill lets the panel backdrop show through and reads as a grid.
- **No `.mcmodder-iconbg` (transparency checker) on wallpaper previews/thumbnails** — it is a
  GIF-frame affordance and paints checker bars across letterboxed previews (2026-12-02:
  「整个页面图片全是网格底」). Let the image `object-fit: contain`; **never crop a wallpaper
  thumbnail** (`cover` cut the sides off and the user rejected it the same day).
- **Column alignment is decided by design, not text length**: text labels left-aligned (CJK
  labels differ by a glyph; right-aligning leaves a one-character hole — 2026-12-02 压缩面板),
  numbers/amounts right-aligned. A label column keeps a fixed width and its value column shares
  one left edge; lock it with a probe (`getBoundingClientRect().left` deduped === 1), not eyes.
- **Dialogs inside host pages build their own structure**: fixed spacing scale (8/14px, dividers
  only at real boundaries), headings 14px/600, descriptions 13px muted, our own footer buttons —
  not swal's buttons, `<hr>`, or the site's `.title` class (their spacing reads as random).
  Avoid `footer`/`header`/`nav` in injected UI: the host CSS claims them. swal auto-focuses its
  only button, so a two-entry dialog must not rely on Enter.
- Conventions live here (rules); live state in the Notes repo's `HANDOFF.md`; stable
  knowledge (environment / verification / site anatomy / methods) in the Notes repo's
  `KB.md` — a rule recorded anywhere else is a rule nobody can find.

## Where to change what

- **Page-specific feature** -> new `Init` subclass in `src/init/` (`canRun()` = URL/DOM gate,
  `run()` = DOM work), registered in `src/loader/InitLoader.ts`. `src/main.ts` is the bootstrap.
- **Eval-time early injection** (document-start, bypasses InitLoader) -> leaf module like
  `earlySplash.ts` / `CodeBrushInit.ts`: only the `$` alias imported, host-side logic injected
  as page-context script text in `String.raw` (no backticks, no `${`); justify the bypass in
  the module header.
- **SPA-like pages** (center, admin) -> sub-inits in `src/init/center/` / `src/init/admin/`
  dispatched by `MutationObserver` (`CenterInit` / `AdminInit`). `AdminBaseInit` subclasses
  match their `h1.title` and run on every navigation: repeatable rendering in `run()`,
  one-time listeners/timers in `firstRun()`.
- **bbs.mcmod.cn features** -> leaf modules installed from the `main.ts` bbs branch (the domain
  never constructs `Mcmodder`/`InitLoader`/`ConfigRepository`; settings read raw via
  `GM_getValue("mcmodderSettings")`, missing key = panel default, gate with `!== false`).
  Precedent: `BbsImageAspectFix.ts`.
- **Editor behavior** -> `src/ueditor/`: `UEditor` (DOM unwrap, styles, table-wall
  normalization, dialog styling) and `AdvancedUEditor` (Markdown/HTML, stats, autolink, tools);
  `Mcmodder.editorLoad()` instantiates them, no `Init` subclass.
  - Watchdog invariants: `contentChange` + body `MutationObserver` = real changes →
    `scheduleBodySync(true)`; `selectionchange` + 1.5 s watchdog → `scheduleBodySync()` (cheap
    trailing-paragraph check). `updateEditorStats()` serializes the body — never on that path.
  - `ensureTrailingParagraph()` returns whether it changed the DOM, is idempotent, and never
    rebuilds the trailing paragraph's `innerHTML` (UEditor bookmarks live there).
- **New setting** -> key in `Settings` (`src/types/types.d.ts`) + one declarative entry in
  `ConfigLoader.settings` (id/title/description/type/default/`visible`) plus the matching
  control and its reader, all in one change. Place by page/workflow domain (合成表 feature ->
  合成表 section), never by mechanism; sections render folded. Internal keys may skip the panel
  row (`markdownIt`, `lastRequestTime`) but still need a reader.
- **Persisted state / context-bound helpers** -> `ConfigRepository` (`getSettings`/`setSettings`,
  `getSettingsRef`/`get*WritableRef`, number-list variants, `*Profile`/`*Class`, keybinding
  matching, class-name maps, item-type lookups) over raw `GM_*Value`.
- **Network requests** -> `WebFetchUtils`: `mcmodder.web.createRequest(...)` (see Technical facts).
- **Pure static helpers** -> `Utils`.
- **Reactive/storage-cached keys** -> `StorageBuffer.addCacheableItem` in
  `src/loader/StorageBufferLoader.ts`; global config-to-behavior watchers in `Mcmodder.watchRef()`.
- **Scheduled tasks** -> `src/schedulerequest/` (only auto check-in remains): a
  `ScheduleRequestType` in `src/schedulerequest/types/` registered in `ScheduleRequestLoader`.
- **JSON storage layer** -> `src/jsonframe/repository/` (`ItemRepository`: GM storage vs
  Dexie/IndexedDB, switched by `itemRepository` under 数据存储); feeds AutoLink local search.
- **Self-contained feature modules** -> own `src/<name>/` with its own storage, decision logic
  and test surface (`scripts/logic-tests/<name>.ts` via the GM memory stub, or a plain-node
  `.cjs` sibling there — `background-rotation.cjs` is the plain-node example; `src/` itself
  stays test-free). Host-DOM rewriting breaks that
  contract (TabEditInit, PROJECT-HISTORY 2026-11-21); cross-domain data goes through GM storage
  (IndexedDB is origin-isolated).
- **Vue components** -> not an SPA: mount ad hoc into host DOM with
  `createApp(Component, { parent: mcmodder })`.
- **Plain-DOM widgets** -> `src/widget/*`; **editable tables** -> `src/table/*` (command/undo);
  **field indexes** -> `src/fieldindex/`.
- **Popovers** -> `src/widget/popover/` (`PopoverController.ts` is the machinery,
  `InputListPopoverController.ts` the remaining subclass); Vue hosts share
  `usePopoverHost.ts`. Positioning uses document coords, so the offset parent must be `body`
  (controllers mount into `createPopoverContainer()`, hosts wrap in `<Teleport to="body">`) —
  `.center` and friends are `position:relative` and would reinterpret the coordinates.
- **Global CSS** -> `src/css/*.css` collected by `StyleLoader` into the `--mcmodder-*` palette
  plus one `<style>`; component CSS auto-collected by `cssSideEffects` into
  `<style data-mcmodder-vue-css>`. UEditor dialog iframes get `parent.css` once their `<html>`
  carries `mcmodder-ueditor-dialog`; dialog rules live in `base.css` scoped by it.
- **`bbs.css` is not in `StyleLoader`** — imported raw by `src/main.ts` and injected only when
  `initBbsDarkMode()` runs (bbs domain + `bbsNightMode` on); its rules never apply on the main
  site, so main-site night rules belong in `base.css`.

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
