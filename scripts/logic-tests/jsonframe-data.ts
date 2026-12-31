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
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  convertToImportableFormat,
  exportItemsNdjson,
  getUniqueRegulatedFileName,
  importFromText,
  normalizeExportedItem,
  parseItemText,
  parseOredictList,
  parseText,
  purifyData,
  type JsonFrameRepo,
} from "../../src/jsonframe/JsonFrameData.ts";
import { Utils } from "../../src/Utils.ts";
import { Values } from "../../src/Values.ts";
import { IDBRepository } from "../../src/jsonframe/repository/IDBRepository.ts";
import { ItemGMStorageRepository } from "../../src/jsonframe/repository/ItemGMStorageRepository.ts";
import type { ConfigRepository } from "../../src/config/ConfigRepository.ts";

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
  const r = await parseItemText(ndjson);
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
  // 4e31a74 起导入正典形态 = 方括号包裹、逗号无空格（normalizeExportedItem 统一化；
  // 旧代码是原文直存，徽标面 `charAt(0) !== "["` 门对旧数据行为不变）
  ok(
    item.OredictList === "[c:ores,c:tin_ores]",
    "NDJSON：OredictList 导入正典形态（括号+无空格）",
    item.OredictList,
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
  const r = await parseItemText(ndjson, (e) => errors.push(e));
  ok(
    r.success === 2 && r.fail === 2,
    "畸形：坏行隔离（截断行失败，其后合法行照常解析）",
    JSON.stringify(r),
  );
  ok(errors.length === 1, "畸形：首错只报一次（上游「要不然卡死了」语义）");
}

// ── 3.5 多导出器归一化（上游 4e31a74：IRR / IconR v2 / Darknight / MAEx；
// 格式对照基准 docs/export-json-format.md）──
{
  // parseOredictList：容错解析（缺括号 / 逗号后空格 / 空形态）
  ok(
    JSON.stringify(parseOredictList("[a,b]")) === JSON.stringify(["a", "b"]),
    "矿词解析：括号形态",
  );
  ok(
    JSON.stringify(parseOredictList("[a, b]")) === JSON.stringify(["a", "b"]),
    "矿词解析：逗号后空格（IRR/IconR Forge 移植）",
  );
  ok(
    JSON.stringify(parseOredictList("a,b")) === JSON.stringify(["a", "b"]),
    "矿词解析：缺括号仍可解析",
  );
  ok(JSON.stringify(parseOredictList("[]")) === JSON.stringify([]), "矿词解析：空列表");
  ok(
    JSON.stringify(parseOredictList("")) === JSON.stringify([]) &&
      JSON.stringify(parseOredictList(undefined)) === JSON.stringify([]),
    "矿词解析：空串/缺席 → 空数组",
  );
  ok(
    JSON.stringify(parseOredictList("[a,b,]")) === JSON.stringify(["a", "b"]),
    "矿词解析：尾逗号吞掉",
  );

  // IconR v2：数值字符串 + TagList 数组
  const iconr = await normalizeExportedItem(
    JSON.parse(
      '{"name":"铁锭","type":"Item","maxStackSize":"64","maxDurability":"128","TagList":["c:ingots","forge:ingots/iron"]}',
    ) as UnpurifiedItem,
  );
  ok(iconr.maxStackSize === 64 && iconr.maxDurability === 128, "IconR v2：字符串数值强转");
  ok(
    iconr.OredictList === "[c:ingots,forge:ingots/iron]" && !("TagList" in iconr),
    "IconR v2：TagList 数组 → OredictList",
  );
  // TagList 字符串形态（防御）
  const iconrStr = await normalizeExportedItem(
    JSON.parse('{"name":"x","TagList":"c:a,c:b"}') as UnpurifiedItem,
  );
  ok(
    iconrStr.OredictList === "[c:a,c:b]",
    "IconR v2：TagList 字符串形态同样收编",
    iconrStr.OredictList,
  );
  // 脏数据：非数值字符串 / 空串 → 字段删除（不把脏值写进资料）
  const dirty = await normalizeExportedItem(
    JSON.parse(
      '{"name":"x","maxStackSize":"abc","maxDurability":"","metadata":"5"}',
    ) as UnpurifiedItem,
  );
  ok(
    !("maxStackSize" in dirty) && !("maxDurability" in dirty),
    "IconR v2：脏字符串数值删除",
    JSON.stringify(dirty),
  );
  ok(dirty.metadata === 5, "IconR v2：metadata 数值字符串正常强转");
  // IRR 损耗值语义：maxDurability = getMaxDamage() + 1，带 metadata（1.12 系）才回退一位
  const irr = await normalizeExportedItem(
    JSON.parse('{"name":"x","metadata":3,"maxDurability":2}') as UnpurifiedItem,
  );
  ok(irr.maxDurability === 1, "IRR：metadata 在场时耐久回退一位（损耗值语义）");
  const irrFloor = await normalizeExportedItem(
    JSON.parse('{"name":"x","metadata":0,"maxDurability":1}') as UnpurifiedItem,
  );
  ok(irrFloor.maxDurability === 0, "IRR：不可损伤物品（1）回退后归 0 不越界");
  const noMeta = await normalizeExportedItem(
    JSON.parse('{"name":"x","maxDurability":500}') as UnpurifiedItem,
  );
  ok(noMeta.maxDurability === 500, "非 1.12 系：无 metadata 不回退");
  // IRR / Forge 移植：maxStacksSize + CreativeTabName + 带空格矿词（经 parseItemText 全链）
  const irrLine = (
    await parseItemText(
      '{"name":"金锭","maxStacksSize":64,"CreativeTabName":"Search Items","OredictList":"[c:ingots, forge:ingots/gold]"}',
    )
  ).result![0];
  ok(
    irrLine.maxStackSize === 64 && irrLine.creativeTabName === "Search Items",
    "IRR Forge 移植：旧别名迁移（全链）",
  );
  ok(
    irrLine.OredictList === "[c:ingots,forge:ingots/gold]",
    "IRR Forge 移植：带空格矿词归一化",
    irrLine.OredictList,
  );
  // 损耗值往返（第二处有意偏离上游，2026-11-30 用户裁定 Lite 先修、有空整理上游 PR）：
  // 导出回写 +1 与导入 −1 互逆——重导入不再逐轮扣耐久（上游导出原样回写 + 保留
  // metadata，每轮导出→导入循环耐久递减；见 convertToImportableFormat 尾注）
  const cyc1 =
    (await parseItemText('{"name":"x","metadata":3,"maxDurability":64,"OredictList":"[c:forge]"}'))
      .result ?? [];
  ok(cyc1[0].maxDurability === 63, "IRR 往返：导入 −1 落库");
  const cycE1 = exportItemsNdjson(cyc1);
  ok(
    JSON.parse(cycE1.trim()).maxDurability === 64,
    "IRR 往返：导出回写损耗值形态（+1，与 IRR 原文件同形）",
  );
  const cycE2 = exportItemsNdjson((await parseItemText(cycE1)).result ?? []);
  ok(cycE1 === cycE2, "IRR 往返：重导入字节稳定（不再逐轮扣）");
  ok(JSON.parse(cycE2.trim()).metadata === 3, "IRR 往返：metadata 保留（1.12 变体判别数据不丢）");
  const modern = (await parseItemText('{"name":"y","maxDurability":500}')).result ?? [];
  ok(
    JSON.parse(exportItemsNdjson(modern).trim()).maxDurability === 500,
    "现代行（无 metadata）：导出不回写 +1",
  );
  const nanMeta = convertToImportableFormat({
    name: "z",
    metadata: Number.NaN,
    maxDurability: 10,
  });
  ok(nanMeta.maxDurability === 10, "metadata NaN：导出不 +1（与导入 toNumber 缺席语义对称）");
  const undamageable =
    (await parseItemText('{"name":"w","metadata":0,"maxDurability":1}')).result ?? [];
  ok(
    JSON.parse(exportItemsNdjson(undamageable).trim()).maxDurability === 1,
    "IRR：不可损伤 0 → 导出损耗值 1",
  );
  // MAEx 合并文件：kind 非物品行 skip
  const maex = await parseItemText(
    [
      '{"name":"石头","kind":"item"}',
      '{"name":"僵尸","kind":"entity"}',
      '{"name":"挖掘疲劳","kind":"effect"}',
    ].join("\n"),
  );
  ok(
    maex.success === 1 && maex.skip === 2 && maex.fail === 0,
    "MAEx：合并文件非物品行 skip 计数",
    JSON.stringify(maex),
  );
  ok(maex.result?.length === 1 && maex.result[0].name === "石头", "MAEx：物品行照常入结果");

  // 实体导出行（上游 5d8bc43 / 29b6201，PR 150）：Englishname + Icon 128×128 + 清空 smallIcon
  const resizeCalls: Array<{ url: string; size: number }> = [];
  const entityIrr = await normalizeExportedItem(
    JSON.parse(
      '{"name":"骷髅","Englishname":"Skeleton","type":"Entity","Icon":"AAAA","IconSmall":"BBBB"}',
    ) as UnpurifiedItem,
    async (url, size) => {
      resizeCalls.push({ url, size });
      return "data:image/png;base64,RESIZED128";
    },
  );
  ok(
    entityIrr.englishName === "Skeleton" && !("Englishname" in entityIrr),
    "实体导出：Englishname → englishName",
  );
  ok(
    !("Icon" in entityIrr) && !("IconSmall" in entityIrr) && entityIrr.smallIcon === "",
    "实体导出：删除 Icon/IconSmall 并强制清空 smallIcon",
  );
  ok(
    resizeCalls.length === 1 &&
      resizeCalls[0].url === "data:image/png;base64,AAAA" &&
      resizeCalls[0].size === 128 &&
      entityIrr.largeIcon === "data:image/png;base64,RESIZED128",
    "实体导出：Icon 补前缀后按 128×128 缩放写入 largeIcon",
  );
  const entityResizeFallback = await normalizeExportedItem(
    JSON.parse('{"name":"僵尸","kind":"entity","Icon":"CCCC"}') as UnpurifiedItem,
    async () => {
      throw new Error("boom");
    },
  );
  ok(
    entityResizeFallback.smallIcon === "" &&
      entityResizeFallback.largeIcon === "data:image/png;base64,CCCC",
    "实体导出：缩放失败时回退保留原 Data URL",
  );
  const entityKindOnly = await normalizeExportedItem(
    JSON.parse('{"name":"苦力怕","kind":"entity"}') as UnpurifiedItem,
  );
  ok(entityKindOnly.smallIcon === "", "实体导出：无 Icon 时 kind=entity 仍清空 smallIcon");
}

// ── 4. round-trip：OredictList 归一化后字节级幂等（导出侧有意偏离上游，2026-11-28 用户
// 裁定、2026-11-30 对账复核仍成立）──
// 导入正典形态随上游 4e31a74 = 方括号 + 逗号无空格；导出投影保持「逗号 + 单空格」
// （游戏导出工具历史格式）。上游本函数（convertToImportableFormat）仍是
// replaceAll(",", ", ") 不幂等（4e31a74 只幂等化了导入侧与编辑页路径）——Lite 的
// split/trim/join 保持幂等：首次导出与上游同字节，之后上游逐次叠空格而 Lite 恒定。
{
  const ndjson = [
    '{"id":841172,"classID":11534,"name":" ME网络元件 ","englishName":"ME Cell","registerName":"ae2:cell",' +
      '"type":"Item","maxStackSize":64,"maxDurability":0,"OredictList":"c:cells,ae2:cell",' +
      '"smallIcon":"data:image/png;base64,AAAA","largeIcon":"data:image/png;base64,BBBB","extraKey":true}',
  ].join("\n");
  const items1 = (await parseItemText(ndjson)).result ?? [];
  const export1 = exportItemsNdjson(items1);
  const items2 = (await parseItemText(export1)).result ?? [];
  const out = items2[0];
  ok(!("extraKey" in out) && !("id" in out) && !("classID" in out), "导出投影：白名单外字段剥除");
  ok(
    items1[0].OredictList === "[c:cells,ae2:cell]" &&
      export1.includes('"OredictList":"[c:cells, ae2:cell]"') &&
      out.OredictList === "[c:cells,ae2:cell]",
    "导出投影：导入括号正典 → 导出逗号+单空格 → 重导入回正典（闭环）",
    `${items1[0].OredictList} → ${export1.match(/"OredictList":"[^"]*"/)?.[0]} → ${out.OredictList}`,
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
  // 字节级幂等：导出 → 解析 → 再导出，逐字节一致
  const export2 = exportItemsNdjson(items2);
  ok(
    export1 === export2,
    "round-trip：导出字节级幂等",
    `${JSON.stringify(export1)} vs ${JSON.stringify(export2)}`,
  );
  // 历史叠坏数据修复：已带双空格的列表，下次导出回归单空格
  const repaired = convertToImportableFormat({ name: "x", OredictList: "c:a,  c:b" }).OredictList;
  ok(repaired === "c:a, c:b", "归一化：历史双空格在下次导出时修复", repaired);
  // 幂等：已归一化的列表重复转换不再变化
  const twice = convertToImportableFormat({
    name: "x",
    OredictList: convertToImportableFormat({ name: "x", OredictList: "c:a,c:b" }).OredictList,
  }).OredictList;
  ok(twice === "c:a, c:b", "归一化幂等：重复导出不再变化", twice);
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

// ── 7.5 导入编排：skip 行不落盘 + 通知文案 skip 子句（上游 4e31a74）──
{
  const store = new Map<string, Item[]>();
  const repo: JsonFrameRepo<Item> = {
    listFilename: async () => [...store.keys()],
    write: async (name, data) => void store.set(name, data),
  };
  const notices: string[] = [];
  const ndjson = '{"name":"石头","kind":"item"}\n{"name":"僵尸","kind":"entity"}';
  const r = await importFromText(repo, ndjson, "maex.json", {
    purifyKeys: Values.importableKeys as string[],
    parse: (t) => parseItemText(t),
    notify: (m) => notices.push(m),
  });
  ok(
    r.skip === 1 && store.get("maex.json")?.length === 1,
    "导入编排：skip 行不落盘",
    JSON.stringify(r),
  );
  ok(
    notices[0] ===
      "已读取并保存为 maex.json，其中 1 条解析成功，0 条解析失败，1 条非本类型的记录已跳过。",
    "导入编排：通知文案含 skip 子句",
    notices[0],
  );
}

// ── 8. purifyData 直测 ──
{
  const p = purifyData({ a: 1, b: "x", c: null }, ["a", "c"]);
  ok(JSON.stringify(p) === '{"a":1,"c":null}', "白名单纯化：保留声明字段含空值");
}

// ── 9. 语料扫测（JSON-Sample 三套；目录不存在则跳过，不依赖用户本机路径）──
const CORPUS =
  process.env.MCMODDER_JSON_SAMPLE ??
  resolve(dirname(fileURLToPath(import.meta.url)), "../../../mcmodder-e2e/JSON-Sample");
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
      const r = await parseItemText(text, (e) => errors.push(e));
      ok(
        r.success + r.fail + (r.skip ?? 0) === lineCount,
        `${group}/${file}: 行数守恒（成功 ${r.success} + 失败 ${r.fail} + 跳过 ${r.skip ?? 0} = ${lineCount}）`,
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
      const items2 = (await parseItemText(export1)).result ?? [];
      const export2 = exportItemsNdjson(items2);
      // 字节级往返幂等（OredictList 归一化后成立，见第 4 节）；首轮导出相对原始
      // 语料的合法变化：白名单投影、旧格式迁移、图标补前缀、OredictList 归一化。
      // 已知首轮循环例外（计数在案）：矿词缺席行——导出投影把缺席写成空串，重导入
      // normalize 把空串归一为 "[]"（上游一致；次轮起稳定）。IRR 耐久 −1 曾是例外，
      // 2026-11-30 导出回写 +1 互逆修复后严格幂等恢复（见 §3.5 损耗值往返）。
      const lines1 = export1.split("\r\n");
      const lines2 = export2.split("\r\n");
      let emptyOredictRows = 0;
      const stable =
        lines1.length === lines2.length &&
        lines1.every((line, i) => {
          if (line === lines2[i]) return true;
          const a = JSON.parse(line) as Record<string, unknown>;
          const b = JSON.parse(lines2[i]) as Record<string, unknown>;
          const keys = Object.keys(a);
          if (keys.length !== Object.keys(b).length || keys.some((k) => !(k in b))) return false;
          return keys
            .filter((k) => a[k] !== b[k])
            .every((k) => {
              if (k === "OredictList" && a.OredictList === "" && b.OredictList === "[]") {
                emptyOredictRows++;
                return true;
              }
              return false;
            });
        });
      ok(items2.length === (r.result?.length ?? 0), `${group}/${file}: round-trip 行数守恒`);
      ok(
        stable,
        `${group}/${file}: round-trip 字节级幂等${
          emptyOredictRows ? `（矿词空串→[] 例外 ${emptyOredictRows} 行）` : ""
        }`,
      );
      passed++;
    }
  }
}

/* 矿词徽标 HTML：entry 来自用户 JSON（OredictList），href 与文本都必须转义
   （2026-12-03 实证属性注入：引号逃出 href 可挂 onmouseover）。 */
{
  const evil = 'x" onmouseover="window.__xss=1" x="';
  const badge = Utils.oredictBadgeHTML(evil);
  ok(!badge.includes('" onmouseover="'), "矿词徽标：引号不能逃出 href 属性");
  ok(
    badge.includes(`href="${Values.hostname}/oredict/x&quot;`),
    "矿词徽标：href 仍是站内矿词 URL 且引号已转义",
  );
  ok(badge.includes("&quot; onmouseover=&quot;"), "矿词徽标：文本以转义实体显示");
}

/* ── 6. 仓储内部字段隔离（上游 07a54da）：toPublicData / toStorageRow / readSearchEntries ── */
{
  class ExposedIDBHelper extends IDBRepository<Item> {
    static publicData<R extends object>(row: R) {
      return IDBRepository.toPublicData(row);
    }
    static storageRow<R extends object>(row: R, filename: string) {
      return IDBRepository.toStorageRow(row, filename);
    }
  }

  const rawRow = {
    id: 5281,
    name: "锡矿石",
    _filename: "old.json",
    _primaryKey: 42,
  };
  const pub = ExposedIDBHelper.publicData(rawRow) as Record<string, unknown>;
  ok(
    !("_filename" in pub) && !("_primaryKey" in pub) && pub.id === 5281,
    "IDBRepository.toPublicData：剥除 _filename / _primaryKey",
  );
  ok(
    rawRow._filename === "old.json" && rawRow._primaryKey === 42,
    "IDBRepository.toPublicData：不修改原始行",
  );

  // 模拟重命名/复制写入：入参即便携带旧 _primaryKey / _filename，落盘行必须删 _primaryKey 且不改入参
  const storage = ExposedIDBHelper.storageRow(rawRow, "new.json") as Record<string, unknown>;
  ok(
    storage._filename === "new.json" && !("_primaryKey" in storage) && storage.id === 5281,
    "IDBRepository.toStorageRow：写入行重写 _filename 并剔除 _primaryKey",
  );
  ok(
    rawRow._filename === "old.json" && rawRow._primaryKey === 42,
    "IDBRepository.toStorageRow：不修改调用方入参",
  );

  // GM Storage 检索面：readSearchText 不暴露 _primaryKey，readSearchEntries 将主键与物品分离
  const store: Record<string, Record<string, Item[]>> = {
    mcmodderJsonStorage: {
      "test.json": [
        { id: 101, name: "铁锭" },
        { id: 102, name: "金锭" },
      ],
    },
  };
  const fakeConfigs = {
    getAll: (key: string) => store[key],
    get: (key: string, file: string) => store[key]?.[file],
    setAll: (key: string, val: Record<string, Item[]>) => {
      store[key] = val;
    },
  } as unknown as ConfigRepository;
  const gmRepo = new ItemGMStorageRepository(fakeConfigs);
  const searchItems = await gmRepo.readSearchText("test.json");
  ok(
    searchItems.length === 2 &&
      searchItems.every((item) => !("_primaryKey" in item) && !("_filename" in item)),
    "ItemGMStorageRepository.readSearchText：返回干净 Item[] 不含内部键",
  );
  const entries = await gmRepo.readSearchEntries("test.json");
  ok(
    entries.length === 2 &&
      entries[0].primaryKey === "test.json/0" &&
      entries[1].primaryKey === "test.json/1" &&
      entries[0].item.name === "铁锭" &&
      !("_primaryKey" in entries[0].item),
    "ItemGMStorageRepository.readSearchEntries：主键与干净物品分开返回",
  );
}

console.log(`jsonframe 数据面逻辑测试：${passed} 断言全通过`);
