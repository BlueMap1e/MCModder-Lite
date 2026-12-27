/**
 * 循环依赖门禁（verify 第 4 步）：结合 dpdm 与 TS AST（含 `.vue` `<script>` 块）构建全仓依赖图，
 * 剔除纯 `import type` 边后做强连通分量（SCC）检测，判定是否存在运行时值循环依赖。
 *
 * 为什么不只用 dpdm：dpdm 无法解析 `.vue` 单文件组件的 `<script>` / `<script setup>` 块
 * （传 `--extensions .vue` 也只提取出 0 条边，审计 B8）。本脚本在 dpdm 模块发现的基础上
 * 用 TypeScript AST 提取 `.ts` 与 `.vue` `<script>` 的全部导入边，闭合 `.vue` 盲区。
 *
 * 判据：某条环上只要**至少一条边是纯类型边**（`import type` / 全员 `type` 具名导入 /
 * `export type`），则该边不会进入值依赖子图 `valueGraph`，运行时无害；若 `valueGraph`
 * 中出现强连通分量（大小 > 1 或自环），即存在运行时真环，提取最短见证环并报错（exit 1）。
 *
 * 自测：`node scripts/check-cycles.mjs --selftest` 验证 TS⇄TS 与 `.vue` 跨文件真环/类型环分类。
 */
import ts from "typescript";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const dpdmBin = path.join(
  path.dirname(require.resolve("dpdm/package.json")),
  "lib",
  "bin",
  "dpdm.js",
);
const ENTRY = "src/main.ts";
const SOURCE_EXT_RE = /\.(ts|tsx|mts|js|mjs|jsx|vue)$/;

const norm = (p) => p.replaceAll("\\", "/");

/** 用 TypeScript AST 抽取一段脚本里的全部相对/包导入及是否纯类型 */
function extractImportsAst(code, fileName) {
  const sf = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true);
  const imports = [];
  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      let isType = false;
      if (clause) {
        if (clause.isTypeOnly) {
          isType = true;
        } else if (
          !clause.name &&
          clause.namedBindings &&
          ts.isNamedImports(clause.namedBindings)
        ) {
          isType =
            clause.namedBindings.elements.length > 0 &&
            clause.namedBindings.elements.every((el) => el.isTypeOnly);
        }
      }
      imports.push({ spec: node.moduleSpecifier.text, isType });
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      let isType = node.isTypeOnly;
      if (!isType && node.exportClause && ts.isNamedExports(node.exportClause)) {
        isType =
          node.exportClause.elements.length > 0 &&
          node.exportClause.elements.every((el) => el.isTypeOnly);
      }
      imports.push({ spec: node.moduleSpecifier.text, isType });
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length >= 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      imports.push({ spec: node.arguments[0].text, isType: false });
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return imports;
}

/** 读取 `.ts`/`.js` 或 `.vue`（提取全部 `<script>` 块）中的导入边 */
function getFileImports(relFile, root) {
  const abs = path.join(root, relFile);
  if (!existsSync(abs)) return [];
  const raw = readFileSync(abs, "utf8");
  if (!relFile.endsWith(".vue")) return extractImportsAst(raw, relFile);
  const out = [];
  for (const match of raw.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    out.push(...extractImportsAst(match[1], `${relFile}.ts`));
  }
  return out;
}

/** 将相对导入路径解析为仓库内存在的标准化相对路径 */
function resolveRelativeImport(fromFile, spec, root) {
  if (!spec.startsWith(".")) return null;
  const cleanSpec = spec.split("?")[0];
  const base = path.posix.join(path.posix.dirname(fromFile), cleanSpec);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.vue`,
    `${base}.js`,
    `${base}.mjs`,
    `${base}/index.ts`,
    `${base}/index.vue`,
    `${base}/index.js`,
  ];
  for (const candidate of candidates) {
    const abs = path.join(root, candidate);
    if (existsSync(abs) && statSync(abs).isFile()) return norm(candidate);
  }
  return null;
}

/** 从入口及种子文件列表递归构建完整依赖图与纯值依赖图 */
function buildGraphs(seedFiles, root) {
  const fullGraph = new Map();
  const valueGraph = new Map();
  const queue = [...new Set(seedFiles.map(norm))];
  const visited = new Set();

  while (queue.length > 0) {
    const file = queue.shift();
    if (visited.has(file) || file.startsWith("node_modules/")) continue;
    visited.add(file);
    const abs = path.join(root, file);
    if (!existsSync(abs) || !SOURCE_EXT_RE.test(file)) continue;

    const perTargetTypeOnly = new Map();
    for (const { spec, isType } of getFileImports(file, root)) {
      const target = resolveRelativeImport(file, spec, root);
      if (!target) continue;
      perTargetTypeOnly.set(target, (perTargetTypeOnly.get(target) ?? true) && isType);
      if (!visited.has(target)) queue.push(target);
    }

    const allTargets = new Set(perTargetTypeOnly.keys());
    const valueTargets = new Set();
    for (const [target, typeOnly] of perTargetTypeOnly) {
      if (!typeOnly) valueTargets.add(target);
    }
    fullGraph.set(file, allTargets);
    valueGraph.set(file, valueTargets);
  }

  return { fullGraph, valueGraph, scannedFiles: visited };
}

/** Tarjan 算法求强连通分量（仅返回大小 > 1 或含自环的真正环分量） */
function findCyclicSccs(graph) {
  const indexMap = new Map();
  const low = new Map();
  const onStack = new Set();
  const stack = [];
  let idx = 0;
  const sccs = [];

  function strongConnect(v) {
    indexMap.set(v, idx);
    low.set(v, idx);
    idx += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of graph.get(v) || []) {
      if (!indexMap.has(w)) {
        strongConnect(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v), indexMap.get(w)));
      }
    }

    if (low.get(v) === indexMap.get(v)) {
      const comp = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1 || graph.get(v)?.has(v)) sccs.push(comp);
    }
  }

  for (const v of graph.keys()) {
    if (!indexMap.has(v)) strongConnect(v);
  }
  return sccs;
}

/** 在给定强连通分量内通过 BFS 提取一条最短见证环 */
function extractWitnessCycle(scc, graph) {
  const allowed = new Set(scc);
  const start = scc[0];
  if (graph.get(start)?.has(start)) return [start, start];

  const parent = new Map();
  const queue = [start];
  const seen = new Set([start]);
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const next of graph.get(cur) || []) {
      if (!allowed.has(next)) continue;
      if (next === start) {
        const pathOut = [start];
        let node = cur;
        while (node !== start) {
          pathOut.push(node);
          node = parent.get(node);
        }
        pathOut.push(start);
        return pathOut.reverse();
      }
      if (!seen.has(next)) {
        seen.add(next);
        parent.set(next, cur);
        queue.push(next);
      }
    }
  }
  return scc;
}

if (process.argv.includes("--selftest")) {
  // 1) 历史 TS⇄TS 样本：import type 断环 vs 双向值导入真环
  const tsFixture = mkdtempSync(path.join(tmpdir(), "cycle-ts-"));
  mkdirSync(path.join(tsFixture, "src", "config"), { recursive: true });
  writeFileSync(
    path.join(tsFixture, "src", "Utils.ts"),
    'import type { ConfigRepository } from "./config/ConfigRepository";\nexport class Utils {}\n',
  );
  writeFileSync(
    path.join(tsFixture, "src", "config", "ConfigRepository.ts"),
    'import { Utils } from "../Utils";\nexport class ConfigRepository {}\n',
  );
  const tsSafe = buildGraphs(["src/Utils.ts"], tsFixture);
  const tsSafeSccs = findCyclicSccs(tsSafe.valueGraph);

  writeFileSync(
    path.join(tsFixture, "src", "Utils.ts"),
    'import { ConfigRepository } from "./config/ConfigRepository";\nexport class Utils {}\n',
  );
  const tsBroken = buildGraphs(["src/Utils.ts"], tsFixture);
  const tsBrokenSccs = findCyclicSccs(tsBroken.valueGraph);
  rmSync(tsFixture, { recursive: true, force: true });

  if (tsSafeSccs.length !== 0 || tsBrokenSccs.length !== 1) {
    console.error(
      `selftest FAIL：TS 环分类错误（safe=${tsSafeSccs.length}, broken=${tsBrokenSccs.length}）`,
    );
    process.exit(1);
  }

  // 2) .vue 跨文件环样本（B8 回归验证）：CompA.vue -> Helper.ts -> CompB.vue -> CompA.vue
  const vueFixture = mkdtempSync(path.join(tmpdir(), "cycle-vue-"));
  mkdirSync(path.join(vueFixture, "src", "vue"), { recursive: true });
  writeFileSync(
    path.join(vueFixture, "src", "main.ts"),
    'import CompA from "./vue/CompA.vue";\nexport { CompA };\n',
  );
  writeFileSync(
    path.join(vueFixture, "src", "vue", "CompA.vue"),
    '<template><div /></template>\n<script setup lang="ts">\nimport { helper } from "../Helper";\nvoid helper;\n</script>\n',
  );
  writeFileSync(
    path.join(vueFixture, "src", "Helper.ts"),
    'import CompB from "./vue/CompB.vue";\nexport const helper = CompB;\n',
  );
  writeFileSync(
    path.join(vueFixture, "src", "vue", "CompB.vue"),
    '<template><div /></template>\n<script setup lang="ts">\nimport CompA from "./CompA.vue";\nvoid CompA;\n</script>\n',
  );
  const vueBroken = buildGraphs(["src/main.ts"], vueFixture);
  const vueBrokenSccs = findCyclicSccs(vueBroken.valueGraph);

  writeFileSync(
    path.join(vueFixture, "src", "vue", "CompB.vue"),
    '<template><div /></template>\n<script setup lang="ts">\nimport type CompA from "./CompA.vue";\nexport type Ref = typeof CompA;\n</script>\n',
  );
  const vueSafe = buildGraphs(["src/main.ts"], vueFixture);
  const vueSafeSccs = findCyclicSccs(vueSafe.valueGraph);
  rmSync(vueFixture, { recursive: true, force: true });

  if (vueBrokenSccs.length !== 1 || vueSafeSccs.length !== 0) {
    console.error(
      `selftest FAIL：.vue 环分类错误（broken=${vueBrokenSccs.length}, safe=${vueSafeSccs.length}）`,
    );
    process.exit(1);
  }

  console.log("selftest PASS：TS 与 .vue 类型边/值边分类全部正确");
  process.exit(0);
}

const tmp = mkdtempSync(path.join(tmpdir(), "dpdm-"));
const outFile = path.join(tmp, "cycles.json");
const result = spawnSync(
  process.execPath,
  [
    dpdmBin,
    "-o",
    outFile,
    "--progress",
    "false",
    "--warning",
    "false",
    "--circular",
    "false",
    "--tree",
    "true",
    "--extensions",
    ".ts,.tsx,.mjs,.js,.jsx,.json,.vue",
    ENTRY,
  ],
  { encoding: "utf8" },
);

if (!existsSync(outFile)) {
  console.error("dpdm 未产出 JSON（exit=" + result.status + "）：");
  console.error((result.stdout || "") + (result.stderr || ""));
  process.exit(1);
}
const report = JSON.parse(readFileSync(outFile, "utf8"));
rmSync(tmp, { recursive: true, force: true });

const root = process.cwd();
const seedFiles = [ENTRY, ...Object.keys(report.tree ?? {})];
const { fullGraph, valueGraph, scannedFiles } = buildGraphs(seedFiles, root);
const vueCount = [...scannedFiles].filter((file) => file.endsWith(".vue")).length;
const dpdmCirculars = report.circulars ?? [];
const fullSccs = findCyclicSccs(fullGraph);
const valueSccs = findCyclicSccs(valueGraph);

console.log(
  `循环依赖检查：扫描 ${scannedFiles.size} 个源码文件（含 ${vueCount} 个 .vue），dpdm 报告 ${dpdmCirculars.length} 条 TS 环，全图 ${fullSccs.length} 个强连通环分量`,
);
if (valueSccs.length === 0) {
  console.log("PASS：全部为 import type 闭合的类型环（运行时无害），无真环。");
  process.exit(0);
}

console.log(`FAIL：发现 ${valueSccs.length} 个运行时值循环分量：`);
for (const scc of valueSccs) {
  const witness = extractWitnessCycle(scc, valueGraph);
  console.log("  环: " + witness.join(" -> "));
  for (let i = 0; i < witness.length - 1; i++) {
    console.log(`    值导入边: ${witness[i]} -> ${witness[i + 1]}`);
  }
}
process.exit(1);
