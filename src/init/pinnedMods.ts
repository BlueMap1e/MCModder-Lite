/**
 * 置顶模组工作台的纯决策层：ID 串解析、集合切换、判定。
 *
 * 不碰 DOM / GM 存储，供 HomePageInit、设置面板编辑器与逻辑测试共用。
 * 存储格式 = 逗号分隔的模组 ID 串（顺序即置顶顺序）。
 */

/** 解析置顶 ID 串：剔除空白与非法项，保序去重。
 *
 * 存储正式形态是逗号串；这里同时接受数组（旧草稿 / 手工导入的形态），并对其余
 * 非字符串值返回空集——置顶列表是附加数据，损坏时不能拖垮最近浏览的渲染。 */
export function parsePinnedIds(raw: unknown): number[] {
  const text = Array.isArray(raw) ? raw.join(",") : typeof raw === "string" ? raw : "";
  const out: number[] = [];
  for (const part of text.split(",")) {
    const id = Number(part.trim());
    if (Number.isInteger(id) && id > 0 && !out.includes(id)) out.push(id);
  }
  return out;
}

/** 置顶集合切换某模组。不可变：getSettings 返回活缓存对象，先拷贝再改。 */
export function togglePinnedId(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** 是否已置顶 */
export function isPinned(ids: number[], id: number): boolean {
  return ids.includes(id);
}
