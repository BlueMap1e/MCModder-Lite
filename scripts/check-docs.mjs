#!/usr/bin/env node
/**
 * 文档体检（`npm run check:docs`）：把仓库外活档（HANDOFF/TODO/PROJECT-HISTORY）
 * 与仓库、e2e 资产、版本的**可核对事实**对齐一遍。
 *
 * 为什么不在 verify / CI 里：三份活档不在 git 仓库，CI 的 checkout 里没有它们；
 * 本脚本在仓库外运行，缺失时自动跳过相关检查（版本与 docs/ 孤儿检查照跑）。
 *
 * 检查项：
 *  1. 版本三件套：package.json / vite.config.ts 元数据 / CHANGELOG 首节；
 *     dist 存在时顺带核对 @version（构建可能落后，只警告）。
 *  2. 文档里的绝对路径是否存在（HANDOFF/TODO 硬失败，PROJECT-HISTORY 只警告）。
 *  3. AGENTS/HANDOFF 里提到的仓库相对路径是否存在。
 *  4. 文档里的 7 位 commit 短哈希能否在 Lite / 上游克隆 / 活档仓库里解析。
 *  5. HANDOFF 在册的探针脚本是否还在 e2e 工作区，以及在 e2e 仓的提交态
 *     （未入库 / 有未提交改动 → 警告；e2e 于 2026-12-06 起为白名单制本地 git 仓）。
 *  6. docs/*.md 是否被仓库或活档引用（未引用 = 疑似该归档的历史档案）。
 *  7. 「N 笔未推」与 git 实际领先数是否一致。
 *
 * 只读；有硬失败时 exit 1，警告不影响退出码。
 * 环境变量：MCMODDER_E2E 覆盖 e2e 工作区路径（不存在则跳过第 5 项）。
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docsRoot = resolve(repoRoot, "..");
const e2eRoot =
  process.env.MCMODDER_E2E ?? join(docsRoot, "mcmodder-e2e");
const upstreamRoot = join(docsRoot, "Mcmodder");

const LIVE_DOCS = ["HANDOFF.md", "TODO.md", "KB.md"];
const HISTORY_DOC = "PROJECT-HISTORY.md";

let passed = 0;
let warnings = 0;
let failures = 0;
const ok = () => passed++;
const fail = (msg) => {
  failures++;
  console.log(`FAIL  ${msg}`);
};
const warn = (msg) => {
  warnings++;
  console.log(`WARN  ${msg}`);
};
const read = (p) => readFileSync(p, "utf8");
const hasDocs = LIVE_DOCS.every((d) => existsSync(join(docsRoot, d)));

function git(args, cwd = repoRoot) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

// ---- 1. 版本三件套 -------------------------------------------------------
try {
  const pkg = JSON.parse(read(join(repoRoot, "package.json")));
  const vite = read(join(repoRoot, "vite.config.ts"));
  const viteVersion = /version:\s*"([^"]+)"/.exec(vite)?.[1];
  const changelog = read(join(repoRoot, "CHANGELOG.md"));
  const changelogVersion = /^## \[([^\]]+)\]/m.exec(changelog)?.[1];
  const triple = { pkg: pkg.version, vite: viteVersion, changelog: changelogVersion };
  const unique = new Set(Object.values(triple));
  if (unique.size === 1 && triple.pkg) {
    ok();
  } else {
    fail(
      `版本三件套不一致：package.json=${triple.pkg} / vite.config.ts=${triple.vite} / CHANGELOG=${triple.changelog}`,
    );
  }
  const distPath = join(repoRoot, "dist", "mcmodder-lite.user.js");
  if (existsSync(distPath)) {
    const distVersion = /@version\s+(\S+)/.exec(read(distPath))?.[1];
    if (distVersion && distVersion !== triple.pkg) {
      warn(`dist @version=${distVersion} 落后于 package.json=${triple.pkg}（重新 build 即可）`);
    } else {
      ok();
    }
  }
} catch (e) {
  fail(`版本检查无法完成：${e.message}`);
}

// ---- 2. 文档绝对路径 -----------------------------------------------------
const absPathRe = /`([A-Za-z]:[\\/][^`\n]+)`/g;
const knownExt =
  /\.(?:mjs|cjs|js|ts|vue|md|json|ya?ml|css|txt|xml|png|jpe?g|zip|log|user\.js)$/i;
function checkAbsPaths(docName, hard) {
  const text = read(join(docsRoot, docName));
  const seen = new Set();
  for (const m of text.matchAll(absPathRe)) {
    let p = m[1].trim().replace(/[。，、；：]+$/, "");
    if (seen.has(p)) continue;
    seen.add(p);
    if (/[*<>$%]/.test(p) || p.includes("...")) continue;
    if (!knownExt.test(p) && p.length < 6) continue;
    if (existsSync(p)) {
      ok();
    } else if (hard) {
      fail(`${docName} 引用的路径不存在：${p}`);
    } else {
      warn(`${docName}（历史档）引用的路径不存在：${p}`);
    }
  }
}
if (hasDocs) {
  LIVE_DOCS.forEach((d) => checkAbsPaths(d, true));
  if (existsSync(join(docsRoot, HISTORY_DOC))) checkAbsPaths(HISTORY_DOC, false);
} else {
  console.log(`SKIP  活档不在 ${docsRoot}（CI 环境），跳过文档检查`);
}

// ---- 3. 仓库相对路径 -----------------------------------------------------
const relPathRe = /`((?:src|scripts|docs|tests)\/[^`\n]+)`/g;
const relPathDocs = [
  { docName: "AGENTS.md", fullPath: join(repoRoot, "AGENTS.md") },
  ...(hasDocs ? LIVE_DOCS.map((docName) => ({ docName, fullPath: join(docsRoot, docName) })) : []),
];
for (const { docName, fullPath } of relPathDocs) {
  if (!existsSync(fullPath)) continue;
  const seen = new Set();
  for (const m of read(fullPath).matchAll(relPathRe)) {
    const rel = m[1].replace(/[。，、；：]+$/, "");
    if (seen.has(rel)) continue;
    seen.add(rel);
    if (/[*<>${}]/.test(rel)) continue;
    if (existsSync(join(repoRoot, rel))) ok();
    else fail(`${docName} 引用的仓库路径不存在：${rel}`);
  }
}

// ---- 4. commit 短哈希 ----------------------------------------------------
const hashRe = /`([0-9a-f]{7})`/g;
const upstreamOk = existsSync(join(upstreamRoot, ".git"));
const docsRepoOk = existsSync(join(docsRoot, ".git"));
/** 一次 git 进程批量解析一堆短哈希（避免每个哈希一个子进程）。 */
function resolveCommits(hashes, cwd) {
  const found = new Set();
  if (hashes.length === 0) return found;
  let out = "";
  try {
    out = execFileSync("git", ["cat-file", "--batch-check"], {
      cwd,
      input: hashes.map((h) => `${h}^{commit}`).join("\n") + "\n",
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
    });
  } catch {
    return found;
  }
  const lines = out.split(/\r?\n/);
  hashes.forEach((h, i) => {
    if ((lines[i] ?? "").includes(" commit ")) found.add(h);
  });
  return found;
}
if (hasDocs) {
  const docList = [...LIVE_DOCS, ...(existsSync(join(docsRoot, HISTORY_DOC)) ? [HISTORY_DOC] : [])];
  const perDoc = docList.map((name) => ({
    name,
    hashes: [...new Set([...read(join(docsRoot, name)).matchAll(hashRe)].map((m) => m[1]))],
  }));
  const all = [...new Set(perDoc.flatMap((d) => d.hashes))];
  const localFound = resolveCommits(all, repoRoot);
  const upstreamFound = upstreamOk ? resolveCommits(all, upstreamRoot) : new Set();
  const docsFound = docsRepoOk ? resolveCommits(all, docsRoot) : new Set();
  // e2e 自 2026-12-06 起是本地 git 仓，文档会引用其探针提交哈希
  const e2eFound = existsSync(join(e2eRoot, ".git"))
    ? resolveCommits(all, e2eRoot)
    : new Set();
  for (const { name, hashes } of perDoc) {
    for (const h of hashes) {
      if (localFound.has(h) || upstreamFound.has(h) || docsFound.has(h) || e2eFound.has(h)) {
        ok();
      } else if (!upstreamOk || !docsRepoOk) {
        warn(
          `${name} 的 ${h} 在 Lite 缺失，且仓库不齐（upstream=${upstreamOk} docs=${docsRepoOk}），无法判定`,
        );
      } else {
        fail(`${name} 引用的 commit ${h} 在各仓库都不存在`);
      }
    }
  }
}

// ---- 5. HANDOFF+KB 探针清单 ↔ e2e 磁盘（2026-12-07 起在册清单拆 KB.md，双源合并）-----
if (hasDocs && existsSync(e2eRoot)) {
  const handoff = read(join(docsRoot, "HANDOFF.md")) + (existsSync(join(docsRoot, "KB.md")) ? read(join(docsRoot, "KB.md")) : "");
  const names = new Set();
  for (const m of handoff.matchAll(/`([A-Za-z0-9_.\-/]+\.(?:mjs|cjs))`/g)) {
    // 仓库内路径（src/… / scripts/… / .github/…）不属于 e2e 探针
    if (
      m[1].startsWith("src/") ||
      m[1].startsWith("scripts/") ||
      m[1].startsWith(".github/")
    ) {
      continue;
    }
    const leaf = m[1].split("/").pop();
    if (leaf) names.add(leaf);
  }
  // 探针只在 e2e 根与少数工具子目录；深度封顶 + 跳过重目录（zen-profile-copy
  // 是 1.1 GB 的 Firefox profile 副本，全量递归会让本检查从亚秒级变成十几秒）。
  const onDisk = new Set();
  const HEAVY = new Set(["node_modules", "zen-profile-copy", ".git", "node_modules_cache"]);
  const walk = (dir, depth) => {
    if (depth > 2) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || HEAVY.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (/\.(mjs|cjs)$/.test(entry.name)) onDisk.add(entry.name);
    }
  };
  walk(e2eRoot, 0);
  // e2e 已是 git 仓（2026-12-06 白名单制 .gitignore 即在册资产清单）：在册探针出现在
  // git status = 未入库或在库有未提交改动——「改了没存就跑探针」正是假绿两型之一。
  let dirtyByBase = null;
  try {
    // 不能走上面 trim 过的 git() 助手——porcelain 首行的前导空格是状态列的一部分
    const out = execFileSync("git", ["status", "--porcelain"], {
      cwd: e2eRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    dirtyByBase = new Map();
    for (const line of out.split(/\r?\n/)) {
      if (line.length < 4) continue;
      const path = line
        .slice(3)
        .trim()
        .replaceAll("\\", "/")
        .split(" -> ")
        .pop();
      dirtyByBase.set(path.split("/").pop(), line.slice(0, 2));
    }
  } catch {
    console.log("info  e2e 工作区还不是 git 仓，跳过在册探针提交态检查");
  }
  for (const n of names) {
    if (!onDisk.has(n)) {
      warn(`HANDOFF 在册的探针不在 e2e 工作区：${n}`);
      continue;
    }
    const st = dirtyByBase?.get(n);
    if (st === undefined) ok();
    else if (st.includes("?")) warn(`HANDOFF 在册探针未入库（不在 e2e 白名单/未 commit）：${n}`);
    else warn(`HANDOFF 在册探针有未提交改动（e2e git status=${st.trim()}）：${n}`);
  }
  const rootProbes = readdirSync(e2eRoot, { withFileTypes: true }).filter(
    (e) => e.isFile() && e.name.endsWith(".mjs"),
  );
  const orphan = rootProbes.filter((e) => !handoff.includes(e.name));
  console.log(
    `info  e2e 根目录 ${rootProbes.length} 个 .mjs，其中 ${orphan.length} 个不在 HANDOFF 在册清单（资产考古成本）`,
  );
} else if (hasDocs) {
  console.log(`SKIP  e2e 工作区不在 ${e2eRoot}，跳过探针清单检查`);
}

// ---- 6. docs/ 孤儿档案 ---------------------------------------------------
const docsDir = join(repoRoot, "docs");
const referenceSources = [
  ...["AGENTS.md", "README.md", "CHANGELOG.md"].map((f) => join(repoRoot, f)),
  ...(hasDocs ? [...LIVE_DOCS, HISTORY_DOC].map((f) => join(docsRoot, f)) : []),
].filter((f) => existsSync(f));
for (const entry of readdirSync(docsDir, { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
  const referenced =
    referenceSources.some((f) => read(f).includes(entry.name)) ||
    (() => {
      try {
        git(["grep", "-q", "--fixed-strings", entry.name, "--", "."]);
        return true;
      } catch {
        return false;
      }
    })();
  if (referenced) ok();
  else warn(`docs/${entry.name} 未被任何仓库文件或活档引用，疑似该归档的历史档案`);
}

// ---- 7. 「N 笔未推」与实际领先数 -----------------------------------------
if (hasDocs) {
  let ahead = null;
  try {
    ahead = Number(git(["rev-list", "--count", "origin/main..main"]));
  } catch {
    warn("无法读取 origin/main，跳过「未推笔数」核对");
  }
  if (ahead !== null) {
    for (const docName of LIVE_DOCS) {
      const m = /(\d+)\s*笔未推/.exec(read(join(docsRoot, docName)));
      if (!m) continue;
      if (Number(m[1]) === ahead) ok();
      else warn(`${docName} 写「${m[1]} 笔未推」，git 实际领先 ${ahead} 笔`);
    }
  }
}

// ---- 8. 文档仓库工作区干净（2026-12-03 起活档在私有仓库里） ----------------
if (existsSync(join(docsRoot, ".git"))) {
  try {
    const dirty = git(["status", "--porcelain"], docsRoot);
    if (dirty) {
      warn(`文档仓库有未提交改动（改完记得 commit + push）：\n${dirty.split("\n").slice(0, 8).join("\n")}`);
    } else {
      ok();
    }
  } catch {
    warn("文档仓库存在但读不到 git 状态");
  }
}

// ---- 汇总 ---------------------------------------------------------------
console.log(
  `\n文档体检：${passed} 项一致，${warnings} 条警告，${failures} 处失败` +
    (failures ? "" : "（警告不阻塞）"),
);
process.exit(failures ? 1 : 0);
