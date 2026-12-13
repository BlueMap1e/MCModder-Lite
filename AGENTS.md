**Language: English by default** — it is what agents read, and it keeps the mixed
code/identifier/path text unambiguous. Chinese is fine where the text quotes site/UI copy;
keep code identifiers and paths verbatim.

# MCModder-Lite agent notes

**Objective function — read this first.**

**The user's requirement is the goal. Everything below is defaults, facts and guardrails.**

- When a default conflicts with the requirement, execute the requirement and state the
  deviation in the deliverable. **Never silently downscale a requirement** — either
  implement it, or come back with the tradeoff and let the user decide.
- If the instruction rests on a wrong premise or is too vague to act on, say so and ask —
  never guess what an ambiguous prompt "really" meant (2026-12-07 用户口径).
- Drafts are cheap: settle the target composition before implementing (layout work: the
  user's real viewport + grep the site CSS constraints), then build + on/off screenshot +
  show. **Commits happen at approval, not later**: when the user signs off, commit in
  that turn and report the hash; accepted work is never left uncommitted. Full gates run
  once, after the user signs off, before a release.
  Breaking a draft and fixing it in the next screenshot round is the expected loop, not
  a violation.
- Timidity is a failure mode. Moving fast on the requirement outranks procedural caution;
  the defaults below exist to prevent _released_ damage, not to slow down drafts.
- **Do not expand scope.** Do what the user named, nothing more. Every delivery classifies its
  changes into 「你要求的 / 规格里我替你定的 / 我顺手加的」; the third category is not done
  without asking first (先例 = PROJECT-HISTORY 2026-12-02「两次未授权改动与回退」).
  A specification the user approved covers what it says — not "obvious improvements" around it.
- **Never claim an action without doing and verifying it.** "Rewrote the document" means the
  file's mtime/lines changed and you can show it; "fixed and verified" means a command or probe
  output exists in that turn (先例 = PROJECT-HISTORY 2026-12-02「两次未授权改动与回退」).
- **Outward submission, wiki forms / 词条提交** (2026-12-02 裁定): allowed with a short, readable summary — what changed in one
  or two plain sentences, no boilerplate, no process narrative. Authorization = the
  user's explicit go-ahead; hold and ask when a prompt's reach is unclear, and hold with
  the reason stated when the submission is uncertain or risky (irreversible, involves
  other people, wide public visibility). Probes still fill only, never submit.
- **Upstream PRs / issues are never auto-submitted** (2026-12-06 裁定): the agent may
  prepare a fix branch, the diff, and a draft title/body — then MUST stop and present all
  three, plus what was and was not verified (harness ≠ 真机), for review. Push, PR, issue
  and comment happen only on the user's explicit per-action go-ahead; casual fix-it or
  convenience phrasing authorizes the fix draft only, never the submission, and blanket
  delegated judgment never covers the upstream direction — when in doubt, stop and ask.
  PR drafts follow `docs/pr-template.md` (the file is the format; the
  user's finalized version wins). Follow-ups on an open upstream PR go through the same
  gate, passive: report when encountered or asked, zero proactive polling. The logged-in
  `gh` CLI is the user's identity: every act through it on upstream-facing repos (fork
  pushes included) is an outward act, and this gate outranks the 「timidity is a failure
  mode」 speed default. The principle (user's framing): own repos are free-tinker zones;
  what stays rare is anything that puts the user in front of other people to explain or
  take responsibility for agent work — when in doubt, treat it as belonging.
- Do not touch anything the user has frozen; when frozen, wait for the trigger.

A trimmed hard fork of [Mcmodder](https://github.com/Charcoal-Black/Mcmodder) (AGPL-3.0).
Removed modules (attitudes/Supabase, GIF editor, ECharts dashboards, achievements, GTCEu,
structure editor, entertainment extras) stay removed unless the user explicitly asks.
**JSON 导入辅助 / 请求队列族是例外**：2026-11-28 ~ 12-02 重做从零重建（工作知识 =
`..\KB.md` §四；规格 = `..\archive\JSON-GUI-SPEC.md`），不是死代码，别按旧清单删掉。
Campaign histories, closed campaigns and post-mortems live in `..\PROJECT-HISTORY.md`
(the root docs — HANDOFF / TODO / KB / PROJECT-HISTORY — are versioned in the private
`BlueMap1e/MCModder-Notes` repo; commit + push after substantive edits).

## T0 — hard red lines (never violate; everything else is a default)

1. **Injection safety**: host-page content, remote responses and user JSON are untrusted.
   Never build HTML from them (text nodes / `setAttribute`; `Utils.escapeHTML` at the final
   sink). Validate URLs with `Utils.safeURL` before writing `href`/`src`.
2. **Identity**: never change the userscript `namespace`
   (`https://github.com/BlueMap1e/MCModder-Lite`) — it orphans every install's settings.
3. **Upstream boundary**: `Charcoal-Black/Mcmodder` is a reference and a PR target, not a
   merge source — never merge it into `main` (no `git merge upstream/*`; port by hand).
   The upstream channel is live and productive, so a bug
   shared by both sides may be fixed on a branch cut from `upstream/dev` and offered
   upstream. Nothing lands in upstream space (push / PR / issue / comment) without the
   user's explicit instruction. One topic per branch, only where the upstream counterpart
   is structurally identical — never a Lite-only feature, a module removal, or a
   branding/doc change.
4. **No issue references (`#N`) anywhere in a commit message — subject AND body both
   count** (`owner/repo#N`, a bare `#N` that resolves against the base repo, and a full
   `github.com/.../issues|pull/N` URL). Every pushed generation posts a permanent
   `referenced` event — force push does not retract it and every re-push posts a fresh
   one, so a clean subject is not compliance (先例 = 上游 #144，PROJECT-HISTORY 2026-12-06
   勘误条目). Write 「上游 issue N」 in prose. Hex colour literals are fine (`#99aabb`,
   `#fff`); a pure-digit one (`#333`) is indistinguishable from a bare number — write
   「color 333」. Never re-amend to "clean" a pushed reference (another generation =
   another entry). Push only from clones carrying the T0-4 mechanical gate (scan =
   `gate/lib.sh`, fixtures = `gate/t04-fixtures.sh`; current shape: HANDOFF §一; a bare
   clone has no tripwire).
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
  declaring anything dead (先例 = `ItemTabInit` 空壳，PROJECT-HISTORY 2026-12-06).
- Editor globals / UEditor DOM may be absent on 404 or restricted pages — guard `editor`,
  wrap `init()` in try/catch, skip rather than throw.
- Changing a setting's `value:` default only affects users who never toggled it — persisted
  settings win. Forcing everyone over needs a one-off migration.
- The cycle gate (`scripts/check-cycles.mjs`, verify's 4th step): a cycle is benign iff at
  least one edge is a pure `import type`; all-value-import cycles fail the gate.
- The shipped bundle is ~1.84 MB; `?raw` CSS is comment/whitespace-stripped at build by the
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
- `pangu` must stay out of the bundle: it is evaluated inside the content iframe, and a
  bundled module silently spaces the wrong document (机理 = KB.md §五).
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
  regression); new user-visible features default ON but are killable (a workbench that adds
  a permanent surface may default OFF by the user's call, with a clear first-run entry);
  bug fixes, startup
  plumbing and security pipelines may be unswitched — a tweak too small for a key gets a
  "deliberately unswitched" comment. **Descriptions must not restate the default**: the panel
  appends `（默认：…）` for every non-`dropdownMenu` type, and the `settings-contract` logic
  test rejects a trailing 默认开/关.
- **A setting gates its entire behavior surface — CSS included.** Rules that restyle
  site-native DOM for a gated feature are scoped under a marker class that the feature's
  `run()` adds to `<html>`; prefer styling the feature's own namespaced DOM (`.mcmodder-*`).
  **`mcmodderUIBase.css` (always on: functional UI / night-theme / bearing geometry / A-fix) +
  `mcmodderUIDecor.css` (day decoration, gated by `mcmodderUISkin`, default on; no night rules —
  night comes from the A-var palette) since 2026-12-10**; skin off = A-only, not "site native".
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
  screenshots of every affected page (`base.css` family / `mcmodderUIBase` + `mcmodderUIDecor` /
  `bbs.css` are the big legacy-override sheets; they have broken night mode before. `base.css` was split into
  six ownership files on 2026-12-09; `mcmodderUI` into Base/Decor on 2026-12-10 — see the Global CSS bullet).
- **Global CSS rules are page-density multipliers** — a rule touching element classes
  (`.btn`, `.form-control`, `.col-lg-6`, bare `input`) fires on EVERY page. Enumerate the
  page types a rule touches; single-page exemptions use compound selectors with a comment
  naming the page. Layout flips go through the draft-screenshot loop, which surfaces
  night-mode fallout before release.
- **CSS splits follow selector ownership, not file relocation** (2026-12-08 restart; read
  `archive/MCModderUI-SPLIT-2026-12-04` + KB §四 first; plan = TODO §三). `base.css` family
  done 2026-12-09 (six files, order fixed in `StyleLoader`); `mcmodderUI` split done 2026-12-10
  (`mcmodderUIBase` always on / `mcmodderUIDecor` gated; skin off = A-only); remaining = SPLIT 26
  member splits + B-layer decision + DEAD? 23 deletion (deferred Phase 1). Preserve
  `StyleLoader` injection order and cascade; no bulk deletes; verify day/night and
  `mcmodderUISkin` on/off for every affected page.
- **Informational text walls on site pages (banners, notes, usage hints) are condensable
  or removable under an opt-in gate** — they are content, not workflow; the red lines
  protect functional controls, not text.
- **Guidance that can change submission correctness is not decoration.** A compact mode may
  move a host hint into the host's own help surface (or collapse it behind one clear link),
  never drop it; and host copy stays host copy — don't re-style a site hint as a Lite
  control (先例 = 合成表 GUI 注意事项，PROJECT-HISTORY 2026-12-03).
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
- `uploadFileButton` off by default (undocumented UEditor endpoints `uploadfile`/`listfile`;
  失效风险与保留裁定 = KB.md §四); `Values.ueditorFileAccept` lists every extension the
  description promises.
- ConfigInteractor passes input components the **`mcmodder-setting-` prefixed DOM id**
  (uBO collision fix), not the raw config id — components deriving identity from `props.id`
  with strict equality silently misroute (先例 = 背景图池昼夜路由错投，`f738acc`).
  Derive with `includes` or take an explicit raw-id prop.
- **Night-mode icon fixes on bbs use CSS mask + inline data-URI SVG, never sprite sheets**
  (no FontAwesome sheet there; GIF/PNG sprites are 1-bit hard transparency) — hand-drawn-SVG
  method = KB.md §五.
- **Toolbar/control wording names the action or the target mode, never the current state.**
  Two named modes → segmented control (both visible, active filled, `aria-pressed`); on/off →
  stable-label checkbox; plain target-state label only for pairs with an obvious direction
  (开/关, 展开/收起). Stable label width; `data-*` hooks on interactive groups (probes never
  click by copy text); **never shrink copy to fit — re-group the layout**: labels are the
  requirement, width is the constraint (先例 = PROJECT-HISTORY 2026-12-02「五轮真机 UI 修」).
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
  exactly one, Ctrl/⌘ = toggle that one, Shift = range from the last anchor (Ctrl moves it).
  No "preview focus" vs "selected" two looks — no OS distinguishes them; one style: border +
  **opaque** fill, translucent reads as a grid against the panel backdrop (先例 =
  PROJECT-HISTORY 2026-12-02).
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
  `Mcmodder.editorLoad()` instantiates them, no `Init` subclass; item/class/tab edit rules
  live in `src/editrule/`.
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
- **Pure static helpers** -> `Utils`. **Constants** (hostname, asset URLs, menu commands,
  defaults) -> `src/Values.ts`.
- **Reactive/storage-cached keys** -> `StorageBuffer.addCacheableItem` in
  `src/loader/StorageBufferLoader.ts` (GM key -> Vue `shallowRef` cache, cross-tab sync via
  `GM_addValueChangeListener`); global config-to-behavior watchers in `Mcmodder.watchRef()`.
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
  carries `mcmodder-ueditor-dialog`; dialog rules live in `base-features.css` scoped by it.
  **`base.css` is a six-file family since 2026-12-09** (Phase 2), stitched in this fixed order:
  `base.css` (SPLIT/DEAD 余量) → `base-night.css` (html.dark) → `base-lite.css` (.mcmodder-*)
  → `base-features.css` (marker) → `base-shared.css` (palette colors) → `base-decor.css`
  (site geometry candidates). **Landing rule for new style**: own DOM -> base-lite; night fix
  -> base-night; marker -> base-features; palette -> base-shared; unsure -> base.css 余量 with a
  "待归位" note. **Do not reorder without running the phase2 gates** (flipped-pairs →
  swap-diff → pixel A/B; e2e `phase2/`, KB §二).
  **`mcmodderUIBase.css` + `mcmodderUIDecor.css` since 2026-12-10** (Phase 3): Base is always
  injected after `base`; Decor only when `mcmodderUISkin` is on. Landing: Lite UI / night-theme /
  bearing geometry / A-fix -> UIBase; site day decoration -> UIDecor (skin-gated). **Skin off =
  A-only** (not "site native"). Do not reorder the UI pair without the phase3 gates
  (flipped-pairs → swap-diff → pixel A/B; e2e `phase3/`, KB §二).
  **quiet 界面语言（2026-12-13 起；设置页已落地）**：page-scoped rules go into the page's own
  component `<style>` (component CSS is globally injected, so selectors still apply);
  `base-lite` only holds cross-page primitives (buttons / fields / focus / popover / slider).
  The settings page scope is `#center-setting-frame` (site DOM). Rules = KB §三「quiet 界面语言」;
  order / acceptance / open decisions = `UI-QUIET-ROADMAP.md` (Notes repo). Overlays (popover)
  are teleported to `body` — they must be listed explicitly in the `:is(...)` scope list.
- **`bbs.css` is not in `StyleLoader`** — imported raw by `src/main.ts` and injected only when
  `initBbsDarkMode()` runs (bbs domain + `bbsNightMode` on); its rules never apply on the main
  site, so main-site night rules belong in `base-night.css` (main-site night layer; `bbs.css` stays bbs-only).

## Commit messages

- `type(scope): subject` — one line, display width ≤ 50 cols (CJK counts 2, ≈25 汉字), no
  trailing period; blank line, then a body only when there is why/evidence worth keeping
  (short bullets, ≤72 cols each). `git log --oneline` must stay a scannable index.
- Subject names the change; the body carries what the diff can't say: 背景 (user report /
  trigger), rejected alternatives (one line each), mechanism, 验证 evidence. Long-form
  narrative (mechanism essays, decision history) belongs in the Notes repo (HANDOFF /
  PROJECT-HISTORY / KB) — a commit message must not duplicate it.
- One topic per commit — do not bundle unrelated fixes into one commit.
- Enforcement lives in `.husky/commit-msg`: subject-width gate (merge / fixup! / squash! /
  Revert pass through) after the existing T0-4 scan; the no-`#N` rule is the T0-4 gate's
  job — don't re-check it. `--no-verify` is the deliberate bypass (post-commit warns
  loudly but does not freeze — 2026-12-09 ruling: dirty commits are caught by the
  pre-push full unpushed scan instead). Local hooks only — GitHub web merges bypass
  them, pre-push is the last local gate.
- Forward-only: existing essay-subject commits stay as they are; never rewrite pushed
  history (T0-4 rationale applies to any amend/rebase of pushed commits).
- **Gemini co-author attribution**: when Gemini substantively participates in the change,
  append `Co-authored-by: Gemini <noreply@google.com>` as a trailer at the end of the
  commit body (preceded by a blank line). Skip for other models or commits where the
  agent did not substantively author/edit the change.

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
