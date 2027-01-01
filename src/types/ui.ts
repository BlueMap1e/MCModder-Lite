import type { InputType, Permission } from "./config";

export type TimerDataGetter = () => number;
export type TimerDataFormatter = (t: number) => string;

/**
 * 候选列表的「输入元素」：候选列表真正**读写文本**的那个 input / textarea。
 * 与「交互元素」区分开是为了复用——同一个按钮/容器可以只是被点击才弹出列表，
 * 而文本的读写、选区维护、补全替换都发生在另一个隐藏的 input 上
 * （典型用例见 `DropdownMenuInput.vue`：`ref="input"` 负责交互、`ref="valueInput"` 负责输入逻辑）。
 */
export type InputListBindElement = HTMLInputElement | HTMLTextAreaElement;
/** 初始化候选列表：在点击切换服务对象时调用，返回本次要使用的候选（可含简写形式） */
export type InputListOnInitSuggestion = () => InputSimplifiedSuggestion[];
/** 修改候选列表（新增/删除/改名后回调）：接收变更后的完整列表，返回是否保存成功（失败时列表会回滚提示） */
export type InputListOnModifySuggestion = (list: InputSuggestion[]) => boolean;

/** 候选数据提供方式之一：手动指定初始化与修改时的回调函数（只读场景不需 `onModifySuggestion`） */
export interface SuggestionCallbackManager {
  onInitSuggestion: InputListOnInitSuggestion;
  onModifySuggestion?: InputListOnModifySuggestion;
}

/** 候选数据提供方式之二：给出配置读写器与配置键名，候选列表自动从配置中加载与保存 */
export interface SuggestionConfigManager {
  configs: import("../config/ConfigRepository").ConfigRepository;
  configKey: string;
}

export type InputListOption = import("./props").InputListOption;

export type PopoverOption = InputListOption;

export interface Key {
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  keyCode?: number;
  key?: string;
}

/** 菜单项显示规则：接收右键事件，返回该项在本次右键下是否应显示 */
export type ContextMenuDisplayRule = (e: PointerEvent) => boolean;
/** 菜单项回调：接收**打开菜单的那次右键事件**（非点击菜单项的 click），供宿主定位被右键的对象 */
export type ContextMenuCallback = (e: PointerEvent) => void;

/** 右键菜单项 */
export type ContextMenuItem = {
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
export type ContextMenuItems = ContextMenuItem[];

/** 宿主传给 `ContextMenu.addItem` 的注册项（与 `ContextMenuItem` 形状一致，此处单列一份表示「注册」语义） */
export type ContextMenuItemOption = ContextMenuItem;

export type ProgressBarDisplayRule = (val: number, min: number, max: number) => string;

/** 数值输入的范围 `[min, max]`，两端可为 null 表示不设上限/下限（供 `NumberInput` 校验） */
export type InputValueNumericRange = [number | null, number | null];
/** 数值输入的范围 `[min, max]`（两端必有值） */
export type InputValueFiniteNumericRange = [number, number];
/** 枚举值集合：值 → 显示文案（用于下拉类输入） */
export type InputValueSet = Record<number, string | { text: string; desc?: string }>;
/** 输入范围：数值区间或枚举值集合 */
export type InputValueRange = InputValueNumericRange | InputValueSet;

/** 候选栏中的单条候选 */
export interface InputSuggestion {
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
export type InputSimplifiedSuggestion = InputSuggestion | string;

/** 候选的匹配评分与命中范围：`ranges` 记录各字段被命中的 `[start, end)` 区间（下标以小写后的文本为准） */
export interface InputSuggestionRate {
  score?: number;
  ranges?: {
    desc?: [number, number];
    value?: [number, number];
    alias: Record<number, [number, number]>;
  };
}
/** 参与展示的候选 = 原始候选 + 本次匹配算出的评分与命中范围（`suggestedList` 中的元素） */
export interface InputRatedSuggestion extends InputSuggestion, InputSuggestionRate {}

/** 输入成功变更的回调：收到校验结果 `InputValidInfo<T>`（其中 `final` 是规范后的最终值） */
export type InputSuccessfulChangeCallBack<T> = (info: InputValidInfo<T>) => void;

/** 所有 `input/*` 组件通过 `defineExpose` 暴露给宿主的统一操作面 */
export interface InputControlRef<T> {
  getInstance(): HTMLElement;
  getValue(): T;
  setCurrentValue(newValue: T): void;
  setDisplayValue(newValue: T): void;
}

export interface InputLimit {
  readonly type: InputType;
  readonly range?: InputValueRange;
}

export interface InputOption extends InputLimit {
  readonly value: unknown;
}

/** 表格字段的编辑选项：在 `InputOption` 之上增加自定义显示名、只读与可选标记 */
export interface TableInputOption extends InputOption {
  readonly customName?: string;
  readonly readonly?: boolean;
  readonly optional?: boolean;
}

/** 输入校验结果：`isok` 是否通过；`final` 为通过后规范化的最终值，`msg` 为失败原因（如越界） */
export interface InputValidInfo<T> {
  readonly msg?: string;
  readonly isok: boolean;
  readonly final?: T;
}

export interface ConfigOption extends InputOption {
  readonly title: string;
  readonly description: string;
  readonly permission: Permission;
  readonly suggestion?: InputSimplifiedSuggestion[];
}

export type TextCompareMode = "diffLines" | "diffWords" | "diffChars";

export type JsDiffResult = {
  added: boolean;
  removed: boolean;
  value: string;
};

export type JsDiffResultList = JsDiffResult[];
