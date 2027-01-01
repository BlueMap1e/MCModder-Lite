/**
 * 设置导出/导入（SettingsPort）逻辑测试：直接 import 本体跑断言，
 * `npx tsx scripts/logic-tests/settings-port.ts`。
 *
 * 重点守三类面：① 导出边界（哪些键不随人走）；② 校验与夹取（坏文件/坏类型不写盘）；
 * ③ known-key merge（未知键忽略、绝不整份替换）。
 */
import {
  buildSettingsFile,
  INTERNAL_PREFERENCE_SCHEMA,
  isTransferableKey,
  NON_TRANSFERABLE_KEYS,
  parseSettingsFile,
  planSettingsImport,
  SETTINGS_FILE_APP,
  SETTINGS_FILE_VERSION,
  type SettingsSchema,
} from "../../src/config/SettingsPort";

let passed = 0;
let failed = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) {
    passed++;
    console.log(`PASS  ${label}`);
  } else {
    failed++;
    console.log(`FAIL  ${label}`, detail !== undefined ? JSON.stringify(detail) : "");
  }
}

/** 供测试用的宽松设置对象（真实 `Settings` 是全局类型，这里只关心键值形态） */
type LooseSettings = Record<string, unknown>;
const asSettings = (obj: LooseSettings) => obj as unknown as Settings;

const schema: SettingsSchema = {
  enableJsonHelper: { type: "checkbox" },
  crawlMinInterval: { type: "number", range: [500, null] },
  crawlConcurrency: { type: "number", range: [1, 10] },
  backgroundPoolRotateMode: { type: "dropdownMenu", range: { 0: "随机", 1: "完全随机" } },
  themeColor1: { type: "colorpicker" },
  keybindFastLink: { type: "keybind" },
};

// ─── ① 导出边界：状态/数据键不随人走 ───
{
  check(
    "本机状态键被排除（jsonDatabase_v2 / templateList / nightMode）",
    !isTransferableKey("jsonDatabase_v2") &&
      !isTransferableKey("templateList") &&
      !isTransferableKey("nightMode"),
  );
  check(
    "背景图池计数被排除（指向本机图片，带过去只会造成假状态）",
    !isTransferableKey("backgroundPoolDay") && !isTransferableKey("backgroundPoolNight"),
  );
  check(
    "宿主 DOM 抓取缓存 itemCustomTypeList 被排除",
    !isTransferableKey("itemCustomTypeList") &&
      NON_TRANSFERABLE_KEYS.includes("itemCustomTypeList"),
  );
  check(
    "屏幕拖曳坐标 preferredDragPos 被排除（防跨分辨率窗口飘出屏幕）",
    !isTransferableKey("preferredDragPos") && NON_TRANSFERABLE_KEYS.includes("preferredDragPos"),
  );
  check("普通设置键可迁移", isTransferableKey("enableJsonHelper"));
  check("危险键永远不可迁移", !isTransferableKey("__proto__"));
  check("排除表本身不含普通键", !NON_TRANSFERABLE_KEYS.includes("themeColor1"));
}

{
  const file = buildSettingsFile(
    asSettings({
      enableJsonHelper: true,
      themeColor1: "#3b82f6",
      jsonDatabase_v2: [[], []],
      itemCustomTypeList: [{ classID: 1, typeID: 1, text: "t", icon: "fa-star", color: "#000" }],
      lastRequestTime: 123456,
      recentlyVisitedMods: [1, 2, 3],
    }),
    new Date("2026-12-02T00:00:00.000Z"),
  );
  check("文件带 app 标记", file.app === SETTINGS_FILE_APP);
  check("文件带格式版本", file.version === SETTINGS_FILE_VERSION);
  check("导出时刻落盘（ISO）", file.exportedAt === "2026-12-02T00:00:00.000Z");
  check("普通设置被导出", file.settings.enableJsonHelper === true);
  check(
    "状态键没有被导出",
    !("jsonDatabase_v2" in file.settings) &&
      !("itemCustomTypeList" in file.settings) &&
      !("lastRequestTime" in file.settings) &&
      !("recentlyVisitedMods" in file.settings),
  );
}

// ─── ② 解析校验：坏输入一律给可读错误，绝不抛 ───
{
  check("非 JSON 文本被拒", "error" in parseSettingsFile("不是 json"));
  check("顶层非对象被拒", "error" in parseSettingsFile("[]"));
  check("缺少 app 标记被拒", "error" in parseSettingsFile(JSON.stringify({ version: 1 })));
  const future = parseSettingsFile(
    JSON.stringify({ app: SETTINGS_FILE_APP, version: 99, settings: {} }),
  );
  check("来自更新版本的文件被拒", "error" in future && /更新的版本/.test(future.error));
  const ok = parseSettingsFile(
    JSON.stringify({
      app: SETTINGS_FILE_APP,
      version: 1,
      exportedAt: "2026-12-02T00:00:00.000Z",
      settings: { enableJsonHelper: false },
    }),
  );
  check("合法文件解析通过并保留设置", "file" in ok && ok.file.settings.enableJsonHelper === false);
  check(
    "settings 非对象被拒",
    "error" in
      parseSettingsFile(JSON.stringify({ app: SETTINGS_FILE_APP, version: 1, settings: [] })),
  );
}

// ─── ③ 导入计划：类型校验、夹取、未知键忽略、绝不整份替换 ───
const makeFile = (settings: Record<string, unknown>) => ({
  app: SETTINGS_FILE_APP,
  version: SETTINGS_FILE_VERSION,
  exportedAt: "",
  settings,
});

{
  const plan = planSettingsImport(
    makeFile({ enableJsonHelper: false, themeColor1: "#123456" }),
    asSettings({ enableJsonHelper: true, themeColor1: "#000000", unrelatedKept: 1 }),
    schema,
  );
  check("已知键写入 patch", plan.applied === 2 && plan.patch.enableJsonHelper === false);
  check(
    "未出现在文件里的现有键不进 patch（merge 语义，不整份替换）",
    !("unrelatedKept" in plan.patch),
  );
}

{
  const plan = planSettingsImport(
    makeFile({ enableJsonHelper: "yes", themeColor1: 5 }),
    asSettings({}),
    schema,
  );
  check(
    "类型不符被拒（boolean 位置给字符串 / 字符串位置给数字）",
    plan.applied === 0 &&
      plan.rejected.length === 2 &&
      plan.rejected.every((r) => r.reason === "type-mismatch"),
  );
}

{
  const plan = planSettingsImport(
    makeFile({ crawlMinInterval: 100, crawlConcurrency: 999 }),
    asSettings({}),
    schema,
  );
  check(
    "数值按 [min, max] 夹取（100 → 500 下限 / 999 → 10 上限）",
    plan.patch.crawlMinInterval === 500 && plan.patch.crawlConcurrency === 10,
  );
}

{
  const plan = planSettingsImport(
    makeFile({ crawlMinInterval: Number.POSITIVE_INFINITY }),
    asSettings({}),
    schema,
  );
  check("非有限数值被拒", plan.applied === 0 && plan.rejected[0]?.reason === "type-mismatch");
}

{
  const plan = planSettingsImport(
    makeFile({ backgroundPoolRotateMode: 9, crawlConcurrency: 4 }),
    asSettings({}),
    schema,
  );
  check(
    "下拉枚举外的值被拒，枚举内的保留",
    plan.applied === 1 &&
      plan.patch.crawlConcurrency === 4 &&
      plan.rejected[0]?.reason === "invalid-value",
  );
}

{
  const plan = planSettingsImport(
    makeFile({ keybindFastLink: { key: "a", altKey: true, junk: 1 } }),
    asSettings({}),
    schema,
  );
  const key = plan.patch.keybindFastLink as Record<string, unknown>;
  check(
    "快捷键只保留已知字段（junk 被剥掉）",
    plan.applied === 1 && key.key === "a" && key.altKey === true && !("junk" in key),
  );
  const empty = planSettingsImport(makeFile({ keybindFastLink: {} }), asSettings({}), schema);
  check("空快捷键绑定被拒（没有键位/按键码）", empty.applied === 0);

  // T0-1：恶意 keybindFastLink.key（HTML/控制字符/超长）一律拒绝，且不能借 keyCode 绕过
  const xssPayloads = [
    { key: '<img src=x onerror="window.__xss=1">', altKey: true },
    { key: '<img src=x onerror="window.__xss=1">', keyCode: 88, altKey: true },
    { key: "<svg/onload=alert(1)>" },
    { key: "a>b" },
    { key: 'a"b' },
    { key: "a'b" },
    { key: "a&b" },
    { key: "Enter\x00" },
    { key: "a\nb" },
    { key: "a\x7fb" },
    { key: "A".repeat(33) },
  ];
  check(
    "恶意或超长的 keybindFastLink.key 一律被拒绝",
    xssPayloads.every((bad) => {
      const p = planSettingsImport(makeFile({ keybindFastLink: bad }), asSettings({}), schema);
      return p.applied === 0 && !("keybindFastLink" in p.patch) && p.rejected.length === 1;
    }),
  );

  // 合法 KeyboardEvent.key 值照常通过
  const validKeys = [
    "Enter",
    "Escape",
    "ArrowUp",
    " ",
    "+",
    "-",
    "a",
    "Z",
    "F1",
    "F12",
    "A".repeat(32),
  ];
  check(
    "合法 KeyboardEvent.key 值（Enter/Escape/ArrowUp/空格/符号/F1-F12/32 字符边界）均通过",
    validKeys.every((k) => {
      const p = planSettingsImport(
        makeFile({ keybindFastLink: { key: k, altKey: true } }),
        asSettings({}),
        schema,
      );
      return (
        p.applied === 1 &&
        (p.patch.keybindFastLink as Record<string, unknown> | undefined)?.key === k
      );
    }),
  );
}

{
  // T0-1：即便当前存储已有 itemCustomTypeList，导入文件中夹带的条目也必须按 excluded 拒绝
  const plan = planSettingsImport(
    makeFile({
      itemCustomTypeList: [
        {
          classID: 0,
          typeID: 1,
          text: "x",
          icon: '<img src=x onerror="window.__xss=1">',
          color: "#000",
        },
      ],
    }),
    asSettings({ itemCustomTypeList: [] }),
    schema,
  );
  check(
    "导入 itemCustomTypeList 被 excluded 拦截（即使当前设置已含该键）",
    plan.applied === 0 &&
      !("itemCustomTypeList" in plan.patch) &&
      plan.rejected.some((r) => r.key === "itemCustomTypeList" && r.reason === "excluded"),
  );
}

{
  const plan = planSettingsImport(
    makeFile({ brandNewKeyFromFutureVersion: 1 }),
    asSettings({ enableJsonHelper: true }),
    schema,
  );
  check(
    "既不在 schema 也不在现有存储的键被忽略（计入 skippedUnknown）",
    plan.applied === 0 && plan.skippedUnknown === 1,
  );
}

{
  // 无 schema 的内部偏好键：按现有值类型宽松接受
  const plan = planSettingsImport(
    makeFile({ jfShowAllColumns: true, jfCellTruncate: "no", themeCustomColors: "x" }),
    asSettings({ jfShowAllColumns: false, jfCellTruncate: true, themeCustomColors: true }),
    {},
  );
  check(
    "无 schema 的内部键按现有类型校验（同型收、异型拒）",
    plan.applied === 1 && plan.patch.jfShowAllColumns === true && plan.rejected.length === 2,
  );
}

{
  // 全新安装（current 为空）+ 仅传面板 schema：13 个内部偏好键仍应正常导入并做类型校验
  const validPlan = planSettingsImport(
    makeFile({
      jfShowAllColumns: true,
      jfOredictFull: true,
      jfCellTruncate: false,
      preferredWiderScreen: true,
      markdownIt: true,
      htmlEditor: false,
      editorVertical: true,
      editorToolkit: true,
      autolinkSourceLocal: true,
      autolinkSourceOnline: false,
      autolinkStyleSpace: true,
      preferredAutolinkStyle: 2,
      themeCustomColors: true,
    }),
    asSettings({}),
    schema,
  );
  check(
    "全新安装下 13 个内部偏好键全部可导入",
    Object.keys(INTERNAL_PREFERENCE_SCHEMA).length === 13 &&
      validPlan.applied === 13 &&
      validPlan.skippedUnknown === 0 &&
      validPlan.patch.preferredAutolinkStyle === 2,
  );

  const badPlan = planSettingsImport(
    makeFile({
      markdownIt: "yes",
      preferredAutolinkStyle: 9,
      preferredDragPos: { x: 100 },
    }),
    asSettings({}),
    schema,
  );
  check(
    "全新安装下坏类型/越界内部偏好与 preferredDragPos 被拒绝",
    badPlan.applied === 0 &&
      badPlan.rejected.some((r) => r.key === "markdownIt" && r.reason === "type-mismatch") &&
      badPlan.rejected.some(
        (r) => r.key === "preferredAutolinkStyle" && r.reason === "invalid-value",
      ) &&
      badPlan.rejected.some((r) => r.key === "preferredDragPos" && r.reason === "excluded"),
  );
}

{
  // `__proto__` 必须用 JSON.parse 造：对象字面量里的同名键会改原型、不会建 own 键
  const file = {
    app: SETTINGS_FILE_APP,
    version: SETTINGS_FILE_VERSION,
    exportedAt: "",
    settings: JSON.parse(
      '{"__proto__":{"polluted":true},"nightMode":true,"backgroundPoolDay":3,"jsonDatabase_v2":[[],[]],"enableJsonHelper":true}',
    ) as Record<string, unknown>,
  };
  check("夹具确实造出了 own 的 __proto__ 键", Object.hasOwn(file.settings, "__proto__"));
  const plan = planSettingsImport(file, asSettings({ enableJsonHelper: true }), schema);
  check(
    "排除表内的键即使文件里有也不导入（reason=excluded）",
    !("nightMode" in plan.patch) &&
      !("backgroundPoolDay" in plan.patch) &&
      plan.rejected.filter((r) => r.reason === "excluded").length === 3,
  );
  check(
    "危险键被拒（unsafe-key）",
    plan.rejected.some((r) => r.key === "__proto__" && r.reason === "unsafe-key"),
  );
  check("危险键没进 patch", !Object.prototype.hasOwnProperty.call(plan.patch, "__proto__"));
  check("普通键照常导入", plan.patch.enableJsonHelper === true);
}

{
  const plan = planSettingsImport(makeFile({}), asSettings({ enableJsonHelper: true }), schema);
  check("空 settings 的计划是空 patch", plan.applied === 0 && Object.keys(plan.patch).length === 0);
}

// ─── ④ 往返：导出 → 解析 → 导入，值原样回来 ───
{
  const original = asSettings({
    enableJsonHelper: false,
    crawlConcurrency: 4,
    themeColor1: "#abcdef",
    keybindFastLink: { key: "a", altKey: true },
  });
  const text = JSON.stringify(buildSettingsFile(original));
  const parsed = parseSettingsFile(text);
  if ("error" in parsed) {
    check("往返：文件可解析", false, parsed.error);
  } else {
    const plan = planSettingsImport(parsed.file, asSettings({}), schema);
    check(
      "往返：布尔/数值/字符串/快捷键全部原样还原",
      plan.patch.enableJsonHelper === false &&
        plan.patch.crawlConcurrency === 4 &&
        plan.patch.themeColor1 === "#abcdef" &&
        (plan.patch.keybindFastLink as Record<string, unknown>).key === "a" &&
        plan.applied === 4,
    );
  }
}

// ─── 汇总 ───
console.log(`\n${passed}/${passed + failed} 通过`);
if (failed > 0) process.exit(1);
