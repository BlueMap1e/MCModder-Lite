/**
 * 主页默认标签页的纯决策层：偏好归一化 + 回退链。
 *
 * 0 = 百科默认（不自动聚焦）、1 = 最近浏览、2 = 置顶模组。
 * 回退链只含 Lite 自有标签；两者都不可用时调用方保持站点默认。
 */

export type HomeFocusTarget = 0 | 1 | 2;

/** 归一化偏好：未知/缺省一律回「最近浏览」（保留 2026-12-07 已验收行为） */
export function normalizeHomeFocus(value: unknown): HomeFocusTarget {
  return value === 0 || value === 2 ? value : 1;
}

/** 聚焦回退链：所选目标优先，另一个 Lite 标签兜底；百科默认 = 空链 */
export function homeFocusOrder(pref: HomeFocusTarget): ("recents" | "pinned")[] {
  if (pref === 0) return [];
  return pref === 2 ? ["pinned", "recents"] : ["recents", "pinned"];
}
