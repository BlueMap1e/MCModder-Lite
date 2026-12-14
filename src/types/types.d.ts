declare const unsafeWindow: unknown;

type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;

type KeysOfType<T, P> = {
  [K in keyof T]-?: T[K] extends P ? K : never;
}[keyof T];

type KeysOfExactType<T, P> = {
  [K in keyof T]-?: Equal<T[K], P> extends true ? K : never;
}[keyof T];

type ValueOf<T extends Record<PropertyKey, unknown>> = T[keyof T];

type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

type ReverseMap<T extends Record<PropertyKey, PropertyKey>> = {
  [K in keyof T as T[K]]: K;
};

type ElementOf<T extends readonly unknown[]> = T[number];

type ArrayToMap<
  T extends ReadonlyArray<Record<PropertyKey, unknown>>,
  K extends keyof ElementOf<T>,
> = {
  [V in ElementOf<T>[K]]: Extract<ElementOf<T>, { [P in K]: V }>;
};

type ArrayToMap2<
  T extends ReadonlyArray<Record<PropertyKey, unknown>>,
  K extends keyof ElementOf<T>,
  K2 extends keyof ElementOf<T>,
> = {
  [V in ElementOf<T>[K]]: Extract<ElementOf<T>, { [P in K]: V }>[K2];
};

type WithDefault<T, V> =
  Equal<Extract<T, undefined>, undefined> extends true ? Exclude<T, undefined> | V : T;

type WithDefaultKey<T extends Record<PropertyKey, unknown>, K extends PropertyKey, V> = Omit<
  T,
  K
> & {
  [P in K]: P extends keyof T ? WithDefault<T[P], V> : V;
};

type Awaitable<T> = T | Promise<T>;

type IndexedType<T extends object, K extends number | string | symbol = number> = T & {
  _primaryKey: K;
};

type IDBInsertType<T extends object> = T & { _filename: string };

interface RGB {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

interface HSL {
  readonly h: number;
  readonly s: number;
  readonly l: number;
}

interface RGBA extends RGB {
  readonly a: number;
}

interface HSLA extends HSL {
  readonly a: number;
}

/**
 * 调色盘：一组「颜色名 → 颜色值」的映射。
 * 颜色名是最终 CSS 变量的组成部分（如 `background` ⇒ `--mcmodder-color-background`），
 * 颜色值一般为 `#rrggbb` 等字符串，由 `StyleLoader.applyPaletteModifier` 负责展开。
 */
type Palette = Record<string, string>;

/** 颜色转换器：接收当前颜色与（可选）档号，返回处理后的新颜色。档号供多档修饰区分不同层级（如 `dark1~dark4`） */
type PaletteConverter = (color: string, tier?: number) => string;

/** 一种修饰：`converter` 为颜色转换函数；`maxTier` 表示要展开几档（设了才传入档号 `tier`） */
interface PaletteModifier {
  maxTier?: number;
  converter: PaletteConverter;
}

/** 一个修饰步骤：修饰名 → 修饰定义。修饰名会作为前缀追加进变量名（如 `dark`/`transparent`） */
type PaletteModifierStep = Record<string, PaletteModifier>;

/** 修饰表：按序排列的修饰步骤数组，驱动 `applyPaletteModifier` 的递归展开 */
type PaletteModifierSchedule = PaletteModifierStep[];

type Template = {
  id: string;
  title: string;
  description: string;
  content: string;
};

interface AppStorage {
  mcmodderSettings?: Settings;
  userProfile?: Record<string, string>;
  templateList?: Template[];
  mcmodderLogger?: string;
  mcmodderJsonStorage?: Record<string, ItemList>;
  mcmodderRecipeJsonStorage?: Record<string, RecipeList>;
  /** 合成表 JSON 管理的 GUI 槽位绑定表：游戏配方类型 ID → 百科 GUI 资料的数字 ID */
  guiBound?: RecipeJsonFrameGuiBound[];
  latestEditTime?: Record<string, number>;
  latestComment?: Record<string, number>;
  classNameIDMap?: Record<string, string>;
  idClassNameMap?: Record<string, string>;
  modExpansions_v2?: Record<string, number[]>;
  modDependences_v2?: Record<string, number[]>;
  scheduleRequestList?: ScheduleRequestList;
  classData?: Record<string, string>;
  inputList?: Record<string, InputSimplifiedSuggestion[]>;
  assistantViewed?: Record<string, (number | [id: number, refund: number])[]>;
  /** JSON 管理 → 编辑页前门填充的交互数据槽（内部键，无面板行；随机 8 位 id 为子键，
   * getInteract 读取后置 null，条目壳保留——上游同构） */
  mcmodderInteracts?: Record<string, unknown>;
  /** RequestQueue 族执行现场备份（内部键，无面板行；子键 = `${队列id}_backup`，每 50 个
   * 请求整份落盘，关页后断点续跑——上游同构。不进 StorageBuffer：体积大写频低，无需
   * 跨标签页响应式） */
  mcmodderBackup?: Record<string, RequestQueueBackup | null>;
}

interface Settings {
  themeColor1: string;
  themeColor2: string;
  moveAds: boolean;
  blockAds: boolean;
  inputSuggestions: boolean;
  mcmodderUISkin: boolean;
  diffComparator: boolean;
  /** JSON 导入辅助页总开关（「JSON 管理」节） */
  enableJsonHelper: boolean;
  /** 差异页对比器结果区折叠状态（内部键，无面板条目）：true = 只留统计条 */
  diffComparatorCollapsed: boolean;
  /** JSON 导入辅助表格的列集（内部键，无面板条目）：true = 全列（含种类/元数据/堆叠/耐久） */
  jfShowAllColumns: boolean;
  /** JSON 导入辅助矿物词典展示档（内部键，无面板条目）：true = 全条目直出；false（默认）= 精简（首枚 + 「+n」，余量悬停弹层） */
  jfOredictFull: boolean;
  /** JSON 管理表格单元格省略号截断（内部键，无面板行）；缺省 true = 两套列集的既定密度 */
  jfCellTruncate: boolean;
  /** JSON 管理 /json 页 WASD 滚动（W/S 页面纵滚、A/D 表格横滚；面板键可关） */
  jfWasdScroll: boolean;
  /** JSON 管理页内搜索是否额外按拼音匹配（opt-in，面板键；2026-12-02 用户裁定缺省关） */
  jfSearchPinyin: boolean;
  sandboxSidebarRemoval: boolean;
  customFont: 0 | 1 | 2 | 3;
  disableGradient: boolean;
  /** 夜间模式偏好：0 跟随系统 / 1 固定日间 / 2 固定夜间 */
  nightModePreference: 0 | 1 | 2;
  dimCoverAtNight: boolean;
  /** 夜间图片调暗强度（主站，%）：0 = 原图亮度；单层设计，无内置基数 */
  nightImageDim: number;
  /** 夜间隐藏站点页面背景（opt-in，默认关）：站点为少数页面配的整页壁纸在夜间会从半透明面板透出 */
  nightHideSiteBackground: boolean;
  /** 夜间统一站点文字配色（opt-in，默认关）：把站点写死深色的文字（如资料类型标签）中和为正文色 */
  nightNormalizeSiteColors: boolean;
  /** 夜间清除页面自定义样式（opt-in，默认关）：禁用站点管理员为单页注入的表格皮肤（表头纹理/渐变、浅色单元格） */
  nightPurgePageSkin: boolean;
  /** 夜间图片调暗强度（社群，%）：同 nightImageDim（单层、无基数），社群域刷新生效 */
  bbsImageDim: number;
  bbsNightMode: boolean;
  bbsImageAspectFix: boolean;
  // mcmodderUI: boolean,
  disableAutoStyleFix: boolean;
  // unlockHeaderContainer: boolean,
  classDataTypesetting: boolean;
  fastCopyName: boolean;
  autoCheckin: boolean;
  /**
   * @deprecated 旧版「默认背景」手填 URL。已不进设置面板：首次启动时迁入
   * `backgroundPoolDay`（外链条目）并清空；迁移只认绝对 https 地址，其余值留在
   * 这里由 `BackgroundPool.fallback` 继续兜底。不要新增写入点。
   */
  defaultBackground?: string;
  /** @deprecated 同 {@link Settings.defaultBackground}，夜间槽的旧版手填 URL。 */
  defaultNightBackground?: string;
  /** 白天图池（仅记录数量，图片实体在 GM storage） */
  backgroundPoolDay: number;
  /** 夜间图池（仅记录数量，图片实体在 GM storage） */
  backgroundPoolNight: number;
  /**
   * 背景图池总开关（保留式）：关闭后暂停使用背景图，图池内容、排序、权重与
   * 轮换状态全部保留，页面恢复站点原生背景。
   */
  backgroundPoolEnabled: boolean;
  /**
   * 夜间单独设置背景：关闭时夜间沿用主池（夜间图片仍保留在存储里，只是休眠）；
   * 开启后夜间使用自己的池，夜间池为空即夜间不显示背景图。
   */
  backgroundPoolNightSeparate: boolean;
  /**
   * 轮换预设：
   * 0=随机（不连续）、1=完全随机（可连续，权重主导）、2=顺序循环、
   * 3=洗牌轮完重洗、4=每天固定
   */
  backgroundPoolRotateMode: 0 | 1 | 2 | 3 | 4;
  /** 是否覆盖页面自带的背景（默认否：只替换原本没有背景的页面） */
  backgroundOverrideExisting: boolean;
  backgroundAlpha: number;
  textShadowAlpha: number;
  radiusRatio: number;
  classAddHelper: boolean;
  noSubmitWarningDelay: boolean;
  autoSaveFix: boolean;
  fastSubmitFix: boolean;
  rememberModRelation: boolean;
  editorStats: number;
  mdEditorInlineCodeConverter: 0 | 1 | 2;
  mdEditorBlockquoteConverter: 0 | 1 | 2;
  htmlEditorIndentSize: 0 | 1 | 2 | 4 | 8;
  anonymousUknowtoomuch: boolean;
  autoExpandPage: boolean;
  autoCloseSwal: boolean;
  tabFillFocusQty: boolean;
  tabCompactLayout: boolean;
  tabQtyKeyNav: boolean;
  versionHelper: boolean;
  hoverDescription: boolean;
  hoverImage: boolean;
  imageLocalizedCheck: boolean;
  autoFoldTableEnabled: boolean;
  autoFoldTable: number;
  tableFix: boolean;
  tableThemeColor: boolean;
  tableLeftAlign: boolean;
  linkCheck: boolean;
  linkMark: boolean;
  removePostProtection: boolean;
  compactedChild: boolean;
  // compactedTablist: boolean,
  verifyMetaLine: boolean;
  advancedRanklist: boolean;
  advancedOredictPage: boolean;
  rememberVisitedMods: boolean;
  pinnedMods: boolean;
  unlockComment: boolean;
  uploadFileButton: boolean;
  ignoreEmptyLine: boolean;
  replyLink: boolean;
  /** 是否启用短评跨页定位（关闭后 #comment-xxx 链接与楼层输入框都不工作） */
  missileAlert: boolean;
  missileAlertHeight: number;
  commentExpandHeight: number;
  commentJumpRequestLimit: number;
  userBlacklist: string;
  splitScreenOnVerify: boolean;
  itemListStylePreview: boolean;
  itemListStyleFix: boolean;
  alwaysNotify: number;
  alwaysNotifyVerification: number;
  fastUrge: boolean;
  itemRepository: 0 | 1;
  /** 爬取链「从模组导入」的队列派发最小间隔（ms）；实际节奏仍被全局 minimumRequestInterval 托底（两层取 max） */
  crawlMinInterval: number;
  /** 爬取链「从模组导入」的最大并发（同时在飞请求数） */
  crawlConcurrency: number;
  minimumRequestInterval: number;
  keybindFastLink: Key;
  takeoverNativeAutolink: boolean;
  /** 代码块语言扩展总开关：阅读页 YAML / TOML / TS 高亮、插入代码菜单追加项、Markdown 围栏映射 */
  codeBrushLanguages: boolean;
  /** 内部键：「Markdown → HTML」一次性说明已展示（无面板行，同 markdownIt / lastRequestTime） */
  mdOverwriteHintShown: boolean;
  keybindFastSubmit: Key;
  keybindVerifyPass: Key;
  keybindVerifyRefund: Key;
  keybindVerifyCheck: Key;
  keybindVerifyReason: Key;

  // 以下不显示在设置界面
  nightMode: boolean;
  /** 设置面板里已展开的分区 id（内部键，无面板行；分区改名/删除后残留的 id 无害） */
  settingsExpandedSections: string[];
  preferredWiderScreen: boolean;
  /** 旧版发包游标；新版本使用独立的 `mcmodderRequestCursor` 键，这里仅在迁移时读取 */
  lastRequestTime: number;
  itemCustomTypeList: ItemType[];
  recentlyVisitedMods: RecentlyVisited[];
  /** 置顶模组工作台：逗号分隔的模组 ID 串，顺序即置顶顺序 */
  pinnedModsList: string;
  /** 主页默认标签页：0 = 百科默认，1 = 最近浏览，2 = 置顶模组 */
  homeFocusTarget: number;
  jsonDatabase_v2: Record<0 | 1, string[]>;
  markdownIt: boolean;
  htmlEditor: boolean;
  editorVertical: boolean;
  editorToolkit: boolean;
  autolinkSourceLocal: boolean;
  autolinkSourceOnline: boolean;
  autolinkStyleSpace: boolean;
  preferredAutolinkStyle: 1 | 2;
  preferredDragPos: Record<string, number>;
  /** 封面高斯模糊半径，按封面宽度的百分比计（模组编辑页工具，移植自上游 issue 127） */
  coverGaussianBlurRadiusPercent: number;
  /** 主题样式包：预设 id 或 custom（自定义细调模式） */
  themePreset: import("../config/themePresets").ThemePresetId;
  /** 自定义细调模式开启中（开放主/副配色取色器）；由样式包控件读写，无面板行 */
  themeCustomColors?: boolean;
  /** 日志智能管理的首选来源：0 CurseForge / 1 Modrinth / 2 GitHub */
  versionHelperPlatform: 0 | 1 | 2;

  // 以下为旧版遗留
  templateList?: Template[];
  useNotoSans?: boolean;
  /** 旧版夜间模式自适应开关，已由 nightModePreference 取代（迁移后删除） */
  adaptableNightMode?: boolean;
}

interface SettingsSection {
  id: string;
  label: string;
  settings: ConfigParams[];
}

interface SettingsCategory {
  id: string;
  label: string;
  sections: SettingsSection[];
}

type InputType =
  | "checkbox"
  | "number"
  | "slider"
  | "text"
  | "colorpicker"
  | "keybind"
  | "dropdownMenu"
  | "dropdownTextMenu"
  | "themepack"
  | "backgroundPool"
  | "pinnedModsEditor"
  // 「radioGroup」当前无配置项使用（轮换方式已改 dropdownMenu，渲染分支与组件已删），
  // 但类型痕迹必须保留：删除会打破 ConfigLoader `satisfies SettingsCategory[]` 的
  // 环形类型推导（ConfigParamsBase 泛型约束 ⇄ typeof settings 自引用），ConfigLoader
  // 后半段 visible 回调的 ctx 全部退化为隐式 any（2026-11-22 实证，勿再删）
  | "radioGroup";

type Permission = "banned" | "none" | "editor" | "developer" | "manager" | "admin";

type ConfigurableSettings = ElementOf<
  ElementOf<ElementOf<typeof import("../loader/ConfigLoader").settings>["sections"]>["settings"]
>;

type ConfigurableSettingsOption<V extends ConfigurableSettings["id"]> = WithDefaultKey<
  WithDefaultKey<
    Omit<Extract<ConfigurableSettings, { id: V }>, "id">,
    "value",
    (typeof import("../config/ConfigUtils.ts").ConfigUtils.defaultValue)[Extract<
      ConfigurableSettings,
      { id: V }
    >["type"]]
  >,
  "permission",
  "none"
>;

type ConfigurableSettingsOptions = {
  [V in ConfigurableSettings["id"]]: ConfigurableSettingsOption<V>;
};

/**
 * 配置项注册参数的公共部分，`id`/`value` 的取值类型由各输入类型的参数接口指定。
 *
 * @template T 配置项字段名，须与输入类型匹配（如复选框类只能是布尔值字段）。
 * @template V 配置项默认值的类型。
 * @template R 输入范围的类型，取 `never` 表示该输入类型不接受范围。
 */
interface ConfigParamsBase<T extends ConfigurableSettings["id"], V, R> {
  /** 配置项字段名 */
  id: T;
  /** 配置项标题 */
  title: string;
  /** 配置项说明 */
  description: string;
  /** 配置项默认值，缺省时取 `ConfigUtils.defaultValue` 中该输入类型的默认值 */
  value?: V | null;
  /** 输入范围：数值区间或枚举值集合（仅数值/滑块/下拉类输入有效） */
  range?: R;
  /** 可见性，缺省为始终可见 */
  visible?: (ctx: ConfigVisibilityContext) => boolean | undefined;
  /** 子选项标记：面板缩进渲染，呈现与紧邻其上父选项的从属层级（仅视觉；逻辑联动走
   *  visible 与运行时门控）。注册时须紧随父选项。 */
  sub?: boolean;
}

/** 复选框类配置项 */
interface CheckboxConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, boolean>,
  boolean,
  never
> {
  type: "checkbox";
}

/** 文本类配置项 */
interface TextConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, string>,
  string,
  never
> {
  type: "text";
}

/** 取色器类配置项 */
interface ColorpickerConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, string>,
  string,
  never
> {
  type: "colorpicker";
}

/** 数字类配置项 */
interface NumberConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, number>,
  number,
  InputValueNumericRange
> {
  type: "number";
}

/** 滑块类配置项 */
interface SliderConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, number>,
  number,
  InputValueFiniteNumericRange
> {
  type: "slider";
}

/** 快捷键类配置项 */
interface KeybindConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, Key>,
  Key,
  never
> {
  type: "keybind";
}

/**
 * 本地背景图池。配置值只记录图片数量（用于让设置面板感知变化），
 * 图片实体存放在 GM storage，见 `background/BackgroundRepository.ts`。
 */
interface BackgroundPoolConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, number>,
  number,
  never
> {
  type: "backgroundPool";
}

/** 置顶模组列表编辑器类配置项（ID 逗号串存储，编辑器组件解析为行） */
interface PinnedModsEditorConfigParams extends ConfigParamsBase<"pinnedModsList", string, never> {
  type: "pinnedModsEditor";
}

/** 单选按钮组式的枚举值选择器（选项少、需平铺可见时用；无使用方，保留理由见 InputType 内注释） */
interface RadioGroupConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, number>,
  number,
  InputValueSet
> {
  type: "radioGroup";
}

/** 下拉菜单类配置项 */
interface DropdownConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, number>,
  number,
  InputValueSet
> {
  type: "dropdownMenu";
}

/** 下拉文本类配置项 */
interface DropdownTextConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, string>,
  string,
  never
> {
  type: "dropdownTextMenu";
  /** 输入框的候选列表 */
  suggestion?: InputSimplifiedSuggestion[];
}

/** 主题样式包类配置项（一套 = 主配色 + 副配色，写入两个 themeColor 键） */
interface ThemePackConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, string>,
  string,
  never
> {
  type: "themepack";
}

/** `ConfigUtils.add` 接受的注册参数：以 `type` 区分的各种输入类型 */
type ConfigParams =
  | CheckboxConfigParams
  | TextConfigParams
  | ColorpickerConfigParams
  | NumberConfigParams
  | SliderConfigParams
  | KeybindConfigParams
  | DropdownConfigParams
  | DropdownTextConfigParams
  | ThemePackConfigParams
  | BackgroundPoolConfigParams
  | PinnedModsEditorConfigParams
  | RadioGroupConfigParams;

/** 用于决定配置项是否显示的上下文 */
interface ConfigVisibilityContext {
  /** 所有配置项 */
  configs: import("../config/ConfigRepository.ts").ConfigRepository;
  /** 当前是否为移动端环境 _（不具有响应性）_ */
  mobile: boolean;
  /** 当前用户组 _（不具有响应性）_ */
  permission: Permission;
}

interface Item {
  /**
   * 该物品的百科资料 ID，
   * 未绑定百科资料时为 `0`
   */
  id: number;
  /**
   * 该物品的在百科中的资料类型编号，
   * 留空视为 `1` = 物品/方块
   */
  itemType?: number;
  /**
   * 该物品在百科中所属模组 ID
   */
  classID: number;
  /** 模组缩写 */
  classAbbr?: string;
  /** 该物品在百科中的所属模组主要名称 */
  className?: string;
  /** 模组次要名称 */
  classEname?: string;
  /** 注册名 */
  registerName?: string;
  /**
   * Meta ID
   * 仅用于 Minecraft 1.13-
   */
  metadata?: number;
  /** 小图标的 Base64 码 */
  smallIcon?: string;
  /** 大图标的 Base64 码 */
  largeIcon?: string;
  /** 物品的主要名称 */
  name: string;
  /** 物品的次要名称 */
  englishName?: string;
  /**
   * 具体意义视 JSON 来源/用途决定
   * - 百科内资料导出 -> 在百科中的资料分类
   * - 游戏内物品导出 -> 创造模式物品栏名称
   */
  creativeTabName?: string;
  /** 物品在百科中所属的版本分支 */
  branch?: string;
  /**
   * 若属于物品，则：若是 `BlockItem` 则为 `Block`，否则为 `Item`；
   * 若属于实体，则为 `Entity`
   */
  type?: "Block" | "Item" | "Entity";
  /**
   * 如果是合并子资料，则代表合并至的父资料百科内 ID
   * 否则此项留空
   */
  jumpTo?: number;
  /** 是否是合并父资料 */
  jumpParent?: boolean;
  /**
   * 如果是综合子资料，则代表综合至的父资料百科内 ID
   * 否则此项留空
   */
  generalTo?: number;
  /** 是否是综合父资料 */
  generalParent?: boolean;
  /** 若是综合父资料，则统计其子资料的数量 */
  generalNum?: number;
  /**
   * 矿物词典 / 物品标签列表的序列化
   *
   * 以单个逗号 `,` 不带空格分隔
   *
   * 每项无引号 `""` 包裹，无前缀 `#`；
   * 最外层*有*方括号 `[]`
   *
   * 合法的例子: `[minecraft:piglin_loved,forge:ingots/gold]`
   */
  OredictList?: string;
  /**
   * 可用挖掘工具的序列化
   *
   * 每一项都是一个物品的百科资料 ID 而非注册名
   * 以单个逗号 `,` 不带空格分隔
   *
   * 每项无引号 `""` 包裹，无前缀 `#`；
   * 最外层*有*方括号 `[]`
   *
   * 合法的例子: `[1,2]`
   */
  harvestTools?: string;
  /**
   * 最大堆叠（百科旧版也称“最大叠加”，今已更正）
   * 一些环境下使用别名 `maxStacksSize`，脚本统一使用 `maxStackSize`
   */
  maxStackSize?: number;
  /** 最大耐久 */
  maxDurability?: number;
  /** 正文内容 */
  content?: string;
}
type ItemList = Item[];

/** 合成表配方的槽位内容：单物品 ID 字符串，或同一槽位可接受多物品时的 ID 数组 */
type RecipeIngredient = string | string[];
/** 合成表配方的一行数据（槽位映射 + GUI 绑定）；序列化形态与上游 jsonframe 逐字节一致 */
interface Recipe {
  in_id?: Record<string, RecipeIngredient>;
  out_id?: Record<string, RecipeIngredient>;
  in_num?: Record<string, number>;
  out_num?: Record<string, number>;
  in_chance?: Record<string, number>;
  out_chance?: Record<string, number>;
  power_num?: Record<string, string>;
  /** 配方所属 GUI 的数字 ID（站点服务器模板标识） */
  gui_id: string;
}
/** 拆解后的简单配方：输入/输出槽位只允许单物品（多物品槽拆成多条简单配方后上传） */
interface SimpleRecipe extends Recipe {
  in_id?: Record<string, string>;
  out_id?: Record<string, string>;
}
type RecipeList = Recipe[];

/** 各导出器导出的物品数据，需经 `normalizeExportedItem` 归一化后才能作为 `Item` 使用 */
interface UnpurifiedItem extends Omit<Item, "maxStackSize" | "maxDurability"> {
  /** 对应原 maxStackSize（IRR、IconR 的 Forge 移植、LMS、MAEx） */
  maxStacksSize?: number;
  /** 对应原 creativeTabName（Darknight 的移植不输出该字段） */
  CreativeTabName?: string;
  /** IconR v2 会把堆叠数与耐久序列化成字符串 */
  maxStackSize?: number | string;
  /** 同上，IconR v2 为字符串 */
  maxDurability?: number | string;
  /** IconR v2 的物品标签，以数组形式输出，需转换为 {@link Item.OredictList} */
  TagList?: string[] | string;
  /** MAEx 的合并文件（`<ns>_all.json`）用该字段区分物品/实体/效果/流体 */
  kind?: string;
}

interface ItemIcon {
  itemPrimaryKey: number;
  smallIcon?: Blob;
  largeIcon?: Blob;
}

interface Class {
  id: number;
  name: string;
  englishName: string;
  abbr: string;
  cover?: string;
}

interface Author {
  id: number;
  name: string;
  alias: string;
  isTeam: boolean;
}

interface Oredict {
  id: string;
}

interface AutoLinkSearchTag {
  /** 匹配总分值 */
  matchScore: number;
  /** 是否完全匹配 ID */
  isAbsoluteMatches?: boolean;
  /** 所属模组是否匹配 */
  isModMatches?: boolean;
  /** 是否是原版系物品 */
  isModVanilla?: boolean;
  /** 附属模组是否匹配 */
  isModExpansionMatches?: boolean;
  /** 前置模组是否匹配 */
  isModDependenceMatches?: boolean;
  /** 成功匹配的字段与匹配范围 */
  ranges?: Partial<Record<keyof Item, [number, number][]>>;
}
type AutoLinkEntryType = "item" | "class" | "modpack" | "author" | "oredict";
interface AutoLinkBaseEntry {
  searchTag: AutoLinkSearchTag;
  type: AutoLinkEntryType;
}
interface AutoLinkItemEntry extends AutoLinkBaseEntry {
  data: Item;
  type: "item";
}
interface AutoLinkClassEntry extends AutoLinkBaseEntry {
  data: Class;
  type: "class" | "modpack";
}
interface AutoLinkAuthorEntry extends AutoLinkBaseEntry {
  data: Author;
  type: "author";
}
interface AutoLinkOredictEntry extends AutoLinkBaseEntry {
  data: Oredict;
  type: "oredict";
}
type AutoLinkEntry =
  AutoLinkItemEntry | AutoLinkClassEntry | AutoLinkAuthorEntry | AutoLinkOredictEntry;
type AutoLinkEntries = AutoLinkEntry[];

interface ChangedStorage {
  id: string;
  timestamp: number;
  item: string;
  key: string;
}

/** 一个表达自定义资料类型的数据 */
interface ItemType {
  /** 所属模组 ID */
  classID: number;
  /** 资料类型的数字 ID */
  typeID: number;
  /** 资料类型 FontAwesome 图标代码，不要忽略前缀 `fa-` 或 `fas-` 等，若是百科原生类型（`classID` = 0）则为单字符 */
  icon: string;
  /** 资料类型名称 */
  text: string;
  /** 资料类型的十六进制格式颜色，带有前缀 `#` */
  color: string;
}

interface Profile {
  /** 用户头像的图片 URL */
  avatar: string;

  /**
   * 用户*当前使用*的昵称，可以在百科个人主页设置里修改
   *
   * 注意不要和 `username` 混淆，默认二者相同
   */
  nickname: string;

  /**
   * 用户*注册使用*的昵称，已被使用的昵称无法重复使用，
   * 一经设置无法更改，QQ 登录则为 “QQ酱<百科用户ID>”
   *
   * 注意不要和 `nickname` 混淆，默认二者相同
   */
  username: string;

  /** 用户的注册时间戳 (毫秒单位)，用于科龄计算和周年提醒 */
  regTime: number;
  /** 主站用户等级，注意不要和社群用户等级混淆 */
  lv: number;

  /**
   * 主站用户组，通常表示为下列字符串之一：
   * - 百科用户
   * - 百科编辑员
   * - 资深编辑员
   * - 禁止发言
   * - 禁止编辑
   * - 禁止访问
   */
  userGroup: string;

  /** 总编辑字节数 */
  editByte: number;
  /** 总编辑次数 */
  editNum: number;
  /** 平均字节数，只计正文有字节数增加的编辑 */
  editAvg: number;
  /** 编辑员区域的模组 ID 列表，以单个逗号 `,` 分隔 */
  editorModList?: string;
  /** 管理员区域的模组 ID 列表，以单个逗号 `,` 分隔 */
  adminModList?: string;
  /** 开发者区域的模组 ID 列表，以单个逗号 `,` 分隔 */
  devModList?: string;
  /** 权限等级 */
  permission: import("../config/ConfigUtils").Permission;
  /** 该数据上次更新的时间戳 */
  lastUpdated?: number;

  /**
   * 关注模组列表
   */
  subscribeModlist?: number[];
}

interface VerifyContent {
  row: JQuery;
  title: string;
  currentCell: JQuery;
  previousCell: JQuery;
  currentText: JQuery;
  previousText: JQuery;
  current: JQuery;
  previous: JQuery;
}

interface VerifyCheckResult {
  error: string[];
  warning: string[];
  info: string[];
}

/** 表格行的数据形状：一行即一个普通对象（键 = 数据字段，值任意）。泛型 T 是字段名到字段类型的映射 */
// 以后会考虑给 Table 加另外一个泛型参数来限定各列数据类型
// eslint-disable-next-line
type TableAcceptable = Record<string, any>;
/** 单列配置：`name` 是表头文案；`displayRule` 决定该展示列如何把（可能多个）字段渲染成 HTML/文本 */
interface ColumnOption<T> {
  readonly name: string;
  readonly displayRule?: TableDisplayRule<T>;
}
/** 所有列的配置表：键 = 展示列名（通常与数据字段同名），值 = 该列配置 */
type ColumnOptions<T> = Record<string, ColumnOption<T>>;
/** 单列初始化器：只给表头名的字符串，或「表头名 + 展示规则」的二元组 */
type ColumnOptionInitializer<T> = string | [string, TableDisplayRule<T>];
/** 列配置初始化表：交给组件后由 `TableUtils.parseColumnOptionsInitializer` 逐一归一化 */
type ColumnOptionsInitializer<T> = Record<string, ColumnOptionInitializer<T>>;

/**
 * 归一化后的编辑配置：键 = 数据字段。
 * 两个映射部分的交叉类型表达「该字段是否允许缺省」——
 * 值为 `undefined` 的字段被划入带 `optional: true` 的一边，其余字段走另一边。
 */
type EditConfigs<T> = {
  [P in keyof T as T[P] extends undefined ? P : never]: TableInputOption & {
    optional: true;
  };
} & {
  [P in keyof T as T[P] extends undefined ? never : P]: TableInputOption;
}; // Record<keyof T, InputOption>;
/**
 * 单个字段的编辑配置初始化器（归一化前的各种简写形态）：
 * 空值（只读）、`InputType` 数值、`InputLimit`/`InputOption`/`TableInputOption` 对象、`{ readonly: true }`。
 */
type EditOptionInitializer =
  null | undefined | InputType | InputLimit | InputOption | TableInputOption | { readonly: true };
/** 全部字段的编辑配置初始化表 */
type EditOptionsInitializer<T> = Record<keyof T, EditOptionInitializer>;

/**
 * 组件内部的一行数据包装：
 * - `content` —— 原始数据对象（只读展示以它为准）；
 * - `selected` —— 是否被选中；
 * - `edited` —— 尚未保存的字段改动（双击编辑后暂存于此，`saveAll` 时写回 `content`）。
 */
interface TableRowData<T> {
  content: T;
  selected?: boolean;
  edited?: Partial<T>;
}

/** 「行索引 → 行数据」映射，是各编辑命令 execute 的返回值 / undo 的入参，用于成批记录改动 */
type TableDataMap<T extends TableAcceptable> = Record<number, T>;
/** 被选中行的行索引集合（升序） */
type TableRowSelection = number[];
/** 行数据列表（一整个表格的数据体） */
type TableDataList<T extends TableAcceptable> = T[];

/** 虚拟滚动当前渲染区间的左右闭区间边界（数据行索引） */
interface TableRowRange {
  l: number;
  r: number;
}

/**
 * 展示规则：把某展示列的原始值与（可选的）整行数据渲染成可展示内容。
 * 输入 `unit` 即列值的原始数据，`row` 为该字段所在整行（便于一个展示列综合多个字段）；
 * 返回 HTML/文本/数字，返回 `null`/`undefined` 时组件显示「∅」。
 */
// 以后会考虑给 Table 加另外一个泛型参数来限定各列数据类型
type TableDisplayRule<T> = (
  unit: any, // eslint-disable-line
  row: Partial<T>,
) => JQuery | string | number | null | undefined;

/**
 * 表格的「命令执行上下文」：`GenericTable` 暴露给各 `Command` 的操作面。
 * 命令只调用这些方法、不直接接触组件内部状态，从而让 execute/undo/redo 可回放。
 */
interface TableContext<T extends TableAcceptable> {
  empty: () => void;
  showLoading: () => void;
  refreshAll: () => void;
  getData: (index: number) => T;
  getRowData: (index: number) => TableRowData<T>;
  editData: (index: number, key: keyof T, value: unknown) => void;
  appendData: (data: T) => void;
  appendDataList: (dataList: TableDataList<T>) => void;
  insertRow: (index: number, newData?: T) => void;
  insertRowWithDataMap: (dataMap: TableDataMap<T>) => void;
  insertMultipleRowWithDataMap: (dataMap: TableDataMap<T>) => void;
  deleteRow: (index: number) => TableDataMap<T>;
  deleteMultipleRow: (selection: TableRowSelection) => TableDataMap<T>;
  copyRow: (selection: TableRowSelection) => void;
  pasteRow: (index: number) => TableDataMap<T>;
  dataMapToSelection: (dataMap: TableDataMap<T>) => number[];
}

type ConfigParser<TConfig extends object> = (config: string) => TConfig;
type DataParser<TData extends TableAcceptable> = (key: string, value: unknown) => TData;

type TimerDataGetter = () => number;
type TimerDataFormatter = (t: number) => string;

/**
 * 候选列表的「输入元素」：候选列表真正**读写文本**的那个 input / textarea。
 * 与「交互元素」区分开是为了复用——同一个按钮/容器可以只是被点击才弹出列表，
 * 而文本的读写、选区维护、补全替换都发生在另一个隐藏的 input 上
 * （典型用例见 `DropdownMenuInput.vue`：`ref="input"` 负责交互、`ref="valueInput"` 负责输入逻辑）。
 */
type InputListBindElement = HTMLInputElement | HTMLTextAreaElement;
/** 初始化候选列表：在输入框获得焦点时调用，返回本次要使用的候选（可含简写形式） */
type InputListOnInitSuggestion = () => InputSimplifiedSuggestion[];
/** 修改候选列表（新增/删除/改名后回调）：接收变更后的完整列表，返回是否保存成功（失败时列表会回滚提示） */
type InputListOnModifySuggestion = (list: InputSuggestion[]) => boolean;

/** 候选数据提供方式之一：手动指定初始化与修改时的回调函数（只读场景不需 `onModifySuggestion`） */
interface SuggestionCallbackManager {
  // 手动指定初始化与修改时的回调函数
  onInitSuggestion: InputListOnInitSuggestion;
  onModifySuggestion?: InputListOnModifySuggestion;
}
/** 候选数据提供方式之二：给出配置读写器与配置键名，候选列表自动从配置中加载与保存 */
interface SuggestionConfigManager {
  // 或是：设定好配置提供器和配置键名，组件自动从配置中获取推荐列表
  configs: import("../config/ConfigRepository").ConfigRepository;
  configKey: string;
}

type InputListOption = import("./props").InputListOption;

type PopoverOption = InputListOption;

interface McmodItemEditorInnerData {
  /**
   * HTML 正文。
   */
  content?: string;

  /**
   * 资料封面的 URL。
   *
   * > 可上传一张游戏截图作为封面，适用于非“物品/方块”的资料，裁剪比例为16:10，
   * 上传后会根据图像实际大小自动转换为合适的尺寸 (720x450、480x300、240x150)。不可上传与资料无关或不清晰、边缘有瑕疵的封面。
   */
  "cover-data"?: string;

  /**
   * 本次编辑是否要求**删除封面**。
   */
  "cover-delete"?: { 0: "0" | "1" };

  /**
   * 资料的**主要名称**。新建资料时，通常为必填项。
   *
   * > 有汉化则填之，否则填其他语言名。译名需来自官方或大型社区汉化团队，
   * 不可擅自随意添加，详见编辑帮助中的《主站通用命名规则》。
   *
   * @see https://bbs.mcmod.cn/thread-653-1-1.html 《[#4] 主站通用命名规则》
   */
  name?: string;

  /**
   * 资料的**次要名称**。
   *
   * > 有汉化则填原名，否则留空。详见编辑帮助中的《主站通用命名规则》。
   *
   * @see https://bbs.mcmod.cn/thread-653-1-1.html 《[#4] 主站通用命名规则》
   */
  ename?: string;

  /**
   * 资料所属的**资料分类**的名称（*不*是数字 ID）。
   *
   * > 相同分类的资料会显示在一起，新分类在提交后会自动创建，分类内若没有资料则会被自动清理。
   */
  type?: string;

  /**
   * 资料所属的**资料类型**。键值 Number() 后必须是正整数，代表资料类型的数字 ID。
   *
   * @warning 考虑到自定义资料类型在解析时可能会因为脚本尚未记录此名称而解析失败，在解析返回的结果中允许
   * 将 ID 设置为 -1 以标记为解析失败（而不是缺少此字段）。
   *
   * > 资料的所属类型。
   */
  category?: { 0: string };

  /**
   * 物品**小图标**的 Base64 编码，带有 MIME 数据。
   *
   * > 尺寸统一为 32x32，BUFF/DEBUFF类型允许为 36x36（大/小图标的比例需一致，例如小图标使用 36x36，大图标则需使用 144x144）。
   * 请到游戏资源文件夹中找原版纹理的透明图标，不允许上传带有背景/比例尺寸不正常/手动截图/模糊的图标。
   */
  "icon-32x-data"?: string;

  /**
   * 是否**锁定小图标**。
   */
  "icon-32x-lock"?: { 0: "0" | "1" };

  /**
   * 本次编辑是否要求**删除小图标**。
   */
  "icon-32x-delete"?: { 0: "0" | "1" };

  /**
   * 物品**大图标**的 Base64 编码，带有 MIME 数据。
   *
   * > 尺寸统一为 128x128，BUFF/DEBUFF类型允许为 144x144（大/小图标的比例需一致，例如小图标使用 36x36，大图标则需使用 144x144）。
   * 请到游戏资源文件夹中找原版纹理的透明图标，不允许上传带有背景/比例尺寸不正常/手动截图/模糊的图标。
   */
  "icon-128x-data"?: string;

  /**
   * 是否**锁定大图标**。
   */
  "icon-128x-lock"?: { 0: "0" | "1" };

  /**
   * 本次编辑是否要求**删除大图标**。
   */
  "icon-128x-delete"?: { 0: "0" | "1" };

  /**
   * 若资料是**综合子资料**，则为 `"1"`，否则为 `"0"`。
   */
  "is-general-node"?: "0" | "1";

  /**
   * 若资料是**综合父资料**，则为 `"1"`，否则为 `"0"`。
   */
  "is-general-parents"?: "0" | "1";

  /**
   * 物品的**采集工具**。`id` 为工具在百科内的数字 ID，Number() 后必须为正整数。
   *
   * > 适用于“物品/方块”的资料，非破坏性挖掘最低所需要的工具。
   */
  tool?: Record<number, { id: string }>;

  /**
   * 本物品的所有**矿物词典**或**物品标签**，以单个半角逗号不加空格分隔。
   *
   * > 适用于“物品/方块”的资料，可填写 Forge 矿物词典与 1.13+ 的物品标签或其他模组引擎提供的物品通用标识。
   */
  oredict?: string;

  /**
   * 本物品的**注册名**。
   *
   * > 适用于“物品/方块”、“群系/群落”、“生物/实体”、“BUFF/DEBUFF”、“附魔/魔咒”、“维度/世界”、“自然生成（结构/地物/拼图）”的资料，
   * 注意是注册名而非变量名，且必须带有 MODID，不能含有空格等非法字符 (例子: minecraft:coal_ore)，重要字段，不确定不要改。
   */
  regname?: string;

  /**
   * 本物品的**最大耐久**。
   *
   * *Number() 后必须是介于 [1, 2^31-1] 的整数。*
   *
   * > 适用于“物品/方块”的资料，物品的最大耐久度 (即损耗值-Damage 在 1.13+ 变为独立的 NBT 标签)。
   */
  damage?: string;

  /**
   * 本物品的**最大堆叠**（旧也称**最大叠加**），Number() 后必须为正整数。
   *
   * > 适用于“物品/方块”的资料，单组最大的堆叠数量。
   */
  maxstack?: string;

  /**
   * 本物品的**元数据**。
   *
   * > 适用于“物品/方块”的资料，在 1.12 及以下版本物品的 metadata，通常用来区分同类方块 (例如不同颜色的染色玻璃)，重要字段，不确定不要改。
   */
  metadata?: string;
}

interface McmodClassEditorInnerData {
  /**
   * 本模组所有参与的活动的英文 ID，以单个半角逗号不加空格分隔。
   * 例如：`Teacon2026`, `Teaconjiachen`, `ModFestCanival`, `Modoff2Reforged`, `TheModdingTrials`。
   *
   * > 选择前请先确认该模组已经参与了指定的活动。
   */
  activity?: { 0: string };

  /**
   * 本模组支持的所有**运作方式**，键名为数值的顺序索引。
   *
   * > 开发此模组所使用的引擎或者模组运行原理，包括引擎自身。
   */
  api?: Record<number, ValueOf<typeof import("../Values").Values.loaderID>>;

  /**
   * 本模组的 **Mod 作者/开发团队**信息。
   *
   * > 编辑时，请先搜索添加现有的作者，搜不到的情况下再新建，否则会出现重复。使用默认前缀会自动根据情况显示“开发团队”、“作者”或“成员”。
   *
   * *两个字段的数字索引必须在本字段对象中全局唯一*，索引决定了本模组作者列表的顺序（已有作者和新增作者会在同一个列表中混合显示）。
   */
  author?: {
    /** 新建模组的同时新建的作者。这些作者尚未被正式添加，因此无对应数字 ID，只记录名称信息 */
    add?: Record<
      number,
      {
        name: string;
        /** 作者职位。若为「自动」或「自定义」则缺省。可能带有异常空串，处理时记得清洗 */
        select?: (keyof typeof import("../Values").Values.authorPositionMap | "")[];
        /** 当作者职位为 `other`（其他）时，提供用户输入的自定义职位名称 */
        custom?: string;
      }
    >;
    /** 已被百科正式收录的作者列表 */
    link?: Record<
      number,
      {
        /** 作者在百科内的数字 ID，Number() 后必须为正整数 */
        id: string;
        /** 作者职位。若为「自动」或「自定义」则缺省。可能带有异常空串，处理时记得清洗 */
        select?: (keyof typeof import("../Values").Values.authorPositionMap | "")[];
        /** 当作者职位为 `other`（其他）时，提供用户输入的自定义职位名称 */
        custom?: string;
      }
    >;
  };

  /**
   * **模组元素**，包括核心元素、世界生成器与杂项。
   *
   * > 模组中所包含的元素，核心元素是一个 Mod 最核心的玩法，只能选择一种。详见编辑帮助中的《模组元素定义与优先级》。
   *
   * @see https://bbs.mcmod.cn/thread-2704-1-1.html 《[#7] 模组元素定义与优先级》
   */
  category?: Record<
    number,
    ElementOf<typeof import("../Values.ts").Values.classCategories>["value"]
  >;

  /**
   * > 该模组在 CurseForge 中的项目 ID，没有 CurseForge 地址可忽略。
   *
   * 多个 ID 以单个半角逗号不加空格分隔，各个 ID 被解析后必须为正整数。
   */
  cfprojectid?: string;

  /**
   * HTML 正文。
   */
  content?: string;

  /**
   * 模组封面的 URL。
   *
   * > 上传能够辨识此模组的 LOGO 或游戏截图，边缘不能有影响观感的留白或重要部位被裁剪，裁剪比例为 16:10，
   * 上传后会根据图像实际大小自动转换为合适的尺寸 (720x450、480x300、240x150)。
   * 不可上传与模组无关或不清晰、边缘有瑕疵的封面。
   */
  "cover-data"?: string;

  /**
   * 本次编辑是否要求**删除封面**。
   */
  "cover-delete"?: { 0: "0" | "1" };

  /**
   * 模组的**次要名称**。
   *
   * > 有汉化则填原名，否则留空。详见编辑帮助中的《主站通用命名规则》。
   *
   * @see https://bbs.mcmod.cn/thread-653-1-1.html 《[#4] 主站通用命名规则》
   */
  ename?: string;

  /**
   * > 仅看名称与封面或许无法理解模组的作用，使用**模组简介**来用一句话简要概括这个模组，方便在列表中查看。
   */
  intro?: string;

  /**
   * > 用于为 MC 百科搜索追加的**辅助关键词**，例如模组别名、模组外号、分词。禁止滥用，不清楚用法请留空。
   *
   * 以单个半角逗号不加空格分隔。
   */
  keys?: string;

  /**
   * > 如果有特别需要，可使用条件组功能实现精确表达**开源许可协议**。
   *
   * > - 源码：源代码。
   * > - 资产：纹理、音频、模型等内容。
   * > - 构件：最终生成的模组文件，通常为 jar。
   *
   * > 注意：在构件发布站（例如 CurseForge）中声明的协议不能算作源码协议，源码协议以源码所在地为准。
   */
  license?: Record<
    number,
    {
      /** 条件组名称，空串显示为「通用」 */
      title: string;
      /** 本条件组所含的许可协议列表 */
      list: Record<
        number,
        {
          /** 指定本协议适用的区域（源码/资产/构建）。若为 `string` 类型，则属于自定义类型 */
          type: string | (keyof typeof import("../Values").Values.licenseTypeMap)[];
          /** 协议英文 ID */
          name: keyof typeof import("../Values").Values.licenseName;
          /** 开源信息链接 */
          link: string;
          /** 开源信息备注 */
          text: string;
        }
      >;
    }
  >;

  /**
   * > 可添加用于导向的正规网站链接，用于导航与考证模组真实性，请勿添加非正规网站的链接。
   * > 与模组没有直接关联的作者个人链接需要添加至作者页面。
   */
  link?: Record<
    number,
    {
      /** 链接所指向的站点 ID */
      title: keyof typeof import("../Values").Values.siteMap;
      /** 链接 URL */
      href: string;
      /**
       * > 在此处可以填写链接备注（例如：“Forge”、“已失效”等），会在鼠标悬浮时显示。
       * 请勿添加与前缀相同的冗余备注（例如：CurseForge、GitHub）。
       */
      text: string;
      /** 当 `title` 为 `other`（其他）时，用户输入的自定义站点名称。 */
      custom: string;
    }
  >;

  /**
   * > 此模组所支持的MC原版版本，选择条件为作者声称支持+实际支持
   * （意外支持的版本、实际不支持的版本无需添加）。
   */
  mcversion?: Record<
    ValueOf<keyof typeof import("../Values").Values.loaderID>,
    Record<number, keyof typeof import("../Values").Values.mcVersionMap>
  >;

  /**
   * 此模组运行的**客户端需求**。*只有第一个键会被读取。*
   *
   * > - 需装：需要正确安装在对应端上才能运行模组。
   * > - 可选：不安装也可以运行模组，但安装后提供额外的功能。
   * > - 无效：安装后不会有任何效果，或是造成无法启动。
   */
  "mode-1"?: Record<number, keyof typeof import("../Values").Values.modEnvironmentModeMap>;

  /**
   * 此模组运行的**服务端需求**。*只有第一个键会被读取。*
   *
   * > - 需装：需要正确安装在对应端上才能运行模组。
   * > - 可选：不安装也可以运行模组，但安装后提供额外的功能。
   * > - 无效：安装后不会有任何效果，或是造成无法启动。
   */
  "mode-2"?: Record<number, keyof typeof import("../Values").Values.modEnvironmentModeMap>;

  /**
   * > 模组的 **MODID**，大小写敏感，Forge Mod 通常会写在 mcmod.info 或 mods.toml 文件中，
   * Fabric Mod 通常会写在 fabric.mod.json 文件中，NeoForge Mod 通常会写在 neoforge.mods.toml 文件中，
   * 也可以通过物品注册名的前缀获取，重要字段，不确定不要改。
   *
   * 多个 ID 以单个半角逗号不加空格分隔。
   */
  modid?: string;

  /**
   * > 填写该模组在 Modrinth 中的项目 ID，没有 Modrinth 地址可忽略。
   *
   * 多个 ID 以单个半角逗号不加空格分隔。
   */
  mrprojectid?: string;

  /**
   * 模组的**主要名称**。新建模组时，通常为必填项。
   *
   * > 有汉化则填之，否则填其他语言名。译名需来自官方或大型社区汉化团队，
   * 不可擅自随意添加，详见编辑帮助中的《主站通用命名规则》。
   *
   * @see https://bbs.mcmod.cn/thread-653-1-1.html 《[#4] 主站通用命名规则》
   */
  name?: string;

  /**
   * 模组的**支持平台**。Java 版 = 1，基岩版 = 2。*是复选栏，部分模组同时拥有支持双平台的版本。*
   *
   * > 此模组所支持的 Minecraft 平台。
   */
  platform?: Record<number, keyof typeof import("../Values").Values.modPlatformMap>;

  /**
   * > 此模组**与其他模组的关系**，关系组条件尽量用标准格式，
   * 例如“1.8 / 1.9”、“1.7.10 ~ 1.12.2”、“> 1.7.10”等（不写条件默认为通用）。
   *
   * > - 前置：本模组必须依靠这些前置模组才能启动游戏。
   * > - 拓展：这些模组向此模组追加了一些东西，可有可无且无法独立运行。
   * > - 联动：两个模组之间皆可独立存在并启动游戏，且一方为另一方添加了专属的资源或代码（编辑时需注意是否为单向联动）。
   *
   * > 模组关系并非由玩家玩法或魔改来判定，而是根据代码层面判定，详见编辑帮助中的《模组关系的定义》。
   *
   * @see https://bbs.mcmod.cn/thread-2771-1-1.html 《[#8] 模组关系的定义》
   */
  relation?: Record<
    number,
    {
      /** 条件组名称，空串显示为「通用」 */
      title: string;
      /** 本条件组所包含的具体关系列表 */
      list: Record<
        number,
        {
          /** 关联类型。1 = 前置；2 = 拓展；3 = 联动 */
          type: keyof typeof import("../Values").Values.modRelationTypeMap;
          /** 关联的模组数字 ID，Number() 后必须为正整数 */
          id: string;
        }
      >;
    }
  >;

  /**
   * 0 = 不显示，1 = 开源，2 = 闭源。只有第一个键会被读取。
   *
   * > 请选择该模组的**开源状态**。
   * > - 不显示：不确定是否存在源码及协议、源码可见但设为 ARR、仅有协议、矛盾、无法确认，或是有争议。
   * > - 开源：作者已公开模组源码，并指定了开源许可协议。
   * > - 闭源：已确认无任何可见源码及协议，或作者已声明不会公开模组源码。
   */
  source?: Record<number, keyof typeof import("../Values").Values.modSourceMap>;

  /**
   * 0 = 不确定，1 = 活跃，2 = 半弃坑，3 = 停更。只有第一个键会被读取。
   *
   * > 请选择目前最适合该模组的**官方状态**。
   * > - 活跃：状态正常，保持更新。
   * > - 半弃坑：开发成员超过 6 个月但不满 1 年: (没有发布本模组更新文件 或 仅发布了本模组相关更新计划)。
   * > - 停更：开发成员超过1年没有发布本模组更新文件，或明确表示弃坑。
   */
  status?: Record<number, keyof typeof import("../Values").Values.modStatusMap>;

  /**
   * 模组的**简写名称**。
   *
   * 实际允许输入：
   * - ASCII 符号与数字；
   * - 拉丁字母及其带变音扩展形式；
   * - 西里尔字母和希腊字母。
   *
   * 不允许空格和中文。
   *
   * > 模组的通用简称/缩写，只能为字母、符号或数字。
   * 必须已在社区内频繁使用或由作者提供，例：GT6、TiC2。详见编辑帮助中的《主站通用命名规则》。
   *
   * @see https://bbs.mcmod.cn/thread-653-1-1.html 《[#4] 主站通用命名规则》
   */
  sname?: string;

  /**
   * **模组标签**。以单个半角逗号不加空格分隔。
   *
   * > 用于方便查找有相同标签的模组。
   */
  tag?: string;
}

interface McmodTabEditorInnerData {
  /**
   * 合成表使用的 **GUI**。键值 Number() 后必须是正整数，代表 GUI 的数字 ID。
   */
  gui?: string;

  /**
   * 合成表的**摆放要求**。*只有第一个键会被读取。*
   *
   * 注意映射关系，`"0"` 为有序合成，`"1"` 为无序合成。
   */
  orderly?: Record<number, "0" | "1">;

  /**
   * 合成表的**模组要求**，键名为数值的顺序索引，键值 Number() 后必须是正整数，
   * 代表所要求的模组在百科内的数字 ID。
   */
  others?: Record<number, string>;

  /**
   * 合成表的**原料类型**，键名必须和原料格的编号严格对应（如 2 号原料的索引必须是 2），键值含义如下：
   * - 若可被解析为正整数，则代表一个独立的物品资料，含义为其在百科内的数字 ID；
   * - 否则，代表矿物词典/物品标签。
   */
  "slot-in-item"?: Record<number, string>;

  /**
   * 合成表的**原料数量**，键名必须和原料格的编号严格对应（如 2 号原料的索引必须是 2），
   * 键值必须可被解析为正整数，代表原料数量。
   */
  "slot-in-number"?: Record<number, string>;

  /**
   * 合成表的**原料消耗概率**，键名必须和原料格的编号严格对应（如 2 号原料的索引必须是 2），
   * 键值必须可被解析为正实数，代表原料消耗概率。
   */
  "slot-in-chance"?: Record<number, string>;

  /**
   * 合成表的**产物类型**，键名必须和产物格的编号严格对应（如 2 号产物的索引必须是 2），
   * 键值必须可被解析为正整数，代表产物的资料在百科内的数字 ID。*不接受矿物词典/物品标签*，此类字段在试图提交时会被拦截。
   */
  "slot-out-item"?: Record<number, string>;

  /**
   * 合成表的**产物数量**，键名必须和产物格的编号严格对应（如 2 号产物的索引必须是 2），
   * 键值必须可被解析为正整数，代表原料数量。
   */
  "slot-out-number"?: Record<number, string>;

  /**
   * 合成表的**产物出产概率**，键名必须和产物格的编号严格对应（如 2 号产物的索引必须是 2），
   * 键值必须可被解析为正实数，代表原料消耗概率。
   */
  "slot-out-chance"?: Record<number, string>;

  /**
   * 合成表的**燃料数量**，键名必须和燃料格的编号严格对应（如 2 号燃料的索引必须是 2），
   * 键值必须可被解析为正整数，代表燃料数量。
   */
  "slot-fuel-number"?: Record<number, string>;

  /** 开始版本 */
  startver?: string;

  /** 结束版本 */
  endver?: string;

  /** 备注 */
  text?: string;
}

interface ClassName {
  className: string;
  classEname: string;
  classAbbr: string;
}

interface Key {
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  keyCode?: number;
  key?: string;
}

/** 菜单项显示规则：接收右键事件，返回该项在本次右键下是否应显示 */
type ContextMenuDisplayRule = (e: PointerEvent) => boolean;
/** 菜单项回调：接收**打开菜单的那次右键事件**（非点击菜单项的 click），供宿主定位被右键的对象 */
type ContextMenuCallback = (e: PointerEvent) => void;

/** 右键菜单项 */
type ContextMenuItem = {
  /** 唯一标识 */
  key: string;
  /** 要应用到文字上的 CSS class */
  classList?: string | string[];
  /** 菜单项文案 */
  text: string;
  /** 可选快捷键 */
  shortcut?: Key;
  /** 用户打开菜单项时，用于决定显隐而触发的回调 */
  displayRule: ContextMenuDisplayRule;
  /** 点击触发的回调 */
  callback: ContextMenuCallback;
};
/** 全部已注册菜单项（`ContextMenu.items`） */
type ContextMenuItems = ContextMenuItem[];

/** 宿主传给 `ContextMenu.addItem` 的注册项（与 `ContextMenuItem` 形状一致，此处单列一份表示「注册」语义） */
type ContextMenuItemOption = {
  key: string;
  classList?: string | string[];
  text: string;
  shortcut?: Key;
  displayRule: ContextMenuDisplayRule;
  callback: ContextMenuCallback;
};

type ProgressBarDisplayRule = (val: number, min: number, max: number) => string;

type ItemCustomTypeList = ItemType[];

/** 数值输入的范围 `[min, max]`，两端可为 null 表示不设上限/下限（供 `NumberInput` 校验） */
type InputValueNumericRange = [number | null, number | null];
/** 数值输入的范围 `[min, max]`（两端必有值） */
type InputValueFiniteNumericRange = [number, number];
/** 枚举值集合：值 → 显示文案（用于下拉类输入） */
type InputValueSet = Record<number, string | { text: string; desc?: string }>;
/** 输入范围：数值区间或枚举值集合 */
type InputValueRange = InputValueNumericRange | InputValueSet;

/** 候选栏中的单条候选 */
interface InputSuggestion {
  /** 自定义展示文本 */
  text?: string;
  /** 自定义展示补充描述文本 */
  desc?: string;
  /** 原始数值 */
  value: string;
  /** 是否显示原始数值 */
  showValue?: boolean;
  /** 参与匹配的别名 */
  alias?: string[];
  /** 是否强制对 {@link text} 中出现的非法字符转义 */
  noEscape?: boolean;
}
/** 候选的简写形式：允许直接写字符串（等价于 `{ value }`），`onInitSuggestion` 返回时会统一规范化 */
type InputSimplifiedSuggestion = InputSuggestion | string;
/** 候选的匹配评分与命中范围：`ranges` 记录各字段被命中的 `[start, end)` 区间（下标以小写后的文本为准） */
interface InputSuggestionRate {
  score?: number;
  ranges?: {
    desc?: [number, number];
    value?: [number, number];
    alias: Record<number, [number, number]>;
  };
}
/** 参与展示的候选 = 原始候选 + 本次匹配算出的评分与命中范围（`suggestedList` 中的元素） */
interface InputRatedSuggestion extends InputSuggestion, InputSuggestionRate {}

/** 输入成功变更的回调：收到校验结果 `InputValidInfo<T>`（其中 `final` 是规范后的最终值） */
type InputSuccessfulChangeCallBack<T> = (info: InputValidInfo<T>) => void;

/** 所有 `input/*` 组件通过 `defineExpose` 暴露给宿主的统一操作面 */
interface InputControlRef<T> {
  getInstance(): HTMLElement;
  getValue(): T;
  setCurrentValue(newValue: T): void;
  setDisplayValue(newValue: T): void;
}

interface InputLimit {
  readonly type: import("../config/ConfigUtils").InputType;
  readonly range?: InputValueRange;
}

interface InputOption extends InputLimit {
  readonly value: unknown;
}

/** 表格字段的编辑选项：在 `InputOption` 之上增加自定义显示名、只读与可选标记 */
interface TableInputOption extends InputOption {
  readonly customName?: string;
  readonly readonly?: boolean;
  readonly optional?: boolean;
}

/** 输入校验结果：`isok` 是否通过；`final` 为通过后规范化的最终值，`msg` 为失败原因（如越界） */
interface InputValidInfo<T> {
  readonly msg?: string;
  readonly isok: boolean;
  readonly final?: T;
}

interface ConfigOption extends InputOption {
  readonly title: string;
  readonly description: string;
  readonly permission: import("../config/ConfigUtils").Permission;
  readonly suggestion?: InputSimplifiedSuggestion[];
}

interface GameVersion {
  date: Date;
  name: string;
  mcver: string[];
  logid: number;
  /** 时间栏是否为有效日期（「未知时间」为 false） */
  dateKnown?: boolean;
  /** 该条日志的编辑页地址（列表 DOM 的编辑按钮，如 /class/version/edit/753/） */
  editLink?: string;
}
interface CFGameVersion {
  id: number;
  releaseType: number;
  fileName: string;
  gameVersions: string[];
  dateCreated: number;
}
interface MRGameVersion {
  id: string | number;
  version_type: string;
  version_number: string;
  game_versions: string[];
  loaders?: string[];
  date_published: number;
}
interface GHRelease {
  id: number;
  tag_name: string;
  name?: string | null;
  html_url?: string;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  created_at: string;
  body?: string | null;
}
interface GameVersionCompareEntry {
  platform: 1 | 2 | 3;
  cfid?: string;
  mrid?: string;
  /** GitHub 仓库（owner/repo），platform 3 时随补全日志链接回传 */
  ghrepo?: string;
  fileID: number | string;
  /** 平台文件 / 版本详情页链接（供文件 ID 列点击直达） */
  fileUrl?: string;
  releaseType: string;
  displayName: string;
  gameVersions: string;
  /** 平台标注的加载器列表（多加载器项目下供文件名列附加轻量后缀） */
  loaders?: string[];
  /** 同 MC 版本存在多个加载器时为 true，控制文件名列是否附加加载器后缀 */
  showLoaderHint?: boolean;
  releaseTime: Date;
  /** 匹配到的百科日志 DOM 序号（对应 `#mcmodder-log-<logid>` 锚点） */
  logid?: number;
  mcmodVer?: string;
  mcmodMcver?: string;
  mcmodDate?: Date;
  /** 匹配到的百科日志编辑链接；操作列给出编辑入口（是否「已匹配」以 `mcmodVer` 为准） */
  editLink?: string;
  /** 平台发布日期与百科收录日期的差（天，绝对值；仅两侧日期都有效时计算） */
  dateDiffDays?: number;
  options: string;
}

interface RecentlyVisited {
  id: number;
  time: number;
}

/**
 * 动态纹理可以使纹理随着时间的变化而自动变化。在实际运行过程中，动态纹理的每帧都在重复上传到同一个纹理的位置，
 * 使得渲染时纹理产生变化。
 *
 * @see https://zh.minecraft.wiki/w/%E7%BA%B9%E7%90%86#%E5%8A%A8%E6%80%81%E7%BA%B9%E7%90%86
 */
interface AnimatedTexture {
  /**
   * （大于 0）帧纹理的高度，以像素为单位。如果指定高度的同时不指定宽度，则帧纹理的宽度为整个纹理的宽度。
   * 如果宽度和高度都不指定，则帧纹理的大小为正方形，边长为高度和宽度的较小值。
   * 如果指定的高度大于纹理的高度，则这个纹理会被作为静态纹理渲染。
   * 设置为 -1 则与不设置此值无差别。
   *
   * @warning 此值很少被设置和使用，脚本目前忽略该值，若使用时遇到非预期现象，请报告。
   */
  height?: number;

  /**
   * （大于 0）帧纹理的宽度，以像素为单位。如果指定宽度的同时不指定高度，则帧纹理的高度为整个纹理的高度。
   * 如果宽度和高度都不指定，则帧纹理的大小为正方形，边长为高度和宽度的较小值。
   * 如果指定的宽度大于纹理的宽度，则这个纹理会被作为静态纹理渲染。
   * 设置为 -1 则与不设置此值无差别。
   *
   * @warning 此值很少被设置和使用，脚本目前忽略该值，若使用时遇到非预期现象，请报告。
   */
  width?: number;

  /**
   * 一个帧列表，列表内的帧按照顺序依次播放，当播放到最后一帧完毕时从头开始继续播放。
   * 如果此列表不存在或为空，则按照帧纹理的顺序作为播放顺序。
   */
  frames?: (
    | {
        /**
         * （不小于 0）指定这一帧显示帧纹理的编号。如果帧纹理的编号小于0或大于帧纹理数量，则这一帧不会被播放。
         */
        index: number;

        /**
         * （大于 0）这一帧的持续时间，覆盖整型 {@link frametime} 的值。如果此值不大于 0，则这一帧不会被播放。
         */
        time?: number;
      }
    | number
  )[];

  /**
   * （大于 0）设置每一帧渲染持续多少游戏刻。
   * @default 1
   */
  frametime?: number;

  /**
   * 表示是否在帧之间进行插值渲染。如果为 true，游戏将根据当前渲染帧的时间混合前后两帧的纹理进行渲染。
   * @default false
   */
  interpolate?: boolean;
}

type EditorAlertHTMLModifier = (e: HTMLElement) => void;
type EditorAlertForm = () => JQuery;

interface ScheduleRequestTypes {
  autoCheckin: import("../schedulerequest/types/AutoCheckinScheduleRequest").AutoCheckinScheduleRequest;
}

interface ScheduleRequest {
  time: number;
  todo: keyof ScheduleRequestTypes;
  userID?: number;
  priority: number;
  id: string;
}

type ScheduleRequestOption = Partial<
  Record<
    keyof ScheduleRequestTypes,
    import("../schedulerequest/ScheduleRequestType").ScheduleRequestType
  >
>;
type ScheduleRequestList = ScheduleRequest[];

type TextCompareMode = "diffLines" | "diffWords" | "diffChars";

type JsDiffResult = {
  added: boolean;
  removed: boolean;
  value: string;
};

type JsDiffResultList = JsDiffResult[];

interface ClassRelation {
  id: number;
  children: number[];
}

interface FileDisplay {
  fileName: string;
  size: number;
}

type JsonFrameToolOnClickCallback = (ev: Event) => unknown;
type JsonFrameToolDisplayCondition = () => boolean;

interface JsonFrameTool {
  id: string;
  text: string;
  displayCondition: import("vue").ComputedRef<boolean>;
  onClick: JsonFrameToolOnClickCallback;
  dangerMode: boolean;
  labelAttr?: object;
}

interface ItemJsonFrameConfig {
  /** 要爬取的目标模组 ID */
  classID: number;
  /** 要爬取的资料类型 ID */
  typeID: number;
  /** 是否启用了「访问潜在资料」 */
  infer: boolean;
  /** 是否启用了「保存完整数据」 */
  getall: boolean;
  /** 是否启用了「保存物品图标」 */
  geticon: boolean;
}

interface ItemJsonFrameApplication {
  user: string;
  pid: number;
  name: string;
  size: string;
  info: string;
  op: string;
}

/** 合成表 GUI 绑定条目：游戏配方类型 ID ↔ 百科 GUI 资料的数字 ID */
interface RecipeJsonFrameGuiBound {
  guiID: string;
  mcmodID: number;
}

type JsonStorage<T extends TableAcceptable> = Record<string, T[]>;

interface AppRequest {
  config: import("$").GmXmlhttpRequestOption<"text", unknown>;
}
type RequestList = AppRequest[];

interface RequestResult {
  index?: number;
  success?: boolean;
  // 网络通信牛逼
  // eslint-disable-next-line
  value?: any;
}

/** RequestQueue 族的一次运行现场（上游 src/types 同款）：子类可经索引签名挂附加字段 */
interface RequestQueueExecution {
  // eslint-disable-next-line
  [key: string]: any;
  runningIndex: Set<number>;
  queue: RequestList;
  results: RequestResult[];
  progress: number;
}

type RequestQueuePreExecution = Partial<RequestQueueExecution>;

/** 备份形态 = 现场去掉内存态 `runningIndex`（Set 序列化为数组，恢复时还原） */
type RequestQueueBackup = Omit<RequestQueueExecution, "runningIndex"> & {
  runningIndex: number[];
};

type MapKeyHandler<V, K> = (data: V) => K | K[];
