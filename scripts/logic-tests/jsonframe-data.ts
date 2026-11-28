/**
 * jsonframe 数据面逻辑测试（第 2 步「数据面等效」的行为探针，2026-11-28）。
 *
 * 被测对象 = src/jsonframe/JsonFrameData.ts（自上游 b9d7469 忠实移植的数据算法）：
 * NDJSON 逐行解析与旧格式别名迁移、白名单纯化、唯一文件名、导出投影与序列化、
 * 导入编排（仓储以内存桩注入，真实仓储已在仓且与上游逐字节一致，不在本卷范围）。
 *
 * 语料扫测：JSON-Sample 三套（真实旧格式 / 社区新格式 / 边界变体）在用户 e2e
 * 工作区；目录存在则全量扫测（行数守恒 / 首错只报一次 / round-trip 幂等），
 * 不存在则跳过（仓库测试不依赖用户本机路径，CI 与他人环境同样全绿）。
 *
 * 运行 `npx tsx --tsconfig tsconfig.test.json scripts/logic-tests/jsonframe-data.ts`。
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  convertToImportableFormat,
  exportItemsNdjson,
  getUniqueRegulatedFileName,
  importFromText,
  parseItemText,
  parseText,
  purifyData,
  type JsonFrameRepo,
} from "../../src/jsonframe/JsonFrameData.ts";
import { Values } from "../../src/Values.ts";

let passed = 0;
function ok(cond: unknown, name: string, detail = ""): asserts cond {
  if (!cond) throw new Error(`FAIL ${name}${detail ? " —— " + detail : ""}`);
  passed++;
  console.log(`  PASS ${name}`);
}

// ── 1. 整体解析（上游 JsonFrame.parseText）──
{
  const good = parseText<Item>('[{"name":"a"},{"name":"b"}]');
  ok(good.success === 1 && good.result?.length === 2, "整体解析：合法数组成功");
  let errPassed = false;
  const bad = parseText<Item>("{not json", () => {
    errPassed = true;
  });
  ok(bad.fail === 1 && bad.result === undefined && errPassed, "整体解析：失败计数与错误上报");
}

// ── 2. NDJSON 旧格式解析：别名迁移 + 图标前缀 ──
{
  const ndjson = [
    '{"name":"锡矿石","type":"Block","maxStacksSize":64,"CreativeTabName":"Search Items",' +
      '"smallIcon":"AAAA","OredictList":"c:ores,c:tin_ores"}',
    "",
    "   ",
  ].join("\n");
  const r = parseItemText(ndjson);
  ok(r.success === 1 && r.fail === 0 && r.result?.length === 1, "NDJSON：空行跳过不计数");
  const item = r.result![0];
  ok(item.maxStackSize === 64 && !("maxStacksSize" in item), "NDJSON：maxStacksSize 别名迁移");
  ok(
    item.creativeTabName === "Search Items" && !("CreativeTabName" in item),
    "NDJSON：CreativeTabName 别名迁移",
  );
  ok((item.smallIcon ?? "").startsWith("data:image/"), "NDJSON：小图标补 Base64 前缀");
  ok(
    (item.largeIcon ?? "") === "" || (item.largeIcon ?? "").startsWith("data:image/"),
    "NDJSON：大图标前缀安全",
  );
}

// ── 3. 畸形 NDJSON：坏行隔离（截断行不吞并后续行）+ 首错只报一次 ──
{
  const ndjson = [
    '{"name":"好的"}',
    "这不是JSON",
    '{"name":"截断的行","registerName":"trunc',
    '{"name":"第二个坏的"}',
  ].join("\n");
  const errors: unknown[] = [];
  const r = parseItemText(ndjson, (e) => errors.push(e));
  ok(
    r.success === 2 && r.fail === 2,
    "畸形：坏行隔离（截断行失败，其后合法行照常解析）",
    JSON.stringify(r),
  );
  ok(errors.length === 1, "畸形：首错只报一次（上游「要不然卡死了」语义）");
}

// ── 4. round-trip：字段级守恒（白名单字段往返保值）+ OredictList 间距累积瑕疵钉住 ──
// 注意：上游 convertToImportableFormat 的 replaceAll(",", ", ") **不幂等**——已带
// 空格的列表每导出一次多叠一层空格。这是上游逐字行为（功能等效口径下如实保留，
// 归一化属偏离需另案裁定），因此 round-trip 断言为「字段级守恒」而非字节幂等。
{
  const ndjson = [
    '{"id":841172,"classID":11534,"name":" ME网络元件 ","englishName":"ME Cell","registerName":"ae2:cell",' +
      '"type":"Item","maxStackSize":64,"maxDurability":0,"OredictList":"c:cells,ae2:cell",' +
      '"smallIcon":"data:image/png;base64,AAAA","largeIcon":"data:image/png;base64,BBBB","extraKey":true}',
  ].join("\n");
  const items1 = parseItemText(ndjson).result ?? [];
  const export1 = exportItemsNdjson(items1);
  const items2 = parseItemText(export1).result ?? [];
  const out = items2[0];
  ok(!("extraKey" in out) && !("id" in out) && !("classID" in out), "导出投影：白名单外字段剥除");
  ok(
    items1[0].OredictList === "c:cells,ae2:cell" && out.OredictList === "c:cells, ae2:cell",
    "导出投影：OredictList 逗号后补空格",
  );
  ok(
    export1.includes('"smallIcon":"AAAA"') && export1.includes('"largeIcon":"BBBB"'),
    "导出投影：图标剥 Base64 前缀（导出文件保持裸 Base64）",
  );
  ok(
    out.smallIcon === "data:image/png;base64,AAAA" &&
      out.largeIcon === "data:image/png;base64,BBBB",
    "互逆闭环：再解析时前缀回补",
  );
  ok(export1.endsWith("\r\n") && !export1.includes("\n\n"), "导出序列化：CRLF NDJSON 形态");
  // 字段级守恒：除 OredictList（已知间距瑕疵）外，白名单字段往返保值
  const norm = (v: unknown) => (v === undefined ? "" : v);
  for (const key of Values.importableKeys) {
    if (key === "OredictList") continue;
    ok(
      JSON.stringify(norm(items2[0][key])) === JSON.stringify(norm(items1[0][key])),
      `round-trip 守恒：${key}`,
      `${JSON.stringify(items1[0][key])} → ${JSON.stringify(items2[0][key])}`,
    );
  }
  // 上游同款瑕疵钉住：重复导出累积空格（fix 属偏离上游，需另案裁定）
  const twice = convertToImportableFormat({
    name: "x",
    OredictList: convertToImportableFormat({ name: "x", OredictList: "c:a,c:b" }).OredictList,
  }).OredictList;
  ok(twice === "c:a,  c:b", "上游同款瑕疵钉住：重复导出 OredictList 空格累积", twice);
}

// ── 5. NaN 与空值落空串（上游 convertToImportableFormat 数值分支）──
{
  const item = convertToImportableFormat({ name: "x", maxDurability: Number.NaN });
  ok((item as unknown as Record<string, unknown>).maxDurability === "", "导出投影：NaN 落空串");
  const blank = convertToImportableFormat({ name: "x", englishName: undefined });
  ok(
    (blank as unknown as Record<string, unknown>).englishName === "",
    "导出投影：undefined 落空串",
  );
}

// ── 6. 唯一文件名：test.json → test(2).json → test(3).json ──
{
  ok(getUniqueRegulatedFileName("new.json", []) === "new.json", "唯一文件名：无冲突原样通过");
  ok(
    getUniqueRegulatedFileName("test.json", ["test.json"]) === "test(2).json",
    "唯一文件名：首个冲突追加 (2)",
  );
  ok(
    getUniqueRegulatedFileName("test.json", ["test.json", "test(2).json"]) === "test(3).json",
    "唯一文件名：连续冲突递进 (3)",
  );
}

// ── 7. 导入编排：内存仓储桩 + 通知文案（上游逐字）+ 解析失败静默 ──
{
  const store = new Map<string, Item[]>();
  const repo: JsonFrameRepo<Item> = {
    listFilename: async () => [...store.keys()],
    write: async (name, data) => void store.set(name, data),
  };
  const notices: string[] = [];
  const ndjson = '{"name":"a"}\n{"name":"b"}';
  const r1 = await importFromText(repo, ndjson, "corpus.json", {
    purifyKeys: Values.importableKeys as string[],
    parse: (t) => parseItemText(t),
    notify: (m) => notices.push(m),
  });
  ok(
    r1.savedAs === "corpus.json" && store.get("corpus.json")?.length === 2,
    "导入编排：落盘键与行数",
  );
  ok(
    notices[0] === "已读取并保存为 corpus.json，其中 2 条解析成功，0 条解析失败。",
    "导入编排：通知文案与上游逐字一致",
    notices[0],
  );
  const r2 = await importFromText(repo, ndjson, "corpus.json", {
    purifyKeys: Values.importableKeys as string[],
    parse: (t) => parseItemText(t),
  });
  ok(r2.savedAs === "corpus(2).json", "导入编排：重名自动唯一化");
  const bad = await importFromText(repo, "not json", "x.json", {
    purifyKeys: Values.importableKeys as string[],
    parse: (t) => parseItemText(t),
  });
  ok(bad.savedAs === undefined && [...store.keys()].length === 2, "导入编排：解析失败不写盘不通知");
}

// ── 8. purifyData 直测 ──
{
  const p = purifyData({ a: 1, b: "x", c: null }, ["a", "c"]);
  ok(JSON.stringify(p) === '{"a":1,"c":null}', "白名单纯化：保留声明字段含空值");
}

// ── 9. 语料扫测（JSON-Sample 三套；目录不存在则跳过，不依赖用户本机路径）──
const CORPUS = "E:/Dev/DSH-Workspace/projects/mcmodder-e2e/JSON-Sample";
if (!existsSync(CORPUS)) {
  console.log("  SKIP 语料目录不存在（非用户本机，CI 同样全绿）");
} else {
  for (const group of ["LMS-Output", "Community", "LMS-Mutated"]) {
    const dir = join(CORPUS, group);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
      const text = readFileSync(join(dir, file), "utf8");
      const lineCount = text.split("\n").filter((l) => l.trim()).length;
      const errors: unknown[] = [];
      const r = parseItemText(text, (e) => errors.push(e));
      ok(
        r.success + r.fail === lineCount,
        `${group}/${file}: 行数守恒（成功 ${r.success} + 失败 ${r.fail} = ${lineCount}）`,
      );
      ok(errors.length === (r.fail > 0 ? 1 : 0), `${group}/${file}: 首错只报一次`);
      if (group === "LMS-Mutated") {
        // 边界变体各自语义：数组包裹 → 逐行解析整文件拒绝（上游忠实行为）；
        // 畸形 → 混合失败；其余变体（别名/无图标/剥前缀/带 id）应零失败。
        if (file.includes("array")) {
          ok(r.success === 0, `${group}/${file}: 数组包裹在 NDJSON 解析下整文件拒绝`);
        } else if (file.includes("malformed")) {
          ok(r.fail > 0, `${group}/${file}: 畸形样本确实产生失败行`);
        } else {
          ok(r.fail === 0, `${group}/${file}: 合法变体零失败行`);
        }
      } else {
        ok(r.fail === 0, `${group}/${file}: 真实语料零失败行`);
      }
      const export1 = exportItemsNdjson(r.result ?? []);
      const items2 = parseItemText(export1).result ?? [];
      // 字段级往返守恒（OredictList 除外：上游间距累积瑕疵，见第 4 节钉住）；
      // null/undefined 在导出投影中契约成 ""（上游行为），比较时同折
      ok(items2.length === (r.result?.length ?? 0), `${group}/${file}: round-trip 行数守恒`);
      const norm = (v: unknown) => (v === undefined || v === null ? "" : v);
      for (let idx = 0; idx < Math.min(items2.length, r.result?.length ?? 0); idx++) {
        for (const key of Values.importableKeys) {
          if (key === "OredictList") continue;
          if (
            JSON.stringify(norm(items2[idx][key])) !==
            JSON.stringify(norm((r.result ?? [])[idx][key]))
          ) {
            throw new Error(
              `FAIL ${group}/${file}: round-trip 字段失恒 #${idx} ${key}: ` +
                `${JSON.stringify((r.result ?? [])[idx][key])} → ${JSON.stringify(items2[idx][key])}`,
            );
          }
        }
      }
      passed++;
    }
  }
}

console.log(`jsonframe 数据面逻辑测试：${passed} 断言全通过`);
