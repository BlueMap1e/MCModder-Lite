export interface AutoLinkOptionProps<T extends AutoLinkBaseEntry> {
  parent: import("../Mcmodder").Mcmodder;
  entry: T;
  index: number;
}

/**
 * 通用可编辑表格组件（`GenericTable`）的 props。
 *
 * @param attr 透传到根 DOM 节点的附加属性（如 class/style）。
 * @param columnOptions 列初始化表：键 = 展示列名，值为表头文案或 `[表头文案, 展示规则]`。
 * @param editConfigs 编辑初始化表：声明每个展示列是否可编辑及编辑控件形态；缺省时整表只读。
 */
export interface TableProps<T extends TableAcceptable> {
  parent: import("../Mcmodder").Mcmodder;
  attr?: object;
  columnOptions: ColumnOptionsInitializer<T>;
  editConfigs?: EditOptionsInitializer<T>;
  /**
   * 关闭虚拟滚动、全量渲染所有行（缺省保持虚拟滚动）。
   *
   * 虚拟层假设所有行等高（用单行实测高度估算占位边距，渲染后再量测修正），行高不一致
   * 或宿主为页面级滚动时，占位边距与实测高度互相反馈会产生滚动抖动 / 尾部空白。
   * 行数在几百量级的轻量表格可开启本项直接全量渲染，规避整类问题。
   */
  disableVirtual?: boolean;
  /**
   * 可选的纵向滚动容器（缺省 = 整页滚动）。传入后 `scrollTo` 在该容器内把目标行居中，
   * 不再滚动 `html`——2026-12-02 JSON 管理表格改为固定高度滚动框（工作区范式）时引入，
   * 其它表格不传即保持原行为。
   */
  scrollContainer?: HTMLElement | null;
  /**
   * 可选的行级附加类名钩子（传入行内容 `T`，返回附加 class 串或 undefined）。
   * 缺省时对既有表格零影响。
   */
  rowClass?: (row: T) => string | undefined;
}

export interface ConfigResourceFileListInteractorProps<K extends keyof AppStorage> {
  parent: import("../Mcmodder").Mcmodder;
  id: K;
  name: string;
}

export interface ConfigResourceInteractorProps<
  K extends keyof AppStorage,
  TConfig extends object = Extract<AppStorage[K], object>,
  TData extends TableAcceptable = Extract<TConfig, TableAcceptable>,
> extends ConfigResourceFileListInteractorProps<K> {
  columnOptions: ColumnOptionsInitializer<TData>;
  configParser?: ConfigParser<TConfig>;
  dataParser?: DataParser<TData>;
}

export interface InputProps<T> {
  title: string;
  /**
   * **初始值**，不是受控值：`useInputBase` 只在挂载时把它写进组件内部状态，之后不再跟随。
   *
   * 父组件**程序化**改值时，只改绑定的父状态是无效的：要么让值继续受 `watch(props.value)`
   * 驱动（Lite 现行做法，`DropdownMenuInput` 即此），要么调组件实例暴露的 `setCurrentValue`
   * 推送。2026-11-29 真机案：`JsonHelper` 删档后 `activeFileIndex` 仍停在已删下标，
   * 候选范围缩小时按该下标取文案会直接抛 `TypeError`（下拉容器消失、动线死、刷新才活）。
   * 上游 2026-12-01 `29a6e4e` 用「删除点显式 setCurrentValue + content 越界兜底」修同一症状，
   * Lite 侧已是 watch + 兜底双保险，本注释记录契约本身。
   */
  value: T;
  onSuccessfulChange?: InputSuccessfulChangeCallBack<T>;
}

export interface PopoverBaseOption {
  /** 列表定位的锚点（以此元素的矩形计算位置与宽度）；缺省时用 `inputListBindElement` */
  anchorElement?: HTMLElement;
  /** 若在弹出框已打开时再次触发，则关闭弹出框 */
  closeWhenClickAgain?: boolean;
  /** 弹出框开合回调：展开 true / 收起 false。收起涵盖全部路径（外部点击、再次点击、
   *  控制器切换服务目标），供宿主同步「展开态」外观（如下拉按钮的箭头方向） */
  onOpenChange?: (open: boolean) => void;
  /**
   * 决定弹出框样式中的 z-index 值，在诸如需要区分是否会被 swal 弹出框（z-index=1000）
   * 覆盖的场景下很有用 @default 500
   */
  zIndex?: number;
}

// types.d.ts 迁移
/**
 * 候选列表（`InputList`）的绑定选项。传给 `InputListPopoverController.add` 的**第一个参数**是
 * 「交互元素」（被注册、被监听 focus/keydown 的那个真实 DOM 节点），本接口描述它的行为。
 *
 * # 交互元素 ≠ 输入元素
 * 多数场景下两者是同一个元素（`InputListPopoverController` 省略 `inputListBindElement` 即按 `add`
 * 的第一个参数处理）；但也允许**分开指定**——此时交互元素只负责「什么时候弹列表」，
 * 文本的读写、选区维护、补全替换全部发生在 `inputListBindElement` 上。
 * `DropdownMenuInput.vue` 就靠这种方式把「显示成按钮的下拉菜单」复用了普通候选列表的逻辑。
 */
export interface InputListOption extends PopoverBaseOption {
  type: "inputList";
  /** 真正承载输入的元素；缺省时复用 `add` 的第一个参数（交互元素） */
  inputListBindElement?: InputListBindElement;
  /** 忽略输入内容，直接展示全部候选（不做匹配过滤，`DropdownMenuInput` 用此模式） */
  alwaysShowAllSuggestions?: boolean;
  /** 当 {@link alwaysShowAllSuggestions} 启用时，提供默认候选序号的回调 */
  defaultSelectionProvider?: () => number;
  /** 多段输入的分隔符（如审核理由用的「；」）：补全只替换光标所在的那一段，其余段落保持不变 */
  delimiter?: string;
  /** 输入为空时不弹出列表 */
  hideBeforeInput?: boolean;
  /** 候选数据的来源与持久化方式（手动回调 / 从配置读写） */
  suggestionManager: SuggestionCallbackManager | SuggestionConfigManager;
}

/**
 * `setOption` 的入参：在 {@link InputListOption} 之外必须显式给出**当前绑定的是哪个输入元素**。
 * */
export interface InputListProps extends InputListOption {
  inputNode: HTMLInputElement | HTMLTextAreaElement;
}

export interface PopoverExpose<
  TOption extends PopoverOption,
  TInputEvents extends Record<string, (e: Event) => void>,
> {
  /** 切换当前服务的输入元素与选项（由 `InputListPopoverController` 在聚焦时调用） */
  setOption: (option: TOption) => void;
  /** 转发给输入框的事件表（控制器据此在 `window` 上挂监听，也可被宿主直接调用） */
  inputEvents: TInputEvents;
  /** 转发给弹出框的坐标更新触发器 */
  updatePos: () => void | undefined;
  /** 关闭弹出框 */
  close: () => void;
  /** 弹出框的根节点（尚未挂载时为 `undefined`），用于区分「本组件的」与「其它组件的」弹出框 */
  getPopoverElement: () => HTMLElement | undefined;
}

/** 配置项的检索命中区间（设置中心搜索用），区间均相对于对应字段的纯文本 */
export interface ConfigMatchRanges {
  /** 标题的命中区间 */
  title?: [number, number][];
  /** 介绍的命中区间（介绍中的排版标签不占位，故偏移以剔除标签后的纯文本为准） */
  description?: [number, number][];
}
