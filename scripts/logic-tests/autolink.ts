/**
 * 自动链接评分与模组关系加权纯逻辑测试（Wave 0 D-06 回归防线）。
 *
 * 被测对象 = `src/vue/components/autolink/autolinkScoring.ts`：
 * 1. `evaluateKeywords`：精确 ID 命中、拼音/前缀加权、模组缩写匹配与零命中归零；
 * 2. `evaluateItemMatchRate`：原版 +8、同模组 +20（含未知 classID 按名称兜底）、
 *    前置模组 +15（`modDependences_v2[pageClassID]` 包含 `item.classID`）、
 *    拓展模组 +15（`modExpansions_v2[pageClassID]` 包含 `item.classID`），
 *    以及旧版键值倒置不再误触发、零分条目不白拿关系加权。
 *
 * 运行 `npx tsx --tsconfig tsconfig.test.json scripts/logic-tests/autolink.ts`。
 */

import {
  evaluateItemMatchRate,
  evaluateKeywords,
  type AutoLinkRelationLookup,
} from "../../src/vue/components/autolink/autolinkScoring.ts";

let passed = 0;
function ok(cond: unknown, name: string, detail = ""): asserts cond {
  if (!cond) throw new Error(`FAIL ${name}${detail ? " —— " + detail : ""}`);
  passed++;
  console.log(`  PASS ${name}`);
}

function makeItem(id: number, overrides: Partial<Item> = {}): Item {
  return {
    id,
    classID: 100,
    name: `测试物品${id}`,
    ...overrides,
  };
}

function makeRelations(
  deps: Record<string, number[]> = {},
  exps: Record<string, number[]> = {},
): AutoLinkRelationLookup {
  return {
    getAsNumberList(key, subKey) {
      if (key === "modDependences_v2") return deps[subKey];
      if (key === "modExpansions_v2") return exps[subKey];
      return undefined;
    },
  };
}

// 1. 关键词匹配与前缀/拼音加权
{
  const idMatch = evaluateKeywords(makeItem(12345, { name: "能量导管" }), ["12345"]);
  ok(idMatch.isAbsoluteMatches && idMatch.totalScore >= 50, "精确 ID 命中 +50 且置位绝对匹配");

  const prefix = evaluateKeywords(makeItem(1, { name: "能量核心" }), ["能量"]);
  const middle = evaluateKeywords(makeItem(2, { name: "高级能量核心" }), ["能量"]);
  ok(prefix.totalScore > middle.totalScore, "前缀命中高于中间命中");

  const pinyin = evaluateKeywords(makeItem(3, { name: "红石比较器" }), ["hsbjq"]);
  ok(pinyin.totalScore > 0 && (pinyin.ranges.name?.length ?? 0) === 1, "拼音首字母匹配成功");

  const abbr = evaluateKeywords(makeItem(4, { name: "电容", classAbbr: "AE2" }), ["ae2"]);
  ok(abbr.isModMatches && abbr.totalScore > 0, "模组缩写不区分大小写匹配");

  const miss = evaluateKeywords(makeItem(5, { name: "铜锭" }), ["不存在的词"]);
  ok(miss.totalScore === 0, "未命中任何关键词时返回 0 分");
}

// 2. 原版 / 同模组 / 名称兜底
{
  const vanilla = evaluateItemMatchRate(makeItem(10, { classID: 1, name: "红石粉" }), 0, ["红石"], {
    classID: 200,
  });
  ok(vanilla.searchTag.isModVanilla && vanilla.searchTag.matchScore > 8, "原版物品获得 +8 加权");

  const sameMod = evaluateItemMatchRate(
    makeItem(11, { classID: 200, name: "红石接口" }),
    0,
    ["红石"],
    { classID: 200 },
  );
  ok(
    sameMod.searchTag.isModMatches && sameMod.searchTag.matchScore > vanilla.searchTag.matchScore,
    "同模组物品得分高于原版",
  );

  const fallbackByName = evaluateItemMatchRate(
    makeItem(12, { classID: Number.NaN, className: "应用能源2", name: "线缆" }),
    0,
    ["线缆"],
    { classID: 200, className: "应用能源2" },
  );
  ok(fallbackByName.searchTag.isModMatches, "未知 classID 时按模组名称兜底判同模组");
}

// 3. D-06 核心回归：前置/拓展查表方向（以当前页 classID 为键，值为前置/拓展模组列表）
{
  const relations = makeRelations(
    { "200": [301] }, // 当前编辑模组 200 的前置模组是 301
    { "200": [401] }, // 当前编辑模组 200 的拓展模组是 401
  );

  const depItem = evaluateItemMatchRate(
    makeItem(20, { classID: 301, name: "前置核心" }),
    0,
    ["核心"],
    { classID: 200 },
    relations,
  );
  ok(depItem.searchTag.isModDependenceMatches, "D-06：前置模组物品正确识别并加权");

  const expItem = evaluateItemMatchRate(
    makeItem(21, { classID: 401, name: "拓展核心" }),
    0,
    ["核心"],
    { classID: 200 },
    relations,
  );
  ok(expItem.searchTag.isModExpansionMatches, "D-06：拓展模组物品正确识别并加权");

  const unrelatedItem = evaluateItemMatchRate(
    makeItem(22, { classID: 999, name: "普通核心" }),
    0,
    ["核心"],
    { classID: 200 },
    relations,
  );
  ok(
    !unrelatedItem.searchTag.isModDependenceMatches &&
      !unrelatedItem.searchTag.isModExpansionMatches &&
      depItem.searchTag.matchScore === unrelatedItem.searchTag.matchScore + 15 &&
      expItem.searchTag.matchScore === unrelatedItem.searchTag.matchScore + 15,
    "D-06：前置/拓展物品精准比无关物品高 +15",
  );

  // 旧版键值倒置回归：若只有 item.classID(302) 指向 pageClassID(200)，不应算当前模组的前置
  const invertedRelations = makeRelations({ "302": [200] }, { "402": [200] });
  const invertedItem = evaluateItemMatchRate(
    makeItem(23, { classID: 302, name: "倒置核心" }),
    0,
    ["核心"],
    { classID: 200 },
    invertedRelations,
  );
  ok(
    !invertedItem.searchTag.isModDependenceMatches && !invertedItem.searchTag.isModExpansionMatches,
    "D-06：键值倒置方向不再误加权",
  );

  // 零分条目（未命中关键词）不获得任何模组/前置/原版加权
  const zeroMatch = evaluateItemMatchRate(
    makeItem(24, { classID: 301, name: "完全不匹配" }),
    3,
    ["不存在"],
    { classID: 200 },
    relations,
  );
  ok(
    zeroMatch.searchTag.matchScore === 3 && !zeroMatch.searchTag.isModDependenceMatches,
    "未命中关键词时不叠加关系加权",
  );
}

console.log(`\nautolink: ${passed} passed`);
