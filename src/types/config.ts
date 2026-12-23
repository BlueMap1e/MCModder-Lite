import type { ItemList, ItemType, RecentlyVisited, RecipeList } from "./models";
import type { JsonFrameTool, RecipeJsonFrameGuiBound } from "./jsonframe";
import type { RequestQueueBackup } from "./request";
import type { ScheduleRequestList } from "./schedule";
import type {
  InputSimplifiedSuggestion,
  InputValueFiniteNumericRange,
  InputValueNumericRange,
  InputValueSet,
  Key,
} from "./ui";
import type { ElementOf, KeysOfType, WithDefaultKey } from "./utility";

export type Template = {
  id: string;
  title: string;
  description: string;
  content: string;
};

export interface AppStorage {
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

export interface Settings {
  themeColor1: string;
  themeColor2: string;
  moveAds: boolean;
  blockAds: boolean;
  inputSuggestions: boolean;
  mcmodderUISkin: boolean;
  /** 个人中心活跃度热力图夜间重绘为 GitHub 风格（默认关） */
  centerGithubChart: boolean;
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
  copyStripThemeColor: boolean;
  disableAutoStyleFix: boolean;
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
  itemIdFlip: boolean;
  verifyMetaLine: boolean;
  advancedRanklist: boolean;
  advancedOredictPage: boolean;
  rememberVisitedMods: boolean;
  pinnedMods: boolean;
  commentAutoFold: boolean;
  hideFooter: boolean;
  uploadFileButton: boolean;
  splitScreenOnVerify: boolean;
  itemListStylePreview: boolean;
  itemListStyleFix: boolean;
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

export interface SettingsSection {
  id: string;
  label: string;
  settings: ConfigParams[];
}

export interface SettingsCategory {
  id: string;
  label: string;
  sections: SettingsSection[];
}

export type InputType =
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

export type Permission = "banned" | "none" | "editor" | "developer" | "manager" | "admin";

export type ConfigurableSettings = ElementOf<
  ElementOf<ElementOf<typeof import("../loader/ConfigLoader").settings>["sections"]>["settings"]
>;

export type ConfigurableSettingsOption<V extends ConfigurableSettings["id"]> = WithDefaultKey<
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

export type ConfigurableSettingsOptions = {
  [V in ConfigurableSettings["id"]]: ConfigurableSettingsOption<V>;
};

/**
 * 配置项注册参数的公共部分，`id`/`value` 的取值类型由各输入类型的参数接口指定。
 *
 * @template T 配置项字段名，须与输入类型匹配（如复选框类只能是布尔值字段）。
 * @template V 配置项默认值的类型。
 * @template R 输入范围的类型，取 `never` 表示该输入类型不接受范围。
 */
export interface ConfigParamsBase<T, V, R> {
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
export interface CheckboxConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, boolean>,
  boolean,
  never
> {
  type: "checkbox";
}

/** 文本类配置项 */
export interface TextConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, string>,
  string,
  never
> {
  type: "text";
}

/** 取色器类配置项 */
export interface ColorpickerConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, string>,
  string,
  never
> {
  type: "colorpicker";
}

/** 数字类配置项 */
export interface NumberConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, number>,
  number,
  InputValueNumericRange
> {
  type: "number";
}

/** 滑块类配置项 */
export interface SliderConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, number>,
  number,
  InputValueFiniteNumericRange
> {
  type: "slider";
}

/** 快捷键类配置项 */
export interface KeybindConfigParams extends ConfigParamsBase<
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
export interface BackgroundPoolConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, number>,
  number,
  never
> {
  type: "backgroundPool";
}

/** 置顶模组列表编辑器类配置项（ID 逗号串存储，编辑器组件解析为行） */
export interface PinnedModsEditorConfigParams extends ConfigParamsBase<
  "pinnedModsList",
  string,
  never
> {
  type: "pinnedModsEditor";
}

/** 单选按钮组式的枚举值选择器（选项少、需平铺可见时用；无使用方，保留理由见 InputType 内注释） */
export interface RadioGroupConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, number>,
  number,
  InputValueSet
> {
  type: "radioGroup";
}

/** 下拉菜单类配置项 */
export interface DropdownConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, number>,
  number,
  InputValueSet
> {
  type: "dropdownMenu";
}

/** 下拉文本类配置项 */
export interface DropdownTextConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, string>,
  string,
  never
> {
  type: "dropdownTextMenu";
  /** 输入框的候选列表 */
  suggestion?: InputSimplifiedSuggestion[];
}

/** 主题样式包类配置项（一套 = 主配色 + 副配色，写入两个 themeColor 键） */
export interface ThemePackConfigParams extends ConfigParamsBase<
  KeysOfType<Required<Settings>, string>,
  string,
  never
> {
  type: "themepack";
}

/** `ConfigUtils.add` 接受的注册参数：以 `type` 区分的各种输入类型 */
export type ConfigParams =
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
export interface ConfigVisibilityContext {
  /** 所有配置项 */
  configs: import("../config/ConfigRepository.ts").ConfigRepository;
  /** 当前是否为移动端环境 _（不具有响应性）_ */
  mobile: boolean;
  /** 当前用户组 _（不具有响应性）_ */
  permission: Permission;
}

export type { JsonFrameTool };
