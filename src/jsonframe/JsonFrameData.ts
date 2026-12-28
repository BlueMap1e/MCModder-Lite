import type { AppRepository } from "./repository/AppRepository.ts";
import { Utils } from "../Utils.ts";
import { Values } from "../Values.ts";

/**
 * jsonframe 数据面：解析 / 白名单纯化 / 唯一文件名 / 导出投影与 NDJSON 序列化。
 * 2026-11-28 第 2 步自上游 b9d7469 忠实移植（第 2 步 = 数据面等效，行为探针在
 * `scripts/logic-tests/jsonframe-data.ts`）。
 *
 * 上游把这些算法嵌在 JsonFrame.vue / ItemJsonFrame.vue 组件里；Lite 侧 GUI 自研
 * （第 3 步），故按「算法忠实、宿主解耦」抽为纯模块：GUI 交互点（解析错误提示、
 * 通知文案）以回调注入，浏览器无关，plain node 下可测。
 *
 * 算法对照（上游 → 本模块）：
 * - JsonFrame.parseText                     → `parseText`（整体 JSON 数组解析）
 * - ItemJsonFrame.parseText（@override）    → `parseItemText`（NDJSON 逐行 + 旧格式
 *   别名迁移 + 图标 Base64 前缀补全——LMS 旧导出格式的兼容层）
 * - Utils.parseOredictList（4e31a74）       → `parseOredictList`（矿词串容错解析）
 * - Utils.normalizeExportedItem（4e31a74 引入、6e77845 上移）→ `normalizeExportedItem`
 *   （多导出器归一化：IRR / IconR v2 / Darknight / MAEx / LMS）
 * - JsonFrame.purifyData                    → `purifyData`（allowedKeys 白名单投影）
 * - JsonFrame.getUniqueRegulatedFileName    → `getUniqueRegulatedFileName`
 * - ItemJsonFrame.convertToImportableFormat → `convertToImportableFormat`（导出投影）
 * - ItemJsonFrame.onCommonExportClick       → `exportItemsNdjson`（CRLF NDJSON 序列化）
 * - JsonFrame.importFromText                → `importFromText`（导入编排，仓储以参数注入）
 */

/** 解析结果：`success`/`fail` 语义随解析器不同——整体解析按「文件」计数，NDJSON 按行计数 */
export interface ParseResult<T> {
  success: number;
  fail: number;
  /** 识别出但不属于本文件类型的记录数（如 MAEx 合并文件中的实体/效果/流体行） */
  skip?: number;
  result?: T[];
}

/** jsonframe 仓储面：`AppRepository` 的结构化子集，导入编排只依赖这几个方法 */
export type JsonFrameRepo<T extends object> = Pick<AppRepository<T>, "write" | "listFilename">;

/**
 * 整体解析（上游 JsonFrame.parseText）：文件即单个 JSON 数组，整体成功计 1、失败计 0。
 * 解析异常经 `onError` 上报（上游在该回调里弹 swal，本模块不耦合 UI）。
 */
export function parseText<T>(text: string, onError?: (err: unknown) => void): ParseResult<T> {
  let success = 0,
    fail = 0,
    save: T[] | undefined;
  try {
    save = JSON.parse(text);
    success = 1;
  } catch (err) {
    onError?.(err);
    fail = 1;
  }
  return { success, fail, result: save };
}

/** 白名单投影（上游 JsonFrame.purifyData）：只保留 `allowedKeys` 里声明过的字段 */
export function purifyData<T extends object>(data: T, allowedKeys: string[]): T {
  return Object.fromEntries(Object.entries(data).filter(([key]) => allowedKeys.includes(key))) as T;
}

/**
 * 唯一化 regulated 文件名（上游 JsonFrame.getUniqueRegulatedFileName）：
 * 与既有名单冲突时追加 `(2)`、`(3)`… 后缀（保留扩展名）。
 */
export function getUniqueRegulatedFileName(name: string, existing: string[]): string {
  let regulated = Utils.regulateFileName(name);
  if (existing.includes(regulated)) {
    let i = 2;
    const dot = regulated.lastIndexOf(".");
    const main = regulated.slice(0, dot);
    const extension = regulated.slice(dot + 1);
    let newName = `${main}(${i}).${extension}`;
    while (existing.includes(newName)) {
      i++;
      newName = `${main}(${i}).${extension}`;
    }
    regulated = newName;
  }
  return regulated;
}

/**
 * 解析矿物词典/物品标签的序列化字符串（如 `[minecraft:planks,forge:ingots/gold]`）。
 * 上游 4e31a74：兼容各导出器的差异——允许逗号后带空格（IRR、IconR 的 Forge 移植）、
 * 首尾多余空白，缺少方括号时也能解析；空串与 `[]` 都返回空数组。
 */
export function parseOredictList(serialized?: string): string[] {
  if (!serialized) return [];
  const inner =
    serialized.startsWith("[") && serialized.endsWith("]") ? serialized.slice(1, -1) : serialized;
  return inner
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/** 图标缩放回调：默认在浏览器端调用 canvas 最近邻缩放，无 DOM 的纯逻辑测试环境原样透传 */
export type IconResizeFn = (dataUrl: string, size: number) => Promise<string>;

async function defaultResizeIcon(dataUrl: string, size: number): Promise<string> {
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return dataUrl;
  }
  return Utils.resizeImageNearestIfNeeded(dataUrl, size);
}

/**
 * 把各导出器生成的一行数据归一化为脚本内部的 `Item` 字段（上游 4e31a74 引入、
 * 6e77845 上移 Utils；此处随数据面落位，供解析与后续编辑页消费端共用）。
 * 导出器之间的差异（格式对照基准见 `docs/export-json-format.md`）：
 * - IRR、IconR 的 Forge 移植：`maxStacksSize`、`CreativeTabName`，标签以 `", "` 分隔；
 * - IconR v2（Fabric）：堆叠数与耐久是字符串，标签是数组形式的 `TagList`，
 *   且 `type` 恒为 `Item`（方块也如此，此处无法区分）；
 * - Darknight 的移植：不输出创造模式物品栏名称，`creativeTabName` 留空即可；
 * - MAEx：`<ns>_all.json` 混有实体/效果/流体记录，由 `kind` 区分；
 * - 实体导出行（IRR / MAEx）：`Englishname` → `englishName`，`Icon` → 128×128 `largeIcon`，
 *   `smallIcon` 强制清空（忽略 `IconSmall`）。
 */
export async function normalizeExportedItem(
  data: UnpurifiedItem,
  resizeIcon: IconResizeFn = defaultResizeIcon,
): Promise<Item> {
  if (data.maxStacksSize !== undefined) {
    data.maxStackSize = data.maxStacksSize;
    delete data.maxStacksSize;
  }
  if (data.CreativeTabName !== undefined) {
    data.creativeTabName = data.CreativeTabName;
    delete data.CreativeTabName;
  }
  // IRR 与 MAEx 的实体导出把英文名写作 `Englishname`
  if (data.Englishname !== undefined) {
    data.englishName = data.Englishname;
    delete data.Englishname;
  }
  const toNumber = (value?: string | number) => {
    if (value === undefined || value === "") return undefined;
    const num = Number(value);
    return Number.isNaN(num) ? undefined : num;
  };
  // IconR v2 把数值序列化成字符串，解析失败或为空时删掉该字段，避免把脏数据写进资料
  const maxStackSize = toNumber(data.maxStackSize);
  if (maxStackSize === undefined) delete data.maxStackSize;
  else data.maxStackSize = maxStackSize;
  const maxDurability = toNumber(data.maxDurability);
  if (maxDurability === undefined) delete data.maxDurability;
  else data.maxDurability = maxDurability;
  const metadata = toNumber(data.metadata);
  if (metadata === undefined) delete data.metadata;
  else data.metadata = metadata;
  // IRR（及其前身 IR）沿用 1.12 的「损耗值」语义：maxDurability = getMaxDamage() + 1，
  // 不可损伤物品也会写成 1；而百科的「最大耐久」就是 getMaxDamage()。
  // 带 metadata 的行只可能来自 1.12 系导出器，据此回退一位。
  if (metadata !== undefined && maxDurability !== undefined)
    data.maxDurability = Math.max(0, maxDurability - 1);

  // IconR v2 用 `TagList` 数组代替 `OredictList` 字符串
  const tagList = data.TagList;
  if (tagList !== undefined) {
    data.OredictList = `[${(tagList instanceof Array ? tagList : parseOredictList(tagList))
      .map((tag) => tag.trim())
      .filter(Boolean)
      .join(",")}]`;
    delete data.TagList;
  }
  // 统一去除逗号后的空格（IRR 与 IconR 的 Forge 移植会带空格）；正典形态随上游 = 逗号无空格
  if (data.OredictList !== undefined)
    data.OredictList = `[${parseOredictList(data.OredictList).join(",")}]`;

  // 实体（生物）图标：IRR 输出 200×200 的 `Icon`，MAEx 等还额外输出被忽略的 `IconSmall`
  const hasIconField =
    Object.prototype.hasOwnProperty.call(data, "Icon") ||
    Object.prototype.hasOwnProperty.call(data, "IconSmall");
  const icon = typeof data.Icon === "string" ? data.Icon.trim() : "";
  delete data.Icon;
  delete data.IconSmall;
  if (hasIconField || data.kind === "entity") {
    // 生物没有小图标，即使导出行里带了 IconSmall 也不保留
    data.smallIcon = "";
  }
  if (icon) {
    const dataUrl = Utils.appendBase64ImgPrefix(icon)!;
    try {
      data.largeIcon = await resizeIcon(dataUrl, 128);
    } catch (err) {
      console.warn("[Mcmodder] 图标缩放失败，保留原图标: ", err);
      data.largeIcon = dataUrl;
    }
  }
  return data as Item;
}

/**
 * 物品 NDJSON 逐行解析（上游 ItemJsonFrame.parseText @override）：
 * - 每行一个独立 JSON 对象（游戏内导出/LMS 的实际形态），空行跳过；
 * - 行数据经 `normalizeExportedItem` 归一化（旧格式别名迁移 + 多导出器适配，
 *   `kind` 非物品的行计入 `skip`——MAEx 合并文件的实体/效果/流体行）；
 * - 图标字段经 `appendBase64ImgPrefix` 补 Base64 data-URL 前缀；
 * - 只把**第一条**解析错误交给 `onError`（上游原话「要不然卡死了」），其余计入 `fail`。
 */
export async function parseItemText(
  text: string,
  onError?: (err: unknown) => void,
  resizeIcon?: IconResizeFn,
): Promise<ParseResult<Item>> {
  let success = 0,
    fail = 0,
    skip = 0;
  const save: Item[] = [];
  for (let entry of text.split("\n")) {
    entry = entry.trim();
    if (!entry) continue;
    try {
      const data = JSON.parse(entry) as UnpurifiedItem;
      if (data.kind && data.kind !== "item") {
        // MAEx 的合并文件：实体/效果/流体的行不属于物品
        skip++;
        continue;
      }
      const item = await normalizeExportedItem(data, resizeIcon);
      item.smallIcon = Utils.appendBase64ImgPrefix(item.smallIcon);
      item.largeIcon = Utils.appendBase64ImgPrefix(item.largeIcon);
      success++;
      save.push(item);
    } catch (err) {
      if (!fail) {
        onError?.(err);
      }
      fail++;
    }
  }
  return { success, fail, skip, result: save };
}

/**
 * 导出投影（上游 ItemJsonFrame.convertToImportableFormat）：
 * - 只保留 `Values.importableKeys` 白名单字段；
 * - `undefined` / `null` / `NaN` 一律落为空字符串；
 * - `OredictList` 归一化为「逗号 + 单空格」分隔；图标字段剥掉 Base64 前缀（与解析
 *   侧的补前缀互逆，导出文件因此保持游戏导出工具可再读取的裸 Base64 形态）。
 *
 * **有意偏离上游**（2026-11-28 用户裁定；2026-11-30 对账复核后仍然成立）：上游本函数
 * 对 `OredictList` 做 `replaceAll(",", ", ")`，不幂等——已带空格的列表每导出一次多叠
 * 一层空格（`"[c:a,b]"` → `"[c:a, b]"` → `"[c:a,  b]"` → …）。上游 4e31a74 幂等化的
 * 是另外两处（导入侧 `normalizeExportedItem` 与编辑页 `data["oredict"]`），本函数至今
 * 未动，偏离继续有效：本模块 split/trim/join 归一化幂等，首次导出与上游同字节，之后
 * 上游继续叠空格而本模块恒定「逗号 + 单空格」，且能把历史已叠坏的多空格在下次导出时
 * 修复。注意与导入正典形态（逗号无空格，见 `normalizeExportedItem`）的本字段往返：
 * 导出带空格形态是游戏导出工具的历史格式，重导入两侧解析器均容错。
 *
 * **第二处有意偏离上游**（2026-11-30）：`metadata` 行（即 IRR 1.12 系导出）的
 * `maxDurability` 回写损耗值形态（+1），与导入侧 −1 互逆，修上游「重导入逐轮扣
 * 耐久」同病（上游导出原样回写已还原值且保留 metadata）。明细节见函数体尾注。
 */
export function convertToImportableFormat(data: Partial<Item>): Item {
  const entry: Record<string, unknown> = {};
  for (const key of Values.importableKeys) {
    const raw = data[key];
    const value =
      raw === undefined || raw === null || (typeof raw === "number" && isNaN(raw)) ? "" : raw;
    switch (key) {
      case "OredictList":
        entry[key] = value
          .toString()
          .split(",")
          .map((piece) => piece.trim())
          .filter(Boolean)
          .join(", ");
        break;
      case "smallIcon":
      case "largeIcon":
        entry[key] = typeof value === "string" ? Utils.removeBase64ImgPrefix(value) : String(value);
        break;
      default:
        entry[key] = value;
    }
  }
  // IRR 损耗值往返（上游同病修复，2026-11-30 用户裁定 Lite 先修、有空整理上游 PR）：
  // 导入侧对 metadata 行回退一位耐久（损耗值 getMaxDamage()+1 → getMaxDamage()），
  // 而导出原样回写已还原值且保留 metadata——重导入被误判为新鲜 1.12 导出，再扣一位，
  // 每轮导出→导入循环耐久递减。此处对 metadata 行回写损耗值形态（+1），与导入 −1
  // 互逆：重导入字节稳定，导出文件也回到 IRR 文件惯例（原文件即 +1 形态）。
  // 仅数值形态回写；metadata/maxDurability 为空串（缺席投影）的行不碰——与导入侧
  // toNumber 的缺席语义对称（NaN metadata 已投影为空串，同样不触发）。
  if (typeof entry.metadata === "number" && typeof entry.maxDurability === "number")
    entry.maxDurability += 1;
  return entry as unknown as Item;
}

/**
 * NDJSON 导出序列化（上游 ItemJsonFrame.onCommonExportClick）：
 * 逐行一个单对象 JSON，行间 CRLF，文件尾带 CRLF。
 */
export function exportItemsNdjson(items: ItemList): string {
  const content: string[] = items.map((e) => JSON.stringify(convertToImportableFormat(e)));
  return `${content.join("\r\n")}\r\n`;
}

/**
 * 导入编排（上游 JsonFrame.importFromText）：唯一化文件名 → 解析 → 白名单纯化 → 落盘。
 * 解析失败（`success === 0`）时与上游一致：静默返回、不写盘、不通知。
 *
 * @param repo   仓储面（真实调用传 `IDBRepository`/`ItemIDBRepository`；测试可传内存桩）
 * @param opts.parse      行级解析器覆写（物品线传 `parseItemText`，与上游 @override 同构）
 * @param opts.notify     成功通知回调（上游为 `Utils.commonMsg`，文案逐字保留）
 * @param opts.onProgress 落盘进度回调（`0` ~ `1`，透传给仓储的 `write`）：大文件带图标时
 *                        IDB 写入要分片跑好几秒，GUI 用它喂状态行
 */
export async function importFromText<T extends object>(
  repo: JsonFrameRepo<T>,
  text: string,
  saveAs: string,
  opts: {
    purifyKeys: string[];
    parse?: (text: string) => ParseResult<T> | Promise<ParseResult<T>>;
    notify?: (message: string) => void;
    onProgress?: (progress: number) => void;
  },
): Promise<{ savedAs?: string; success: number; fail: number; skip: number }> {
  const existing = await repo.listFilename();
  const name = getUniqueRegulatedFileName(saveAs, existing);
  const {
    success,
    fail,
    skip = 0,
    result,
  } = await (opts.parse ? opts.parse(text) : parseText<T>(text, undefined));
  if (success) {
    const purified = result!.map((e) => purifyData(e, opts.purifyKeys));
    await repo.write(name, purified, opts.onProgress);
    opts.notify?.(
      `已读取并保存为 ${name}，其中 ${success} 条解析成功，${fail} 条解析失败${
        skip ? `，${skip} 条非本类型的记录已跳过` : ""
      }。`,
    );
    return { savedAs: name, success, fail, skip };
  }
  return { success, fail, skip };
}
