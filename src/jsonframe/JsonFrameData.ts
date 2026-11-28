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
 * 物品 NDJSON 逐行解析（上游 ItemJsonFrame.parseText @override）：
 * - 每行一个独立 JSON 对象（游戏内导出/LMS 的实际形态），空行跳过；
 * - 旧格式别名迁移：`maxStacksSize` → `maxStackSize`、`CreativeTabName` → `creativeTabName`；
 * - 图标字段经 `appendBase64ImgPrefix` 补 Base64 data-URL 前缀；
 * - 只把**第一条**解析错误交给 `onError`（上游原话「要不然卡死了」），其余计入 `fail`。
 */
export function parseItemText(text: string, onError?: (err: unknown) => void): ParseResult<Item> {
  let success = 0,
    fail = 0;
  const save: Item[] = [];
  for (let entry of text.split("\n")) {
    entry = entry.trim();
    if (!entry) continue;
    try {
      const data = JSON.parse(entry) as UnpurifiedItem;
      if (Object.hasOwn(data, "maxStacksSize")) {
        data.maxStackSize = data.maxStacksSize;
        delete data.maxStacksSize;
      }
      if (Object.hasOwn(data, "CreativeTabName")) {
        data.creativeTabName = data.CreativeTabName;
        delete data.CreativeTabName;
      }
      data.smallIcon = Utils.appendBase64ImgPrefix(data.smallIcon);
      data.largeIcon = Utils.appendBase64ImgPrefix(data.largeIcon);
      success++;
      save.push(data);
    } catch (err) {
      if (!fail) {
        onError?.(err);
      }
      fail++;
    }
  }
  return { success, fail, result: save };
}

/**
 * 导出投影（上游 ItemJsonFrame.convertToImportableFormat）：
 * - 只保留 `Values.importableKeys` 白名单字段；
 * - `undefined` / `null` / `NaN` 一律落为空字符串；
 * - `OredictList` 归一化为「逗号 + 单空格」分隔；图标字段剥掉 Base64 前缀（与解析
 *   侧的补前缀互逆，导出文件因此保持游戏导出工具可再读取的裸 Base64 形态）。
 *
 * **有意偏离上游**（2026-11-28 用户裁定）：上游对 `OredictList` 做
 * `replaceAll(",", ", ")`，不幂等——已带空格的列表每导出一次多叠一层空格
 * （`"c:a, c:b"` → `"c:a,  c:b"` → …）。本模块改为 split/trim/join 归一化，
 * 幂等，且能把历史已叠坏的多空格在下次导出时修复。对账时注意：导出字节在
 * 本字段与上游不同。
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
 */
export async function importFromText<T extends object>(
  repo: JsonFrameRepo<T>,
  text: string,
  saveAs: string,
  opts: {
    purifyKeys: string[];
    parse?: (text: string) => ParseResult<T>;
    notify?: (message: string) => void;
  },
): Promise<{ savedAs?: string; success: number; fail: number }> {
  const existing = await repo.listFilename();
  const name = getUniqueRegulatedFileName(saveAs, existing);
  const { success, fail, result } = opts.parse ? opts.parse(text) : parseText<T>(text, undefined);
  if (success) {
    const purified = result!.map((e) => purifyData(e, opts.purifyKeys));
    await repo.write(name, purified);
    opts.notify?.(`已读取并保存为 ${name}，其中 ${success} 条解析成功，${fail} 条解析失败。`);
    return { savedAs: name, success, fail };
  }
  return { success, fail };
}
