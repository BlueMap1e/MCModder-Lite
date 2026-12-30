import Pinyin from "pinyin-match";

/** 参与加权的字段（与 `bonusFieldFactors` 一一对应） */
export const bonusFields = [
  "name",
  "englishName",
  "registerName",
  "className",
  "classEname",
] as const;

/** 各字段的加权系数：名称 > 英文名/注册名/模组名 > 模组英文名 */
const bonusFieldFactors = [2, 1, 1, 1, 0.5] as const;

/** 前缀命中（命中位置在字段开头）的额外倍率 */
const prefixFactor = 2;

export interface AutoLinkPageContext {
  classID?: number;
  className?: string;
  classEname?: string;
}

export interface AutoLinkRelationLookup {
  getAsNumberList(
    key: "modDependences_v2" | "modExpansions_v2",
    subKey: string,
  ): number[] | undefined;
}

/**
 * 关键词匹配打分：
 * - 关键词等于条目 ID 时 +50 并标记 isAbsoluteMatches；
 * - 对每个加权字段做拼音/大小写不敏感匹配，命中得分 =
 *   字段系数 × (是否前缀命中 ? prefixFactor : 1) × (1 + 命中长度占比)；
 * - 关键词等于模组缩写的（不区分大小写）直接视为同模组命中（isModMatches）。
 * 返回总分（0 表示一个关键词都没命中，该条目将被过滤）及命中标记与范围。
 */
export function evaluateKeywords(item: Item, keywords: string[]) {
  let totalScore = 0;
  let isAbsoluteMatches = false;
  let isModMatches = false;
  const ranges: Partial<Record<(typeof bonusFields)[number], [number, number][]>> = {};
  keywords.forEach((keyword) => {
    if (Number(keyword) === item.id) {
      totalScore += 50;
      isAbsoluteMatches = true;
    }
    keyword = keyword.toLowerCase();

    bonusFields.forEach((field, index) => {
      const factor = bonusFieldFactors[index];
      const content = item[field]?.toLowerCase();
      if (content === undefined) {
        return;
      }
      const range = Pinyin.match(content, keyword);
      if (range === false) {
        return;
      }
      range[1]++; // 闭区间改成左闭右开
      let rangeList = ranges[field];
      if (rangeList === undefined) {
        rangeList = [];
        ranges[field] = rangeList;
      }
      rangeList.push(range);
      const matchLength = range[1] - range[0];
      const posBonus = factor * (range[0] === 0 ? prefixFactor : 1);
      totalScore += posBonus * (1 + (2 * matchLength) / content.length);
    });

    // 模组缩写要求完全匹配，此时直接视为 mod-matches
    if (keyword === item.classAbbr?.toLowerCase()) {
      isModMatches = true;
      totalScore += 0.01;
    }
  });
  return {
    totalScore,
    isAbsoluteMatches,
    isModMatches,
    ranges,
  };
}

/**
 * 计算单个物品条目的匹配度并组装结果条目。
 * 仅在至少命中一个关键词时继续加权：
 * - 原版物品（classID === 1）+8；
 * - 同模组（isModMatches）+20，前置/附属模组各 +15；
 * - 未知 classID 时退化为按模组名/英文名字符串比较判断同模组。
 */
export function evaluateItemMatchRate(
  item: Item,
  baseMatchScore = 0,
  keywords?: string[],
  pageContext: AutoLinkPageContext = {},
  relationLookup?: AutoLinkRelationLookup,
): AutoLinkItemEntry {
  let totalScore = 0;
  const tag: AutoLinkSearchTag = {
    matchScore: baseMatchScore,
    isAbsoluteMatches: false,
    isModMatches: false,
    isModVanilla: false,
    isModExpansionMatches: false,
    isModDependenceMatches: false,
  };

  if (keywords !== undefined) {
    const {
      totalScore: keywordMatchScore,
      isAbsoluteMatches,
      isModMatches,
      ranges,
    } = evaluateKeywords(item, keywords);
    totalScore += keywordMatchScore;
    tag.isAbsoluteMatches = isAbsoluteMatches;
    tag.isModMatches = isModMatches;
    tag.ranges = ranges;
  }

  // 至少匹配到一个关键词才会出现在检索结果
  if (totalScore) {
    // 提升原版物品权重
    if (item.classID === 1) {
      totalScore += 8;
      tag.isModVanilla = true;
    }

    if (pageContext.classID !== undefined && !Number.isNaN(pageContext.classID)) {
      const classID = pageContext.classID;
      const isInvalidClassID = typeof item.classID !== "number" || Number.isNaN(item.classID);

      // 遇到未知 classID 时，fallback 到传统字符串比较
      let isModMatches = tag.isModMatches;
      if (!isModMatches && isInvalidClassID) {
        if (
          (pageContext.className && item.className === pageContext.className) ||
          (pageContext.classEname && item.classEname === pageContext.classEname)
        ) {
          isModMatches = true;
        }
      } else if (!isModMatches && item.classID === classID) {
        isModMatches = true;
      }

      // 提升本模组物品权重
      if (isModMatches) {
        totalScore += 20;
        tag.isModMatches = true;
      }

      // 提升前置与附属模组物品权重（记录以当前模组 classID 为键，值为前置/拓展模组 ID 列表）
      const pageClassKey = String(classID);
      if (
        !isInvalidClassID &&
        relationLookup?.getAsNumberList("modDependences_v2", pageClassKey)?.includes(item.classID)
      ) {
        totalScore += 15;
        tag.isModDependenceMatches = true;
      } else if (
        !isInvalidClassID &&
        relationLookup?.getAsNumberList("modExpansions_v2", pageClassKey)?.includes(item.classID)
      ) {
        totalScore += 15;
        tag.isModExpansionMatches = true;
      }
    }
  }

  tag.matchScore += totalScore;
  return {
    type: "item",
    data: item,
    searchTag: tag,
  };
}
