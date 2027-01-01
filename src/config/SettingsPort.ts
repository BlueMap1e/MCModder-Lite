/**
 * 设置导出 / 导入（2026-12-02 用户立项）：把「浏览器 profile × 脚本身份」里那一份设置
 * 变成可以带走的 JSON 文件，用于重装、换设备、切构建后快速恢复，免去逐项重设。
 *
 * 三条边界：
 * - **只导设置**。JSON 文件库、模板、断点备份、访问历史都不在此列（它们在别的 GM 键里，
 *   而且换设备后指向的本地数据并不存在）；背景图池同样排除——图片本体存在本机，
 *   只把一个计数带过去只会造出「说有 N 张图、实际一张也没有」的假状态。
 * - **只导用户真正设过的键**。读的是当前存储（`getAllSettings()`），没有落盘的键不写进
 *   文件：一来文件小，二来避免旧文件的显式默认值在新版改默认后把新默认顶掉。
 * - **known-key merge**：导入只覆盖文件里存在、且本脚本认得、且不在排除表里的键；
 *   未知键忽略，绝不整份替换（整体覆盖会抹掉新版新增的键，2026-11-30 已否决）。
 *
 * 纯逻辑：不碰 DOM、不碰 GM 存储、不读全局设置，逻辑测试在
 * `scripts/logic-tests/settings-port.ts`（可 `npx tsx` 单跑）。
 */

/** 文件身份标记：导入时据此拒绝不是本脚本导出的 JSON */
export const SETTINGS_FILE_APP = "mcmodder-lite";

/** 文件格式版本：结构有变时递增，导入端据此拒绝来自更新版本的文件 */
export const SETTINGS_FILE_VERSION = 1;

export interface SettingsPortFile {
  app: string;
  version: number;
  /** 导出时刻（ISO 8601），仅作人读的溯源信息，不参与校验 */
  exportedAt: string;
  settings: Record<string, unknown>;
}

/**
 * 不随人走的键——「本机状态」与「指向本机数据的引用」。
 *
 * 排除它们不是怕麻烦：带过去只会造成「设置说有、实际没有」的不一致（背景图池计数、
 * JSON 文件关联），或者把一台机器的运行态强加给另一台（夜间开合、限流游标、访问历史、
 * 面板展开状态、一次性提示标记）。
 */
export const NON_TRANSFERABLE_KEYS: readonly string[] = [
  // 数据 / 指向本机数据的引用
  "jsonDatabase_v2",
  "templateList",
  "backgroundPoolDay",
  "backgroundPoolNight",
  // 宿主 DOM 抓取缓存（浏览模组页时自动累积，非用户手工配置，不随文件迁移）
  "itemCustomTypeList",
  // 运行态与游标
  "lastRequestTime",
  "nightMode",
  // 本机历史与视图状态
  "recentlyVisitedMods",
  "settingsExpandedSections",
  "diffComparatorCollapsed",
  "preferredDragPos",
  // 一次性提示标记
  "mdOverwriteHintShown",
];

/** 面板 schema 的一行（`ConfigLoader.settings` 扁平化后的最小投影，用于按类型校验/夹取） */
export interface SettingsSchemaHint {
  type: string;
  /** 数值型的 `[min, max]` 或下拉型的枚举对象；其它类型没有 */
  range?: unknown;
}

export type SettingsSchema = Record<string, SettingsSchemaHint>;

/**
 * 不在设置面板注册、但属于跨设备可迁移用户偏好的 13 个内部键 schema。
 *
 * 面板导出的 `settingsSchema` 只覆盖面板可见项；若缺失这份兜底，全新浏览器导入设置
 * 时会把这 13 个键（编辑器模式、宽窄屏、自动链接偏好等）当成未知键静默丢弃。
 */
export const INTERNAL_PREFERENCE_SCHEMA: SettingsSchema = {
  jfShowAllColumns: { type: "checkbox" },
  jfOredictFull: { type: "checkbox" },
  jfCellTruncate: { type: "checkbox" },
  preferredWiderScreen: { type: "checkbox" },
  markdownIt: { type: "checkbox" },
  htmlEditor: { type: "checkbox" },
  editorVertical: { type: "checkbox" },
  editorToolkit: { type: "checkbox" },
  autolinkSourceLocal: { type: "checkbox" },
  autolinkSourceOnline: { type: "checkbox" },
  autolinkStyleSpace: { type: "checkbox" },
  preferredAutolinkStyle: { type: "dropdownMenu", range: { 1: "1", 2: "2" } },
  themeCustomColors: { type: "checkbox" },
};

/** 一个键被判不可导入时的原因码（日志/提示文案用） */
export type RejectReason = "excluded" | "type-mismatch" | "invalid-value" | "unsafe-key";

export interface SettingsImportPlan {
  /** 可以安全写入的键值对（已按类型校验、必要时夹取） */
  patch: Record<string, unknown>;
  /** `patch` 的键数 */
  applied: number;
  /** 文件里有、但本脚本不认识的键数（忽略，不报错——旧文件带旧键是常态） */
  skippedUnknown: number;
  /** 认得但被拒的键及原因 */
  rejected: { key: string; reason: RejectReason }[];
}

export type SettingsFileParseResult =
  { file: SettingsPortFile } | { error: string; missingApp?: boolean };

/** 危险键：无论文件里怎么写都不写进设置对象（T1 注入纪律，阻断原型链污染面） */
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** 该键是否允许随文件迁移 */
export function isTransferableKey(key: string): boolean {
  return !NON_TRANSFERABLE_KEYS.includes(key) && !UNSAFE_KEYS.has(key);
}

/**
 * 生成可导出的文件内容。
 *
 * @param settings 当前设置对象（真实调用传 `ConfigRepository.getAllSettings()`；缺省视为空）
 * @param now 导出时刻（测试注入用）
 */
export function buildSettingsFile(
  settings: Settings | undefined,
  now: Date = new Date(),
): SettingsPortFile {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(settings ?? {})) {
    if (!isTransferableKey(key)) continue;
    if (value === undefined) continue;
    out[key] = value;
  }
  return {
    app: SETTINGS_FILE_APP,
    version: SETTINGS_FILE_VERSION,
    exportedAt: now.toISOString(),
    settings: out,
  };
}

/**
 * 解析并校验文件内容。错误文案面向用户（会直接显示在设置面板上），因此写清楚「哪里不对」。
 */
export function parseSettingsFile(text: string): SettingsFileParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: "不是有效的 JSON 文件，请选择由「导出设置」生成的文件。" };
  }
  if (!isPlainObject(raw)) return { error: "文件结构不对：顶层应为一个对象。" };
  const app = raw.app;
  if (app !== SETTINGS_FILE_APP) {
    return {
      error: "这不是本脚本导出的设置文件（缺少 mcmodder-lite 标记）。",
      missingApp: true,
    };
  }
  const version = raw.version;
  if (typeof version !== "number" || !Number.isFinite(version)) {
    return { error: "文件缺少有效的 version 字段。" };
  }
  if (version > SETTINGS_FILE_VERSION) {
    return {
      error: `文件来自更新的版本（v${version}），当前脚本只能读到 v${SETTINGS_FILE_VERSION}。`,
    };
  }
  if (!isPlainObject(raw.settings)) return { error: "文件缺少 settings 对象。" };
  return {
    file: {
      app: SETTINGS_FILE_APP,
      version,
      exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "",
      settings: raw.settings,
    },
  };
}

/**
 * 计算导入计划：逐个键校验类型（有 schema 按 schema，没有则按现有值类型宽松接受），
 * 决定「写入 / 忽略 / 拒绝」。纯函数——不写存储，调用方确认后再调用
 * `ConfigRepository.replaceSettings(plan.patch)`。
 *
 * @param file    已解析的文件
 * @param current 当前设置（用于无 schema 的内部键做类型比对）
 * @param schema  面板 schema 投影（真实调用由 `ConfigLoader.settings` 扁平化而来）
 */
export function planSettingsImport(
  file: SettingsPortFile,
  current: Settings | undefined,
  schema: SettingsSchema = {},
): SettingsImportPlan {
  const patch: Record<string, unknown> = {};
  const rejected: { key: string; reason: RejectReason }[] = [];
  let skippedUnknown = 0;
  const present = new Set(Object.keys(current ?? {}));

  for (const [key, value] of Object.entries(file.settings)) {
    if (UNSAFE_KEYS.has(key)) {
      rejected.push({ key, reason: "unsafe-key" });
      continue;
    }
    if (!isTransferableKey(key)) {
      rejected.push({ key, reason: "excluded" });
      continue;
    }
    const hint = schema[key] ?? INTERNAL_PREFERENCE_SCHEMA[key];
    // 既不在面板/内部 schema、也不在当前存储里 —— 本脚本不认识这个键（旧版遗留/手改文件），忽略
    if (!hint && !present.has(key)) {
      skippedUnknown++;
      continue;
    }
    const coerced = coerceValue(
      hint,
      present.has(key) ? current?.[key as keyof Settings] : undefined,
      value,
    );
    if (!coerced.ok) {
      rejected.push({ key, reason: coerced.reason });
      continue;
    }
    patch[key] = coerced.value;
  }

  return { patch, applied: Object.keys(patch).length, skippedUnknown, rejected };
}

type CoerceFailReason = "type-mismatch" | "invalid-value";
type CoerceResult = { ok: true; value: unknown } | { ok: false; reason: CoerceFailReason };

const reject = (reason: CoerceFailReason): CoerceResult => ({ ok: false, reason });

/** 单个值的类型校验与夹取：有 schema 用 schema，没有则对齐现有值类型 */
function coerceValue(
  hint: SettingsSchemaHint | undefined,
  currentValue: unknown,
  incoming: unknown,
): CoerceResult {
  if (hint) {
    switch (hint.type) {
      case "checkbox":
        return typeof incoming === "boolean"
          ? { ok: true, value: incoming }
          : reject("type-mismatch");
      case "number":
      case "slider": {
        if (typeof incoming !== "number" || !Number.isFinite(incoming)) {
          return reject("type-mismatch");
        }
        const clamped = clampToRange(incoming, hint.range);
        return clamped === undefined ? reject("invalid-value") : { ok: true, value: clamped };
      }
      case "dropdownMenu": {
        if (typeof incoming !== "string" && typeof incoming !== "number") {
          return reject("type-mismatch");
        }
        const options = isPlainObject(hint.range) ? Object.keys(hint.range) : null;
        if (!options) return { ok: true, value: incoming };
        return options.includes(String(incoming))
          ? { ok: true, value: incoming }
          : reject("invalid-value");
      }
      case "keybind": {
        const key = sanitizeKey(incoming);
        return key ? { ok: true, value: key } : reject("type-mismatch");
      }
      case "backgroundPool":
        // 背景图池的键都在排除表里；万一将来放开，只接受计数（数字）
        return typeof incoming === "number" && Number.isFinite(incoming)
          ? { ok: true, value: incoming }
          : reject("type-mismatch");
      default:
        // text / colorpicker / themepack —— 一律字符串；空串允许（等价于清空该项）
        return typeof incoming === "string"
          ? { ok: true, value: incoming }
          : reject("type-mismatch");
    }
  }
  // 无 schema 的内部键：按当前值的类型宽松接受（这类键多是开关/字符串/数组偏好）
  return coerceByCurrentType(currentValue, incoming);
}

/** 无 schema 时的类型对齐：只接受与现有值同类、且可 JSON 序列化的值 */
function coerceByCurrentType(currentValue: unknown, incoming: unknown): CoerceResult {
  if (currentValue === undefined) {
    return isJsonSafe(incoming) ? { ok: true, value: incoming } : reject("invalid-value");
  }
  if (typeof currentValue === "boolean") {
    return typeof incoming === "boolean" ? { ok: true, value: incoming } : reject("type-mismatch");
  }
  if (typeof currentValue === "number") {
    return typeof incoming === "number" && Number.isFinite(incoming)
      ? { ok: true, value: incoming }
      : reject("type-mismatch");
  }
  if (typeof currentValue === "string") {
    return typeof incoming === "string" ? { ok: true, value: incoming } : reject("type-mismatch");
  }
  if (Array.isArray(currentValue)) {
    return Array.isArray(incoming) ? { ok: true, value: incoming } : reject("type-mismatch");
  }
  if (isPlainObject(currentValue)) {
    return isPlainObject(incoming) ? { ok: true, value: incoming } : reject("type-mismatch");
  }
  return isJsonSafe(incoming) ? { ok: true, value: incoming } : reject("invalid-value");
}

/** 数值按 `[min, max]` 夹取（`null` 表示该侧不设限）；非数值区间不夹取 */
function clampToRange(value: number, range: unknown): number | undefined {
  if (!Array.isArray(range) || range.length < 1) return value;
  const min = typeof range[0] === "number" ? range[0] : undefined;
  const max = typeof range[1] === "number" ? range[1] : undefined;
  if (min === undefined && max === undefined) return value;
  if (min !== undefined && value < min) return min;
  if (max !== undefined && value > max) return max;
  return value;
}

/** `KeyboardEvent.key` 名称长度上限（标准键名最长约 20 字符，留足余量） */
const MAX_KEY_NAME_LENGTH = 32;

/** 校验 `KeyboardEvent.key` 名称：拒绝 HTML 元字符（< > " ' &）、ASCII 控制字符与超长串 */
function isSafeKeyName(key: string): boolean {
  if (key.length === 0 || key.length > MAX_KEY_NAME_LENGTH) return false;
  for (let i = 0; i < key.length; i++) {
    const code = key.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
    if (
      code === 0x3c || // <
      code === 0x3e || // >
      code === 0x22 || // "
      code === 0x27 || // '
      code === 0x26 // &
    ) {
      return false;
    }
  }
  return true;
}

/** 快捷键绑定：只保留已知字段，且至少要有一个键位/按键码，否则视为无效 */
function sanitizeKey(incoming: unknown): Record<string, unknown> | null {
  if (!isPlainObject(incoming)) return null;
  const out: Record<string, unknown> = {};
  for (const flag of ["ctrlKey", "shiftKey", "altKey", "metaKey"] as const) {
    if (typeof incoming[flag] === "boolean") out[flag] = incoming[flag];
  }
  if (incoming.key !== undefined) {
    if (typeof incoming.key !== "string") return null;
    if (incoming.key.length > 0) {
      if (!isSafeKeyName(incoming.key)) return null;
      out.key = incoming.key;
    }
  }
  if (typeof incoming.keyCode === "number" && Number.isFinite(incoming.keyCode)) {
    out.keyCode = incoming.keyCode;
  }
  return out.key !== undefined || out.keyCode !== undefined ? out : null;
}

/** 可无损 JSON 往返的值（对象/数组/字符串/数值/布尔/null） */
function isJsonSafe(value: unknown): boolean {
  if (value === null) return true;
  const type = typeof value;
  if (type === "string" || type === "boolean") return true;
  if (type === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonSafe);
  if (isPlainObject(value)) return Object.values(value).every(isJsonSafe);
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
