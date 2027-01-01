import type { Mcmodder } from "../Mcmodder";
import { TemplateFrame } from "../TemplateFrame.ts";
import { Utils } from "../Utils";
import { Values } from "../Values";
import { UEditor as UEditor } from "./UEditor";
// npm 版 codemirror 主入口不含任何 mode，必须显式引入，否则 `mode: "markdown"` / `"xml"`
// 会回退到 null mode（编辑器里完全没有语法高亮）。
// core / mode / 基础样式表都随产物一起打包，dev 与 build 行为一致，
// 也不再依赖 CDN 全局（dev 下 CDN 脚本在 Tampermonkey 沙箱里，页面 realm 取不到）。
import "codemirror/mode/markdown/markdown.js";
import "codemirror/mode/xml/xml.js";
import "codemirror/lib/codemirror.css";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import cjkFriendly from "markdown-it-cjk-friendly";
// pangu 浏览器构建源码（内置裁定 2026-11-17，不再从 npmmirror 运行时加载）：
// spacingPage 的 XPath 绑定「求值域」的全局 document，而正文在 UEditor iframe 里，
// 必须把 pangu 注入 iframe 域执行才能作用到正文（旧运行时加载路径同样如此），
// 因此要的是源码文本而非模块本身，见 performSpacingPage。
import panguBrowserSource from "pangu/dist/browser/pangu.min.js?raw";
// 仅引入 js-beautify 的 HTML 美化核心子模块（js/src/html/index.js），避免把顶层入口连带的
// JS 美化器（91 KB）和 CSS 美化器（23 KB）一并打进产物；js/lib/beautify-html.js 末尾仍会
// require ./beautify 与 ./beautify-css，因此直接走不硬依赖两者的 src/html/index.js。
import htmlBeautify from "js-beautify/js/src/html/index.js";
import { createApp } from "vue";
import CheckboxInput from "../vue/components/input/CheckboxInput.vue";
import AutoLink from "../vue/components/AutoLink.vue";
import TextComparator from "../vue/components/TextComparator.vue";
import MainTextEditor from "../vue/components/MainTextEditor.vue";

/** 挂载在选项栏上的复选框：容器 `<span>` 与其 Vue 组件实例，便于直接改显隐或读值 */
type ContainerComponentPair = [HTMLSpanElement, InstanceType<typeof CheckboxInput>];

/**
 * UEditor 的增强版：在基类之上追加一批编辑体验向的特性 —— Markdown 源码双向编辑、工具栏加工具、
 * 编辑量统计、自动链接面板、纵向排列、格式化代码颜色等。
 *
 * # 为什么仍然不用 Vue 组件
 * 与基类同理：编辑器本体是百科的原生 iframe，其 UI 由百科创建、类名与全局对象高度耦合。
 * 只有「外挂面板」部分（自动链接、选项栏复选框、文本对比器）与 Markdown/HTML 编辑器才用 Vue 挂载，
 * 它们是独立挂载的节点，不接管编辑器本身。
 *
 * # 初始化时序（重要，改动前务必读）
 * 基类 {@link UEditor} 的 `init` 是**异步**的（`editor.ready` 回调 + `setTimeout(0)`），
 * 而本类有些字段（`toolBar`、`mdEditorOption` 等）必须在 `init` 之后才能赋值，
 * 但构造函数又必须同步跑完（父类构造函数会把 `init` 挂到回调上，无法 override）。
 *
 * 因此这里用 **`pending` + `isFrameReady` 两个标志位**做「双向握手」：
 * - 若基类 `init` 先跑完 → 在覆写的 {@link init} 里置 `isFrameReady = true` 并触发 `advinit()`；
 * - 若子类构造函数先跑完（`init` 尚未就绪）→ `pending` 保持 true，等基类 `init` 来触发。
 *
 * 两条路径最终都只保证 `advinit()` **被调用一次**。
 * 另有一层早退保护：`advinit` 开头会检查关键 DOM 引用是否齐全，防止在编辑器半初始化时炸掉。
 *
 * 之所以要在意，是因为本目录历史上出过多次「编辑器初始化失败」的 Bug，
 * 基本都源于某个字段在 `advinit` 执行时还没被赋值。
 */
export class AdvancedUEditor extends UEditor {
  /** 百科原生的工具条容器（`.edit-tools`），增强工具插在它旁边 */
  protected editToolsBar?: JQuery;
  /** 选项栏：装各种开关复选框 */
  protected optionBar?: JQuery;
  /** 增强工具栏：装 `addTool` 添加的按钮 */
  protected toolBar?: JQuery;
  /** Markdown 编辑器的组件实例 */
  protected mdEditorApp?: InstanceType<typeof MainTextEditor>;
  /** HTML 源代码编辑器的组件实例 */
  protected htmlEditorApp?: InstanceType<typeof MainTextEditor>;
  /** Markdown 编辑器的挂载容器 */
  protected mdEditorContainer?: JQuery;
  /** Markdown 编辑器实例 */
  get mdEditor() {
    return this.mdEditorApp?.editor();
  }
  /** HTML 源代码编辑器的挂载容器 */
  protected htmlEditorContainer?: JQuery;
  /** HTML 源代码编辑器实例 */
  get htmlEditor() {
    return this.htmlEditorApp?.editor();
  }
  /** HTML → Markdown 转换器（用于首次把已有正文灌进 md 编辑器） */
  protected turndownSurvice?: TurndownService;
  /** 「Markdown 编辑器」开关 */
  protected mdEditorOption?: ContainerComponentPair;
  /** 「源代码编辑器」开关 */
  protected htmlEditorOption?: ContainerComponentPair;
  /** 「纵向排列」开关 */
  protected verticalOption?: ContainerComponentPair;
  /** 「实用工具」开关 */
  protected toolkitOption?: ContainerComponentPair;
  /** 打开页面时正文的字节数（编辑量的基准） */
  protected originalTextLength: number;
  /** 当前正文的字节数 */
  protected currentTextLength: number;
  /** 编辑器被锁定时为 `current - original`，否则与 `original` 同步 */
  protected changedTextLength: number;
  /** 编辑量统计栏 */
  protected statsBar?: JQuery;
  /** 统计栏中显示当前字节数的节点 */
  protected currentTextNode?: JQuery;
  /** 统计栏中显示字节变化量的节点 */
  protected changedTextNode?: JQuery;
  /** 统计栏的「轻触刷新」按钮（正文过大时自动统计被关闭，靠它手动触发） */
  protected refreshTextNode?: JQuery;
  /** 是否为 Modrinth / GitHub 日志自动填充页（此类页面正文以 Markdown 存储，需强制开启 md 编辑器） */
  protected isModrinthVer: boolean;
  /** 超过该字节数就停止实时统计，改由用户手动刷新 */
  protected autoUpdateEditorStatsThreshold: number;
  /** 自动链接面板的挂载点 */
  protected autoLinkFrame?: JQuery;
  /** 自动链接组件实例 */
  protected autoLink?: InstanceType<typeof AutoLink>;
  /** 模板面板（惰性初始化，见 {@link templateObserver}） */
  protected template = new TemplateFrame(this);
  /**
   * 源码编辑器中是否有**尚未写回原生编辑器**的用户改动。
   *
   * 为真时禁止用原生正文覆盖源码编辑器（否则用户正在编辑的内容会被冲掉、光标被弹回开头）。
   */
  private htmlEditorDirty = false;
  /**
   * 最近一次已知的原生正文 HTML（`null` 表示尚未同步过），
   * 用于判断「原生正文是否真的发生了变化」——没变就绝不去动源码编辑器。
   */
  private lastNativeHtml: string | null = null;
  /** 源码编辑器中已经与原生编辑器同步过的内容，用于判断是否还需要再写回 */
  private syncedHtml = "";
  /** 原生正文有变化、但因源码编辑器正在被编辑而暂缓拉取 */
  private pullPending = false;
  /**
   * 写回原生编辑器：尾沿防抖。
   *
   * 必须用防抖而非节流：{@link Utils.throttle} 是「前缘触发 + 丢弃尾沿」，
   * 用户停止输入后的最后几次改动会被直接丢掉，导致原生编辑器里的正文停留在旧内容。
   */
  private readonly pushHtmlToNative = Utils.debounce(() => this.doPushHtmlToNative(), 300);
  /** 从原生编辑器拉取：尾沿防抖，避免连续 contentchange 时反复美化整篇正文 */
  private readonly pullHtmlFromNative = Utils.debounce(() => this.doPullHtmlFromNative(), 300);
  /**
   * 字节数统计：节流（最多每 300ms 一次），避免连续 contentchange 时反复遍历整篇正文。
   *
   * 注意节流器**必须复用同一个实例**：`Utils.throttle(fn, wait)` 返回的是带内部时间戳的闭包，
   * 每次调用都新建一个的话时间戳恒为 0，等于完全没有节流。
   */
  private readonly throttledCalculateBytes = Utils.throttle(() => this.calculateBytes(), 300);
  /** 构造期间为 true，表示「等待基类 init 来触发 advinit」 */
  private pending = true;
  /** 基类 init 完成后为 true */
  private isFrameReady = false;

  /**
   * 监听百科的 SweetAlert 弹窗：模板面板的 `swal` 弹窗由用户操作触发而非初始化时存在，
   * 因此只能在弹窗出现的瞬间才 {@link TemplateFrame.init} 模板数据，并在弹窗销毁时清理菜单实例。
   */
  private readonly templateObserver = new MutationObserver((mutationList) => {
    for (const mutation of mutationList) {
      if (mutation.type !== "childList") continue;
      for (const node of Array.from(mutation.addedNodes)) {
        const templateTitle =
          typeof PublicLangData !== "undefined" ? PublicLangData?.editor?.template?.title : null;
        if (
          node instanceof HTMLElement &&
          node.classList.contains("swal2-container") &&
          $(".common-template-frame .group ul").length > 0 &&
          templateTitle &&
          $("h2#swal2-title").text() === templateTitle
        ) {
          this.template.init();
        }
      }
      for (const node of Array.from(mutation.removedNodes)) {
        if (node instanceof HTMLElement && node.classList.contains("swal2-container")) {
          this.template.dispose();
        }
      }
    }
  });

  /**
   * 先交给基类完成 DOM 解包（必须如此，本类后续逻辑依赖 `$outerFrame` 等引用），
   * 再置位 `isFrameReady` 并补触发 `advinit`，详见类注释中的「双向握手」。
   *
   * @param editor 百科的原生编辑器实例。
   */
  constructor(editor: UEditor, parent: Mcmodder) {
    super(editor, parent);
    this.originalTextLength = this.currentTextLength = this.changedTextLength = 0;
    this.autoUpdateEditorStatsThreshold = this.configs.getSettings("editorStats") ?? 1e4;
    const searchParams = new URLSearchParams(window.location.search);
    this.isModrinthVer =
      Boolean(searchParams.get("mrid")) ||
      Boolean(searchParams.get("ghrepo") && searchParams.get("ghtag"));
    // 基类 init 已跑完（极少见，说明 iframe 早已就绪）时在此直接补一次 advinit
    if (this.isFrameReady) {
      this.pending = false;
      this.advinit();
    }
  }

  /**
   * 往增强工具栏里加一个按钮。按钮初始为隐藏，需由对应的选项开关（`readyToolkit` 等）控制显隐。
   *
   * @param id 按钮的 DOM id，供其他代码用 `#id` 直接操作。
   * @param text 按钮文案。
   * @param callback 点击回调。
   */
  private addTool(id: string, text: string, callback: () => unknown) {
    $('<button class="btn btn-sm">')
      .attr("id", id)
      .text(text)
      .hide()
      .appendTo(this.toolBar!)
      .click(callback);
  }

  protected override init(editor: any) {
    super.init(editor);
    this.isFrameReady = true;
    if (this.pending) {
      this.pending = false;
      this.advinit();
    }
  }

  /**
   * 增强特性的真正的初始化入口：铺设工具栏/选项栏/两个源码编辑器，挂载 Vue 面板，
   * 绑定各类事件，并按用户配置回填各开关的初始状态。
   *
   * # 顺序为什么重要
   * 本方法内部对顺序有硬性依赖，**调整前请先确认调用点**：
   * 1. 先建容器（`editToolsBar`/`optionBar`/`toolBar`/两个编辑器外壳），
   *    因为后面的 {@link addTool} 与 {@link addOption} 都要往 `toolBar`/`optionBar` 里挂载；
   * 2. 再建工具按钮与 `AutoLink` 组件 —— `AutoLink` 需要 `this` 作为 prop 传入，
   *    因此它必须等父类 `init` 完成（即 `this.$outerFrame` 等可用）后才能创建；
   * 3. 事件绑定放在容器就绪之后，避免委托到尚未插入 DOM 的节点上；
   * 4. **各 `addOption` 必须在对应容器创建之后**，且最后的「按配置回填开关」必须在其之后，
   *    否则 `option[1].setCurrentValue` 会因为组件还没挂载而失效；
   * 5. `setCurrentValue` 会反过来触发 `ready*` 系列，那些方法又会读 `mdEditorContainer` 等字段，
   *    所以字段赋值必须早于这一步 —— 这也是整个方法只在初始化末尾集中回填配置的原因。
   *
   * 若关键 DOM 引用缺失则直接返回，宁可什么都不做也不要让编辑器崩掉。
   */
  private advinit() {
    if (!this.$outerFrame || !this.$innerFrame || !this.document || !this.$document) return;

    this.templateObserver.observe(document.body, { childList: true });

    this.editToolsBar = this.$outerFrame.parent().find(".edit-tools");
    if (!this.editToolsBar.length) {
      this.editToolsBar = $(`<div class="edit-tools">`).insertBefore(this.$outerFrame);
    }
    this.optionBar = $(`<div class="mcmodder-option-bar"></div>`).insertAfter(this.editToolsBar);
    this.toolBar = $(`<div class="mcmodder-tool-bar"></div>`).insertAfter(this.optionBar);

    // Markdown 转 HTML
    this.mdEditorContainer = $("<div>").addClass("mcmodder-mdeditor-container");
    this.mdEditorContainer.hide().insertBefore(this.$innerFrame);

    // 源代码编辑器
    this.htmlEditorContainer = $("<div>").addClass("mcmodder-htmleditor-container");
    this.htmlEditorContainer.hide().insertBefore(this.$innerFrame);

    this.addTool("mcmodder-tool-md", "Markdown → HTML", () => this.performMarkdownIt());
    // 单向覆盖语义的被动说明：悬停可见，零打扰（配合首次点击的一次性弹窗）
    $("#mcmodder-tool-md").attr(
      "title",
      "把当前 Markdown 源单向写入正文；正文随后的修改不会回流 MD 源",
    );

    this.addTool("mcmodder-tool-brfix", "修复 br 换行", () => this.performBrFix());

    this.addTool("mcmodder-tool-linkfix", "移除无效链接", () => this.performLinkFix());

    this.addTool("mcmodder-tool-spacing", "中英间添加空格", () => this.performSpacingPage());

    this.autoLinkFrame = $('<div class="mcmodder-autolink-frame">');
    this.autoLink = createApp(AutoLink, {
      editor: this,
    }).mount(this.autoLinkFrame.get(0)) as InstanceType<typeof AutoLink>;

    // 快速提交
    this.$document.keydown((e) => this.fastSubmitOverride(e));

    // 接管站点原生的自动链接键（默认 Alt+X）：站点把 keydown 处理器挂在编辑器 body
    // 与父文档上（冒泡阶段），且只判 altKey && keyCode==88 而未排除 ctrl/shift/meta。
    // 这里在 iframe 文档与父文档的捕获阶段先行拦截：
    // - 命中本脚本键位时阻断站点监听并改开本面板；
    // - 未命中但带额外修饰键（如 Ctrl+Alt+X）时，标记同 tick 内屏蔽站点宽松触发的
    //   showAutoLinkList() 调用，避免未匹配键位仍被站点冒泡漏网拉起。
    let suppressSiteAutoLink = false;
    let suppressSiteAutoLinkTimer: ReturnType<typeof setTimeout> | undefined;
    const markSuppressIfSiteLooseAutolink = (e: KeyboardEvent) => {
      const isX = e.keyCode === 88 || e.which === 88;
      if (!isX) return;
      const triggersSiteLoose = (this.parent.isMac && e.ctrlKey) || e.altKey;
      const hasExtraModifier = this.parent.isMac
        ? (e.ctrlKey && e.altKey) || e.shiftKey || e.metaKey
        : e.ctrlKey || e.shiftKey || e.metaKey;
      if (triggersSiteLoose && hasExtraModifier) {
        suppressSiteAutoLink = true;
        if (suppressSiteAutoLinkTimer !== undefined) clearTimeout(suppressSiteAutoLinkTimer);
        suppressSiteAutoLinkTimer = setTimeout(() => {
          suppressSiteAutoLink = false;
          suppressSiteAutoLinkTimer = undefined;
        }, 0);
      }
    };
    const handleFastLinkCapture = (e: KeyboardEvent) => {
      if (this.parent.configRepository.isKeyMatchConfig("keybindFastLink", e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.showAutoLinkList();
      } else {
        markSuppressIfSiteLooseAutolink(e);
      }
    };

    this.document.addEventListener("keydown", handleFastLinkCapture, true);
    // 编辑页上站点还在父文档挂了一份同键位监听（焦点不在编辑器内时也会弹原生
    // 面板）：同样捕获接管，使快捷键在整页行为一致。仅在站点提供了原生入口时绑定。
    if (typeof showAutoLinkList === "function") {
      document.addEventListener("keydown", handleFastLinkCapture, true);
      // 全量接管（可关，见 takeoverNativeAutolink 设置）：showAutoLinkList 是站点
      // 自动链接的总入口（原生键位 Alt+X / Alt+A 与「相关链接搜索按钮」都路由到
      // 它）。原生面板与本面板同名同皮（本面板本就复刻自原生、连类名都复用），并存
      // 时用户无法分辨——统一改开本面板，行为收敛为一份。value 参数（搜索按钮的
      // 预填词）暂不透传：本面板没有外部预填接口，打开后自行搜索。关闭接管或本脚本
      // 未接管编辑器的页面（useAdvanced=false 等）不做替换，原生面板原样保留。
      if (this.parent.configRepository.getSettings("takeoverNativeAutolink") !== false) {
        showAutoLinkList = () => {
          if (suppressSiteAutoLink) {
            suppressSiteAutoLink = false;
            return;
          }
          this.showAutoLinkList();
        };
      }
    }

    const postRow = $(".post-row").first();
    const editTools = $(".edit-tools").first();

    // 按钮展示修改
    (
      (this.parent.isMobileClient
        ? [
            ["save", "快速存档", { ctrlKey: true, key: "S" }],
            ["new", "存档", { ctrlKey: true, shiftKey: true, key: "S" }],
            ["load", "读取", { ctrlKey: true, key: "O" }],
          ]
        : []) as [string, string, Key][]
    ).forEach((data) => {
      const editToolButton = editTools.find(`.${data[0]} a`);
      if (editToolButton.length) {
        // 按钮末子节点是标签文本（Text）；重复初始化时末尾已是我们追加的快捷键
        // 标记（非 Text），此时不能再改字，只跳过重命名
        const label = editToolButton.get(0).lastChild;
        if (label instanceof Text) label.data = data[1];
        editToolButton.append(` ${Utils.keyToHTML(data[2])}`);
      }
    });

    // 高度自适应 + 编辑量实时统计
    if (this.autoUpdateEditorStatsThreshold > 0) {
      if (!editTools.length && postRow.length) {
        this.statsBar = $(
          '<span style="font-size: 12px; margin-top: 10px; position: relative;">',
        ).appendTo(postRow);
      } else {
        this.statsBar = $("<span>").appendTo(editTools);
      }
      this.statsBar.attr("class", "mcmodder-editor-stats").html(`<i class="fa fa-edit"></i>
        <span class="current-text mcmodder-common-dark" style="margin-right: 0px">0</span>
        <span style="margin-right: 0px">字节</span>
        <i class="fa fa-line-chart" style="margin-left: .8em;"></i>
        <span class="changed-text mcmodder-common-light" style="margin-right: 0px">--</span>
        <span style="margin-right: 0px">字节</span>
        <span class="refresh-text badge-row" style="margin-left: .625em; margin-right: 0;">
          <span style="margin: 0;" class="text-danger">
            <i class="fa fa-rotate-left" style="margin: 0;"></i>
            轻触刷新
          </span>
        </span>`);

      // 正文编辑量统计
      this.originalTextLength = 0;
      this.currentTextLength = 0;
      this.changedTextLength = 0;

      this.currentTextNode = this.statsBar.find(".current-text");
      this.changedTextNode = this.statsBar.find(".changed-text");
      this.refreshTextNode = this.statsBar.find(".refresh-text");

      this.calculateBytes();
      void this.updateOriginalTextLength();
      this.refreshTextNode.hide().click(() => {
        this.manualTriggerStatsUpdate();
      });
    }

    // 格式化代码颜色
    this.$outerFrame.on("click", ".edui-for-forecolor .edui-arrow", () => {
      if ($("#mcmodder-format-column").length) return;

      this.colorpickerInit();
    });

    // 全屏背景不再透明
    this.$outerFrame
      .find(".edui-for-fullscreen")
      .children()
      .click(() => {
        if (this.isEditorFullScreen())
          Utils.addStyle(
            "#editor-ueeditor > .edui-editor {background-color: var(--mcmodder-color-background);}",
            "mcmodder-fullscreen-style",
          );
        else $("#mcmodder-fullscreen-style").remove();
      });

    if (!this.editToolsBar.length && $(".post-row").length) {
      $(".post-row")
        .get(0)
        .insertBefore(
          $(".post-row > .mcmodder-editor-stats").get(0),
          $(".post-row > #editor-ueeditor").get(0),
        );
    }

    this.mdEditorOption = this.addOption("Markdown 编辑器", "mcmodder-option-md", () =>
      this.readyMarkdownEditor(),
    );

    this.htmlEditorOption = this.addOption("源代码编辑器", "mcmodder-option-html", () =>
      this.readyHtmlEditor(),
    );

    this.verticalOption = this.addOption("纵向排列", "mcmodder-option-vertical", () =>
      this.readyVerticalEditor(),
    );

    this.toolkitOption = this.addOption("实用工具", "mcmodder-option-toolkit", () =>
      this.readyToolkit(),
    );

    if (this.configs.getSettings("markdownIt") || this.isModrinthVer) {
      this.mdEditorOption[1].setCurrentValue(true); // Modrinth / GitHub 日志以 Md 格式保存，自动添加日志时总是开启
    }

    if (this.configs.getSettings("htmlEditor")) {
      this.htmlEditorOption[1].setCurrentValue(true); // 恢复用户上次的 HTML 编辑器开关
    }

    let isVertical = this.configs.getSettings("editorVertical");
    if (isVertical === undefined) {
      isVertical = screen.width < 741;
      this.configs.setSettings("editorVertical", isVertical);
    }
    if (isVertical) {
      this.verticalOption[1].setCurrentValue(true);
    }

    if (this.configs.getSettings("editorToolkit")) {
      this.toolkitOption[1].setCurrentValue(true);
    }

    // 匿名吐槽
    if (this.configs.getSettings("anonymousUknowtoomuch")) this.anonymiseUknowtoomuch();
  }

  /**
   * 在选项栏加一个开关复选框。
   *
   * @param title 开关显示的标题。
   * @param id 复选框的 DOM id。
   * @param onSuccessfulChange 状态变化后的回调（各 `ready*` 方法都通过它接收新状态并持久化配置）。
   * @returns 容器节点与其组件实例，供外部直接改显隐（`option[0]`）或读值（`option[1]`）。
   */
  addOption(
    title: string,
    id: string,
    onSuccessfulChange: InputSuccessfulChangeCallBack<boolean>,
  ): ContainerComponentPair {
    const container = $("<span>").appendTo(this.optionBar!).get(0) as HTMLSpanElement;
    return [
      container,
      createApp(CheckboxInput, {
        title,
        value: false,
        onSuccessfulChange,
        id,
        withLabel: true,
      }).mount(container) as InstanceType<typeof CheckboxInput>,
    ];
  }

  /**
   * 宽度自适应：在基类撑满 `#edui1` 的基础上，让两个源码编辑器与外层编辑区等高同宽。
   * 容器高度固定为外层高度减 32px（标题栏高度）。
   */
  override widthAutoResize() {
    if (!this.$innerFrame) return;
    super.widthAutoResize();
    const outerHeight = parseInt(this.$innerFrame.css("height"));
    this.mdEditorContainer?.css("height", outerHeight + "px");
    this.htmlEditorContainer?.css("height", outerHeight + "px");
  }

  /**
   * 调整编辑器高度：基类调整外层后，再让两个源码编辑器跟随。
   * **纵向排列**模式下两个编辑器上下排列、由内容撑高，故清除固定高度；否则锁定为外层高度。
   */
  override resizeHeight(height: number) {
    if (!this.$innerFrame) return;
    super.resizeHeight(height);
    const finalHeight = this.$innerFrame?.css("height");
    const mdContainer = this.mdEditorContainer?.get(0) as HTMLElement;
    const htmlContainer = this.htmlEditorContainer?.get(0) as HTMLElement;
    const isVertical = this.verticalOption?.[1].getValue();
    if (isVertical) {
      mdContainer?.style?.removeProperty("height");
      htmlContainer?.style?.removeProperty("height");
    } else {
      mdContainer?.style?.setProperty("height", finalHeight, "important");
      htmlContainer?.style?.setProperty("height", finalHeight, "important");
    }
  }

  /**
   * 「Markdown 编辑器」开关：按需**惰性创建** CodeMirror 实例，并把当前正文反向转成 Markdown 灌入。
   * 关闭时只是隐藏编辑器（实例保留），因此再次开启无需重新转换。
   *
   * 惰性创建的原因是 CodeMirror 初始化开销不小，且并非所有用户需要。
   */
  private readyMarkdownEditor() {
    if (!this.$document || !this.head || !this.$outerFrame || !this.mdEditorOption) return;
    const c = this.mdEditorOption[1].getValue();
    if (c) {
      if (!this.mdEditorApp && this.mdEditorContainer) {
        this.mdEditorApp = createApp(MainTextEditor, {
          id: "mcmodder-mdeditor",
          icon: "fa-pencil",
          title: "Markdown",
          options: {
            mode: "markdown",
            theme: "mcmodder",
          },
          shouldWarn: () => this.currentTextLength >= this.autoUpdateEditorStatsThreshold,
          onDisable: () => this.mdEditorOption?.[1].setCurrentValue(false),
          onLoad: () => {
            this.turndownSurvice = new TurndownService().use(gfm);
            // span 加粗（百科历史正文最常见的加粗形态）turndown 默认不识别，会静默
            // 拍平：加一条规则转成 **，让降级至少在 MD 源里可见（颜色 MD 无对应
            // 概念，只能靠入口警告提示）。上游同病（ce61200 亦无此规则）。
            this.turndownSurvice.addRule("mcmodderSpanBold", {
              filter: (node) => {
                const el = node;
                return (
                  el.nodeName === "SPAN" &&
                  /font-weight\s*:\s*(bold|[6-9]\d\d)/i.test(el.getAttribute("style") ?? "")
                );
              },
              replacement: (content) => (content.trim() ? `**${content.trim()}**` : content),
            });
            // 审计 U6：站点原生的三类结构 turndown 默认不识别，首开转换会静默降级——
            // pre.brush:*（站点代码块形态）被拍平成普通文本、tbody 直排表格（站点
            // 表格形态）退化成整段转义源码、<del> 输出的 ~x~ markdown-it 缺省不渲染。
            // 三条补规则：围栏代码块（带语言词，与 performMarkdownIt 的 brush 映射对齐）、
            // 任意表格转管道表（首行成为表头）、删除线转 ~~（markdown-it 缺省只认 ~~）。
            this.turndownSurvice.addRule("mcmodderBrushPre", {
              filter: (node) =>
                node.nodeName === "PRE" && /(?:^|\s)brush:/i.test(node.getAttribute("class") ?? ""),
              replacement: (_content, node) => {
                const match = /(?:^|\s)brush:(\w+)/i.exec(node.getAttribute("class") ?? "");
                const code = (node.textContent ?? "").replace(/\n$/, "");
                const fence = /```/.test(code) ? "````" : "```";
                return `\n\n${fence}${match ? match[1].toLowerCase() : ""}\n${code}\n${fence}\n\n`;
              },
            });
            this.turndownSurvice.addRule("mcmodderStrikethrough", {
              // <strike> 是废弃标签，不在 HTMLElementTagNameMap 里，用函数式过滤；
              // 且 UEditor 输入过滤会把 del/s/strike 改写成 line-through 样式的 span
              //（2026-12-08 探针实证），span 分支才是站点正文的真实形态
              filter: (node) =>
                ["DEL", "S", "STRIKE"].includes(node.nodeName) ||
                (node.nodeName === "SPAN" &&
                  /text-decoration[^;]*line-through/i.test(node.getAttribute("style") ?? "")),
              replacement: (content) => (content.trim() ? `~~${content.trim()}~~` : content),
            });
            this.turndownSurvice.addRule("mcmodderAnyTable", {
              filter: (node) => node.nodeName === "TABLE",
              replacement: (_content, node) => {
                const rows = [...node.querySelectorAll("tr")];
                const cellsOf = (tr: Element) =>
                  [...tr.querySelectorAll("td, th")].map((cell) =>
                    (cell.textContent ?? "").trim().replace(/\|/g, "\\|").replace(/\r?\n/g, " "),
                  );
                const width = Math.max(...rows.map((r) => cellsOf(r).length), 1);
                const pad = (arr: string[]) => {
                  while (arr.length < width) arr.push("");
                  return arr;
                };
                const lines = [
                  `| ${pad(cellsOf(rows[0])).join(" | ")} |`,
                  `| ${Array(width).fill("---").join(" | ")} |`,
                  ...rows.slice(1).map((r) => `| ${pad(cellsOf(r)).join(" | ")} |`),
                ];
                return `\n\n${lines.join("\n")}\n\n`;
              },
            });
            if (this.$body) {
              const content = this.$body.clone();
              content
                .contents()
                .filter((_, e) => e.tagName === "P")
                .each((_, p) => {
                  $(p)
                    .contents()
                    .filter((_, e) => e.nodeType == Node.TEXT_NODE)
                    .each((_, e) => {
                      const textNode = e as Node as Text;
                      const text = textNode.data;
                      const matchResult = text.match(/\[h[1-6]=.*?\]/);
                      if (matchResult)
                        matchResult.forEach((result) => {
                          const index = text.indexOf(result);
                          const mid = textNode.splitText(index);
                          mid.splitText(result.length);
                          // 级别取自匹配串本身（审计 U2）：取整段文本的 charAt(2) 在标记
                          // 前有其他字符时会建出 <h介> 一类坏标签（标题静默拍平）甚至直接
                          // 抛 INVALID_CHARACTER_ERR，冲断 onLoad 使 MD 编辑器灌不进内容。
                          const title = document.createElement(`h${result.charAt(2)}`);
                          title.textContent = result.slice(4, -1);
                          mid.replaceWith(title);
                        });
                    });
                });
              const converted = this.turndownSurvice.turndown(content.html());
              this.mdEditor!.setValue(converted);
            }
            // Modrinth / GitHub 日志以 Markdown 存储：等正文灌进 MD 编辑器后再自动执行
            // 「Markdown → HTML」。不能放回 readyMarkdownEditor() 的同步段——
            // 那里早于本回调（onLoad 延后一拍），会拿空内容调用 performMarkdownIt
            // 覆盖原生正文。
            if (this.isModrinthVer) $("#mcmodder-tool-md").click();
          },
        }).mount(this.mdEditorContainer.get(0)) as InstanceType<typeof MainTextEditor>;
        this.mdEditor!.on(
          "change",
          Utils.throttle(() => {
            this.heightAutoResize();
          }, 300),
        );
      }

      // ?mrid 的自动转换在 onLoad 里执行（见上），此处只负责显示
      $("#mcmodder-tool-md").show();
      this.mdEditorContainer?.show();
      $(this.verticalOption![0]).show();
    } else {
      $("#mcmodder-tool-md").hide();
      this.mdEditorContainer?.hide();
      $(this.verticalOption![0]).hide();
    }
    this.configs.setSettings("markdownIt", c);
    this.onEditorStateChange();
  }

  /**
   * 「源代码编辑器」开关：惰性创建 XML 模式的 CodeMirror，并与原生编辑器**双向同步**：
   * 在源码编辑器里改动会写回 `editor.setContent`（{@link doPushHtmlToNative}），
   * 原生编辑器改动则由 {@link doPullHtmlFromNative} 拉回。
   *
   * 两个方向的同步靠「内容比对 + 归属标记」互相让位，而不是靠一把锁硬拦：
   * - 写回后立刻记下原生正文的**实际** HTML，使这次写回引发的回拉成为空操作；
   * - 源码编辑器里有未写回的改动时，原生正文的变化只会被暂缓，绝不覆盖用户正在编辑的内容。
   */
  private readyHtmlEditor() {
    if (!this.$body) return;
    const c = this.htmlEditorOption?.[1].getValue();
    if (c) {
      if (!this.htmlEditorApp && this.htmlEditorContainer) {
        this.htmlEditorApp = createApp(MainTextEditor, {
          id: "mcmodder-htmleditor",
          title: "HTML",
          icon: "fa-code",
          options: {
            mode: "xml",
            theme: "mcmodder",
          },
          onRefresh: () => this.manualTriggerHtmlUpdate(),
          shouldWarn: () => this.currentTextLength >= this.autoUpdateEditorStatsThreshold,
          onDisable: () => this.htmlEditorOption![1].setCurrentValue(false),
          onLoad: () => this.doPullHtmlFromNative(),
        }).mount(this.htmlEditorContainer.get(0)) as InstanceType<typeof MainTextEditor>;
        this.htmlEditor!.on(
          "change",
          Utils.throttle(() => {
            this.heightAutoResize();
          }, 300),
        );
        // 记录用户改动：脚本自己写入的内容（origin === "setValue"）不算用户改动。
        // 这个监听器**不能**节流，否则被丢弃的那次改动会让「有未写回改动」的标记丢失。
        this.htmlEditor!.on("change", (_instance, change) => {
          if (change?.origin !== "setValue") this.htmlEditorDirty = true;
        });
        // 写回原生编辑器：尾沿防抖，保证用户停止输入后最后一次改动一定被写回
        this.htmlEditor!.on("change", this.pushHtmlToNative);
      }
      this.htmlEditorContainer?.show();
    } else {
      this.htmlEditorContainer?.hide();
    }
    this.configs.setSettings("htmlEditor", c);
    this.onEditorStateChange();
  }

  /**
   * 任一源码编辑器开关变化后的收尾：决定「纵向排列」开关是否可用，并重算尺寸与统计。
   */
  private onEditorStateChange() {
    const md = this.mdEditorOption?.[1].getValue();
    const html = this.htmlEditorOption?.[1].getValue();
    if (md || html) {
      $(this.verticalOption![0]).show();
    } else {
      $(this.verticalOption![0]).hide();
    }
    window.dispatchEvent(new Event("resize"));
    this.updateEditorStats();
  }

  /**
   * 「纵向排列」开关：给外层加/去 `vertical` 类（样式表据此把编辑器与源码编辑器改为上下排布）
   */
  private readyVerticalEditor() {
    const c = this.verticalOption?.[1].getValue();
    if (c) {
      this.$outerFrame?.addClass("vertical");
    } else {
      this.$outerFrame?.removeClass("vertical");
    }
    this.configs.setSettings("editorVertical", c);
    this.heightAutoResize();
  }

  /**
   * 「实用工具」开关：控制三个正文加工工具按钮的显隐（工具始终已创建）
   */
  private readyToolkit() {
    const c = this.toolkitOption?.[1].getValue();
    if (c) {
      $("#mcmodder-tool-brfix, #mcmodder-tool-linkfix, #mcmodder-tool-spacing").show();
    } else {
      $("#mcmodder-tool-brfix, #mcmodder-tool-linkfix, #mcmodder-tool-spacing").hide();
    }
    this.configs.setSettings("editorToolkit", c);
  }

  /**
   * 「Markdown → HTML」：把 md 编辑器的内容渲染进正文。
   *
   * 渲染时通过**重写 markdown-it 的渲染规则**做针对百科编辑器的适配：
   * - 软换行不再输出 "\n"（markdown-it 没有对应选项，只能改渲染规则）；
   * - 行内代码 `<code>` 按配置渲染成纯文本或斜体文本 `<em>`；
   * - 引用块 `<blockquote>` 按配置渲染成纯文本或灰色斜体文本。
   *
   * 渲染后还要做若干**事后处理与体检**：
   * - 把渲染出的 `h1`~`h6` 反向转成 `[hN=标题]` 占位符（百科正文以这种标记表达标题）；
   * - `code`/`blockquote` 若选择「保留」，则给它们描红并提示用户手动调整；
   * - `pre` 剥掉标签只留文本，未指定语言的提醒补语言；
   * - 统一 `ul` 列表的缩进类，并把 `li` 里的裸文本包成 `<p>`（百科只接受 `li > p` 结构）。
   */
  async performMarkdownIt() {
    if (!this.mdEditorApp || !this.body || !this.$document) return;
    // 一次性说明（持久化，终身一次；Modrinth / GitHub 自动流豁免）：「Markdown → HTML」是
    // **单向覆盖**——正文随后的修改不会回流 MD 源，对包含表格 / 样式文字的已有
    // 正文转换有损。不做过期检测：html 比对无法归因修改来源，次次弹等于骚扰
    //（警告放按钮、一次性提示，不做入口拦截与逐次过期弹窗）。
    if (!this.isModrinthVer && !this.configs.getSettings("mdOverwriteHintShown")) {
      this.configs.setSettings("mdOverwriteHintShown", true);
      const ok = await swal
        .fire({
          type: "info",
          title: "Markdown → HTML",
          html: "此操作会把当前 Markdown 源<strong>单向覆盖</strong>写入正文：正文随后的修改<strong>不会回流</strong> MD 源。代码块、表格、删除线可正常转换（表格首行会成为表头）；颜色等纯样式文字与个别特殊结构会丢失。纯文本与外部 Markdown（Modrinth / CurseForge / GitHub 日志）不受影响。",
          showCancelButton: true,
          confirmButtonText: "转换",
          cancelButtonText: "取消",
        })
        .then((result) => result.value === true);
      if (!ok) return;
    }
    const inlineCodeConverter = this.configs.getSettings("mdEditorInlineCodeConverter") ?? 0;
    const blockquoteConverter = this.configs.getSettings("mdEditorBlockquoteConverter") ?? 0;

    // markdown-it 内置（2026-11-17 裁定，不再从 npmmirror 运行时加载）：动态 import
    // 保留「用到才求值」语义；渲染纯字符串进出，与正文 iframe 的 realm 无关。
    const markdownit = (await import("markdown-it")).default;
    const md = new markdownit();
    // CommonMark 的 emphasi 格阑规则在「标点 + CJK」边界失效：`）**汉字` 的闭合 ** 无法
    // 闭合（前面是标点 2a 失败、后面是非标点 2b 失败），输出字面 `**`——标题以全角括号
    // 收尾再接正文即命中（2026-11-12 真机实测）。markdown-it 11 不含该修复，
    // markdown-it-cjk-friendly 按 W3C CJK 强调要求补齐（Node 实测 16 组用例全过）。
    // 插件与实例同在构建产物内。
    md.use(cjkFriendly);
    // markdown-it 没有「软换行不输出字符」的选项（`breaks` 只决定软换行是否转成 <br>），
    // 默认情况下段落内的换行会被渲染成一个 "\n"。
    // 这里直接重写渲染规则，让软换行输出单个空格以实现「词间分隔」的作用。
    md.renderer.rules.softbreak = () => " ";

    // 行内代码：markdown-it 默认渲染成 <code>…</code>，而百科不支持该标签。
    // 这里在渲染阶段就改写成纯文本（1）或斜体文本（2），
    // 比事后遍历 DOM 再替换标签干净得多（也不用操心相邻文本节点的合并）。
    if (inlineCodeConverter === 1) {
      md.renderer.rules.code_inline = (tokens: any[], idx: number) =>
        md.utils.escapeHtml(tokens[idx].content);
    } else if (inlineCodeConverter === 2) {
      md.renderer.rules.code_inline = (tokens: any[], idx: number) =>
        `<em>${md.utils.escapeHtml(tokens[idx].content)}</em>`;
    }

    // 引用块：markdown-it 用 blockquote_open / blockquote_close 两个 token 渲染引用块，
    // 这里替换成纯文本（1）或灰色斜体文本（2）。
    // 嵌套引用（>>、>>> …）一律拍平：引用块本身不再输出任何标签，
    // 只由其中的**每个段落**各自成块（<p><span …><em>…</em></span></p>），
    // 这样既不会嵌套出一堆重复的 <span> / <em>，
    // 又能让不同层级的引用（语义上本就是不同的块）落在不同的段落里。
    if (blockquoteConverter === 1 || blockquoteConverter === 2) {
      let depth = 0;
      md.renderer.rules.blockquote_open = () => {
        depth++;
        return "";
      };
      md.renderer.rules.blockquote_close = () => {
        depth--;
        return "";
      };
      // 引用块内部是块级内容（段落 <p>），而 <em> 是行内容器：
      // 浏览器解析时会把 <p> 从 <em> 里甩出去，故这里让每个段落自成一块
      md.renderer.rules.paragraph_open = (
        tokens: any[],
        idx: number,
        options: any,
        _env: any,
        slf: any,
      ) => {
        if (depth === 0) return slf.renderToken(tokens, idx, options);
        if (tokens[idx].hidden) return ""; // 紧凑列表里的段落本就不渲染
        return blockquoteConverter === 2 ? `<p><span style="color: rgb(127, 127, 127);"><em>` : "";
      };
      md.renderer.rules.paragraph_close = (
        tokens: any[],
        idx: number,
        options: any,
        _env: any,
        slf: any,
      ) => {
        if (depth === 0) return slf.renderToken(tokens, idx, options);
        if (tokens[idx].hidden) return "";
        return blockquoteConverter === 2 ? `</em></span></p>` : "\n";
      };
    }

    const htmlOutput = md.render(this.mdEditor!.getValue());
    const content = this.$body?.html(htmlOutput);
    for (let i = 1; i <= 6; i++) {
      content?.find(`h${i}`).each((_, e) => {
        const node = document.createElement("p");
        node.textContent = `[h${i}=${e.textContent}]`;
        e.replaceWith(node);
      });
    }

    // 代码围栏映射（codeBrushLanguages，默认开）：markdown-it 把 ```yaml 等围栏
    // 输出为 <pre><code class="language-xxx">，而百科阅读页靠 <pre class="brush:xxx">
    // 消费。白名单精确匹配（yaml / yml / toml / ts / typescript），class 恒为
    // 常量字符串；内容经 textContent 平移（文本节点，不经 HTML 解析）。
    if (this.configs.getSettings("codeBrushLanguages") !== false) {
      content?.find("pre > code[class*='language-']").each((_, e) => {
        const codeEl = e as HTMLElement;
        const match = /(?:^|\s)language-(yaml|yml|toml|ts|typescript)(?:\s|$)/i.exec(
          codeEl.className,
        );
        if (!match) return;
        const lang = match[1].toLowerCase();
        const brush = lang === "typescript" ? "ts" : lang;
        const pre = codeEl.parentElement;
        if (!pre || pre.tagName !== "PRE") return;
        pre.className = "brush:" + brush;
        pre.textContent = codeEl.textContent ?? "";
      });
    }

    // 后期检测：代码与引用块已在渲染阶段按配置转换，
    // 这里只处理「保留并警告」的情况
    if (inlineCodeConverter === 0) {
      this.$document
        .find("code")
        .css("border", "3px solid red")
        .each(() => {
          Utils.commonMsg("转换结果中出现不受支持的行间代码块 (code)，请适当调整~");
        });
    }

    this.$document.find("pre").each((_, c) => {
      // 「剥掉标签只留文本」：解码后的文本经 textContent 写回（文本节点，不经 HTML
      // 解析）。历史上用 .html() 重解析，会把代码里的 <tag> 序列变成真实元素——
      // 既是显示损坏，也是远程日志（Modrinth/GitHub changelog 作者可控内容）的注入面。
      c.textContent = $(c).text();
      if (!c.classList.length) Utils.commonMsg("转换结果中出现代码块 (pre)，记得设置相应语言~");
    });

    if (blockquoteConverter === 0) {
      this.$document
        .find("blockquote")
        .css("border", "3px solid red")
        .each(() =>
          Utils.commonMsg("转换结果中出现不受支持的引用块 (blockquote)，请适当调整~", false),
        );
    }

    // 列表统一标准
    // 站点正文语境下的块级元素（审计 U7 的内外联分界）；其余元素与文本节点按内联处理
    const blockLevelTags = new Set([
      "P",
      "UL",
      "OL",
      "PRE",
      "TABLE",
      "BLOCKQUOTE",
      "DIV",
      "HR",
      "H1",
      "H2",
      "H3",
      "H4",
      "H5",
      "H6",
    ]);
    // 摘除元素的纯空白直接子文本节点（列表标准化用，见下方说明）
    const purgeBlankTextChildren = (el: Element) => {
      Array.from(el.childNodes).forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE && !(node.textContent ?? "").trim()) node.remove();
      });
    };
    this.$document
      .find("ul, ol")
      .addClass("list-paddingleft-2")
      .each((_, ul) => {
        ul.childNodes.forEach((li) => {
          if (li.nodeType === Node.ELEMENT_NODE && (li as HTMLElement).tagName === "LI") {
            const childNodes = Array.from(li.childNodes);
            if (childNodes.some((child) => Utils.isHTMLElement(child) && child.tagName === "P")) {
              return; // 松散列表（项内已有 p）保持原语义不动
            }
            // 审计 U7：只把「连续内联子节点」包进 <p>，块级子节点（嵌套 ul/ol、pre、
            // table 等）留作 li 的直接子元素——旧实现全量包进会产生 <p><ul>…</ul></p>
            // 非法嵌套，序列化再解析后每个带子列表的条目旁多出一个空段落。产出形如
            // <li><p>文字</p><ul>…</ul></li>，仍满足百科「li > p」约束。
            const liDocument = li.ownerDocument ?? document;
            let inlineRun: Node[] = [];
            const flushInlineRun = () => {
              if (!inlineRun.length) return;
              const hasContent = inlineRun.some(
                (node) => node.nodeType === Node.ELEMENT_NODE || (node.textContent ?? "").trim(),
              );
              if (hasContent) {
                const p = liDocument.createElement("p");
                // 参照节点搬家前先插 p：insertBefore 的参照必须还是 li 的直接子节点
                li.insertBefore(p, inlineRun[0]);
                p.append(...inlineRun);
              }
              inlineRun = [];
            };
            for (const child of childNodes) {
              if (Utils.isHTMLElement(child) && blockLevelTags.has(child.tagName)) {
                flushInlineRun();
              } else {
                inlineRun.push(child);
              }
            }
            flushInlineRun();
          }
        });
        // 结构性空白文本节点整树摘除（2026-12-08 真机反馈）：markdown-it 的缩进换行
        // 会在 ul/ol/li 的直接子级留下纯空白文本节点，UEditor 原生列表从不包含它们，
        // 回车/退格的条目合并逻辑会因这些异质节点产出幽灵列表项（空条目 + 无法选中）。
        // 只摘 ul/ol/li 的直接子级空白；段落内部词间空格不在处理范围内，不受影响。
        purgeBlankTextChildren(ul);
        ul.querySelectorAll("ul, ol, li").forEach(purgeBlankTextChildren);
      });

    this.saveScene();
  }

  /**
   * 「修复 br 换行」：在非正常编辑（如粘贴正文）时，正文内会出现使用 `<br>` 标签换行的情况。
   * 此处把含 `<br>` 的段落按 `<br>` 切成多个段落。
   * ```html
   * <!-- 切分前 -->
   * <p>
   *   第一行
   *   <br>
   *   第二行
   * </p>
   * <!-- 切分后 -->
   * <p>第一行</p>
   * <p>第二行</p>
   * ```
   */
  performBrFix() {
    if (!this.$body) return;
    let count = 0;
    this.$body.find("p").each((_, _p) => {
      const p = $(_p);
      // 按直接子级 <br> 切段（Array.from 取快照，搬家时不会漏项）
      const segments: Node[][] = [];
      let segment: Node[] = [];
      segments.push(segment);
      Array.from(_p.childNodes).forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName === "BR") {
          segment = [];
          segments.push(segment);
        } else {
          segment.push(node);
        }
      });
      if (segments.length < 2) {
        // 段落内没有 <br>
        return;
      }

      const hasContent = (nodes: Node[]) =>
        nodes.some(
          (node) => node.nodeType === Node.ELEMENT_NODE || (node.textContent ?? "").trim(),
        );
      // 行首/行尾的 <br> 不产生新行，去掉对应空段，避免切出空段落
      while (segments.length > 1 && !hasContent(segments[0])) {
        segments.shift();
      }
      while (segments.length > 1 && !hasContent(segments[segments.length - 1])) {
        segments.pop();
      }
      if (!segments.some(hasContent)) {
        return; // 整段只有 <br>（通常就是空白行的写法），保持原样
      }
      if (segments.length === 1) {
        p.children("br").remove(); // 只剩一段有内容：摘掉换行符即可，无需切段
        count++;
        return;
      }

      let anchor = p;
      segments.forEach((nodes) => {
        const np = p.clone().html("").insertAfter(anchor);
        nodes.forEach((node) => np.append(node as unknown as Element)); // 逐项 append 以保持原有顺序
        anchor = np;
      });
      p.remove();
      count++; // 连续 <br> 产生的中间空段保留为空段落，留住原本的空行
    });
    if (!count) {
      Utils.commonMsg(`未发现 br 换行问题~`);
      return;
    }
    Utils.commonMsg(`${count} 处 br 换行问题已被修复~`);
    this.saveScene();
  }

  /**
   * 「移除无效链接」：把没有 `href` 的 `<a>`（粘贴残留的空链接）还原成纯文本。
   */
  performLinkFix() {
    if (!this.$body) return;
    let count = 0;
    this.$body.find("a").each((_, _e) => {
      const href = $(_e).attr("href");
      if (!href) {
        // 审计 U1：jQuery 的 replaceWith(string) 会把含 < 的串按 HTML 重新解析，
        // 正文里已转义显示的文本会在此复活成活元素（T0-1 同族）——改做原位解包：
        // 子节点原样搬出、摘掉链接壳，全程节点搬运不经任何解析。纯文本 <a> 的
        // 效果与旧实现一致；包着 <img> 等元素的 <a> 不再被空文本串整删。
        const parent = _e.parentNode;
        if (!parent) return;
        while (_e.firstChild) parent.insertBefore(_e.firstChild, _e);
        _e.remove();
        parent.normalize();
        count++;
      }
    });
    if (!count) {
      Utils.commonMsg("未发现异常链接~");
    } else {
      Utils.commonMsg(`${count} 处异常链接已被修复~`);
      this.saveScene();
    }
  }

  /**
   * 「中英间添加空格」：用 pangu 批量处理正文。
   *
   * pangu 会把 `[icon:名=数量,文本]` 这类**自定义标记**也当作普通文本切开、破坏其语义，
   * 因此处理前先把每个标记替换成临时的 `<a class="mcmodder-tempnode">`（属性里存好各字段，
   * 并记录标记原本的前后是否已有空格），pangu 处理完再把临时节点换回原文。
   *
   * 期间会临时把 `<body>` 设为不可编辑，因为 pangu 会跳过可编辑容器的子元素。
   */
  performSpacingPage() {
    if (!this.window || !this.head || !this.body || !this.$body) return;
    const isEditable = this.body.contentEditable;
    this.body.contentEditable = "false";

    this.$body
      .find("*")
      .contents()
      .filter((_, e) => e.nodeType === Node.TEXT_NODE)
      .each((_, _text) => {
        let first = _text as unknown as Text;
        const matchList = first.data.match(/\[(h[1-6]=|ban:|mark:|icon:).*?\]/g);
        matchList?.forEach((substr) => {
          const mid = first.splitText(first.data.indexOf(substr));
          const last = mid.splitText(substr.length);
          const temp = this.document!.createElement("a");
          temp.classList.add("mcmodder-tempnode");
          temp.title = substr;

          if (substr.startsWith("[icon:")) {
            const colon = substr.indexOf(":");
            const equal = substr.indexOf("=");
            const comma = substr.indexOf(",");
            if (colon > 0 && equal > 0 && comma > 0) {
              const name = substr.slice(colon + 1, equal);
              const number = substr.slice(equal + 1, comma);
              const text = substr.slice(comma + 1, -1);
              temp.setAttribute("data-name", name);
              temp.setAttribute("data-number", number);
              temp.setAttribute("data-text", text);
              if (first && /\s/.test(first.data.slice(-1)))
                temp.setAttribute("data-space-prev", "1");
              if (last && /\s/.test(last?.data.slice(0))) temp.setAttribute("data-space-next", "1");
              temp.text = number + text;
            }
          }

          mid.replaceWith(temp);
          first = last;
        });
      });

    // 注入 pangu 到正文 iframe 域（幂等：以 global 是否存在去重，与旧 loadScript 的
    // id 去重等价）。spacingPage 由此天然作用于 iframe 文档，跨文本节点的 <pangu>
    // 空格分隔、可编辑区跳过等原语义一并保留——这些靠宿主域逐节点 spacing() 复刻
    // 不出来（probe-spacing 的 B 组标记两侧空格用例即依赖它）。
    if (!(this.window as any).pangu) Utils.addScript(this.head, panguBrowserSource);
    (this.window as any).pangu.spacingPage();
    // 还原无条件执行（审计 U3）：临时标记的替换不分场景，还原也必须不分场景——
    // 旧实现把还原与编辑态复位一起锁在 isEditable === "true" 里，点击瞬间正文若
    // 不处于可编辑态（站点只读/锁定形态），mcmodder-tempnode 就永留正文、保存即
    // 污染。pangu 4.0.7 的 spacingPage 是同步方法（内部为同步 XPath 遍历），注入
    // 的内联脚本在 appendChild 时同步求值——无需延迟，就地还原并复位编辑态。
    this.restoreSpacingTempNodes();
    this.body.contentEditable = isEditable;
    this.saveScene();
  }

  /** 把 pangu 处理期间插下的 mcmodder-tempnode 临时节点还原回站点标记原文 */
  private restoreSpacingTempNodes() {
    this.$body?.find(".mcmodder-tempnode").each((_, e) => {
      const temp = e as HTMLAnchorElement;
      const parent = temp.parentNode;
      if (parent && temp.hasAttribute("data-name")) {
        const name = temp.getAttribute("data-name")!;
        const number = temp.getAttribute("data-number")!;
        const text = temp.getAttribute("data-text")!;
        let prependSpace = false;
        let appendSpace = false;
        let insertSpace = false;
        const children = parent.childNodes;
        const length = children.length;
        for (let i = 0; i < length; i++) {
          const node = children[i];
          if (node === temp) {
            const prev = children.item(i - 1) as Text;
            const next = children.item(i + 1) as Text;
            if (
              prev &&
              prev.nodeType === Node.TEXT_NODE &&
              !temp.hasAttribute("data-space-prev") &&
              /\s/.test(prev.data.slice(-1)) &&
              !/\s/.test(temp.text.slice(0))
            ) {
              prependSpace = true;
            }
            if (
              next &&
              next.nodeType === Node.TEXT_NODE &&
              !temp.hasAttribute("data-space-next") &&
              /\s/.test(next.data.slice(0)) &&
              !/\s/.test(temp.text.slice(-1))
            ) {
              appendSpace = true;
            }
            if (`${number} ${text}` === temp.text) {
              insertSpace = true;
            }
            const result = `${prependSpace ? " " : ""}[icon:${name}=${number},${insertSpace ? " " : ""}${text}]${
              appendSpace ? " " : ""
            }`;
            temp.replaceWith(result);
            break;
          }
        }
      }
      temp.replaceWith(temp.title);
      parent?.normalize();
    });
  }

  /** 编辑器是否处于锁定（他人正在编辑）状态 */
  isEditorLocked() {
    return $(".edit-user-alert.locked").length ? true : false;
  }

  /**
   * 往百科的文字颜色选择器底部插入一批「格式化代码颜色」色块。
   * 借助 UEditor 既有的色块样式，插入的就是普通 `<a data-color>`，无需改动百科自身逻辑。
   */
  colorpickerInit() {
    const colorpicker = $(".edui-colorpicker tbody");

    // 格式化代码颜色
    const l = Values.formatColors.length;
    let s = `<tr style="border-bottom: 1px solid #ddd;font-size: 13px;line-height: 25px;color:#39C;" class="edui-default">
      <td colspan="10" class="edui-default" id="mcmodder-format-column">
        <a target="_blank" href="https://zh.minecraft.wiki/w/%E6%A0%BC%E5%BC%8F%E5%8C%96%E4%BB%A3%E7%A0%81#%E9%A2%9C%E8%89%B2%E4%BB%A3%E7%A0%81">格式化代码颜色</a>
      </td>
    </tr>`;
    for (let i = 0; i < l; i += 10) {
      s += '<tr class="edui-default">';
      for (let j = i; j < Math.min(i + 10, l); j++)
        s += `<td style="padding: ${j < 10 ? "6px 2px 0 2px" : "0 2px"};" class="edui-default"><a hidefocus="" title="§${j.toString(16)} - ${Values.formatColors[j]}" onclick="return false;" href="javascript:" unselectable="on" class="edui-box edui-colorpicker-colorcell edui-default" data-color="#${Values.formatColors[j]}" style="background-color:#${Values.formatColors[j]};border:solid #ccc;border-width:1px;"></a></td>`;
      s += "</tr>";
    }
    $(s).appendTo(colorpicker);
  }

  /**
   * 刷新统计栏：显示当前字节数，以及相对打开页面时的字节变化量（增删量，正数为加、负数为删，
   * 删多了染成警示色）。`t` 取统计栏里的特定几个节点，仅在确有变化时显示。
   */
  updateTextLengthDisplay() {
    if (
      !this.currentTextNode ||
      !this.changedTextNode ||
      this.currentTextLength === undefined ||
      this.changedTextLength === undefined ||
      !this.statsBar
    )
      return;
    const changedTextLength = this.currentTextLength - this.originalTextLength;
    this.currentTextNode.html(this.currentTextLength.toLocaleString());
    this.changedTextNode
      .attr("class", changedTextLength < 0 ? "mcmodder-common-danger" : "mcmodder-common-light")
      .html((changedTextLength > 0 ? "+" : "") + changedTextLength.toLocaleString());
    const t = this.statsBar.contents().filter((i) => i > 4 && i < 12);
    if (changedTextLength) t.show();
    else t.hide();
  }

  /** 记录当前字节数并刷新统计栏 */
  updateCurrentTextLength(length: number) {
    this.currentTextLength = length;
    this.updateTextLengthDisplay();
  }

  /**
   * 求出「打开页面时」的字节数，作为编辑量基准。
   *
   * 编辑器未被锁定时无从比较，直接把当前值当作基准（相当于变化量为 0）。
   * 被锁定（他人正在编辑）时，正文里已含对方的改动，无法从当前内容反推原文，
   * 于是**另外请求一次历史版本页面**，取其正文来计算基准，同时挂一个文本对比器让用户看清差异。
   */
  async updateOriginalTextLength() {
    if (!this.changedTextNode || !this.$body) return;
    if (!this.isEditorLocked()) {
      this.originalTextLength = this.currentTextLength;
      this.updateTextLengthDisplay();
      return;
    }

    // 根据先前的正文数据计算字节变化量。锁定态的三条失败路径（请求 reject / 响应体
    // 为空 / 导航结构变了猜不到历史链接）都会让统计栏永远转圈（审计 U4），统一收口：
    // 失败就地恢复占位符 + 一句提示，不再留未处理拒绝。
    this.changedTextNode.html(`<img src="${Values.assets.mcmod.loading}"></img>`);
    try {
      const commonNav = $(".common-nav > ul");
      const url = commonNav
        .children()
        .eq(commonNav.children().length - 3)
        .children()
        .first()
        .attr("href");
      if (!url) throw new Error("未定位到历史版本链接");
      const resp = await this.parent.web.createRequest(
        {
          url: url,
          method: "GET",
          headers: { "Content-Type": "text/html; charset=UTF-8" },
          anonymous: true,
        },
        "获取资料原始正文",
      );
      if (!resp.responseText) throw new Error("历史版本响应为空");
      // GM 对 text/html 的 responseXML 填充行为不定（同族先例 = 审计 B17 的
      // ClassAddInit），统一改用 responseText + DOMParser——惰性文档不执行任何
      // 脚本，远端页面只被当作数据源读取文本。
      const parsedDoc = new DOMParser().parseFromString(resp.responseText, "text/html");
      const textArea =
        parsedDoc.querySelector(".text-area.common-text") ??
        parsedDoc.querySelector(".item-content.common-text");
      if (!textArea) throw new Error("历史版本页面无正文结构");
      textArea.querySelectorAll(".figure").forEach((figure) => figure.remove());
      const t1 = Array.from(textArea.children).filter((c) =>
        this.isNodeCountableForBytes(c as HTMLElement),
      );
      const t2 = this.$body.children();
      let ta = "",
        tb = "";
      this.originalTextLength = 0;
      t1.forEach((e) => {
        ta += e.textContent + "\n";
        this.originalTextLength += Utils.getContextLength(e.textContent);
      });
      t2.each((_, e) => {
        const t = Utils.clearContextFormatter(e.textContent);
        if (t) tb += t + "\n";
      });
      this.updateTextLengthDisplay();
      const comparatorFrame = $("<div>").insertBefore($(".tab-content").first());
      createApp(TextComparator, { parent: this.parent, textA: ta, textB: tb }).mount(
        comparatorFrame.get(0),
      );
    } catch {
      this.changedTextNode.html("--");
      Utils.commonMsg("获取原始正文失败，编辑量暂不可用~");
    }
  }

  /**
   * 判断某个节点是否计入字节统计：排除空节点、编辑菜单、锚点链接、`<script>`，
   * 以及那行固定样式的居中说明文字（这些都是编辑器的界面元素而非用户正文）。
   */
  isNodeCountableForBytes(node: HTMLElement) {
    if (!node.textContent) return false;
    if (node.className === "common-text-menu") return false;
    if (node.id.slice(0, 5) === "link_") return false;
    if (node.tagName === "SCRIPT") return false;
    if (
      $(node).attr("style") === "text-align:center;color:#888;width:100%;float:left;font-size:14px;"
    )
      return false;
    return true;
  }

  /**
   * 快照，供撤销，并更新统计数据。
   */
  private saveScene() {
    this.editor.fireEvent("saveScene");
    this.updateEditorStats();
  }

  /**
   * 内容变化后的统一处理：重算高度（仅非全屏时，全屏下改高度会抖），
   * 并在正文未超过阈值时**节流**地重算字节数、**防抖**地同步 HTML 源码。
   *
   * 超过 {@link autoUpdateEditorStatsThreshold} 时停止自动统计（逐字重算 + 美化 HTML 开销太大），
   * 改为显示「轻触刷新」按钮交由用户手动触发。
   *
   * @warning 这里**不能**写成 `Utils.throttle(fn, 300)()` —— 那样每次调用都会新建一个节流器，
   * 其内部的时间戳恒为 0，等于完全没有节流，整篇正文会被反复美化。
   */
  override updateEditorStats() {
    if (!this.isEditorFullScreen()) this.heightAutoResize();
    if (this.currentTextLength <= this.autoUpdateEditorStatsThreshold) {
      this.throttledCalculateBytes();
      // 源码同步走防抖：整篇正文的美化开销大，且必须保证「最后一次」一定被同步
      this.pullHtmlFromNative();
    } else {
      this.refreshTextNode?.show();
      // 没开 HTML 编辑器时没有可刷新的对象；此时统计栏仍显示「轻触刷新」，
      // 用户手动触发会走 manualTriggerStatsUpdate() 重新统计
      this.htmlEditorApp?.requestRefresh();
    }
  }

  /** 统计栏「轻触刷新」：正文过大时由用户手动重算字节数 */
  private manualTriggerStatsUpdate() {
    if (this.currentTextLength > this.autoUpdateEditorStatsThreshold) {
      this.calculateBytes();
      this.refreshTextNode?.hide();
    }
  }

  /** HTML 编辑器「轻触刷新」：正文过大时由用户手动重新拉取源码 */
  private manualTriggerHtmlUpdate() {
    if (this.currentTextLength > this.autoUpdateEditorStatsThreshold) {
      this.doPullHtmlFromNative();
    }
    this.manualTriggerStatsUpdate();
  }

  /** 统计当前正文的字节数（`<pre>` 代码块内的内容不计入） */
  private calculateBytes() {
    let contextLength = 0;
    if (this.body)
      $(this.body)
        .contents()
        .filter((_i, c) => c.tagName != "PRE")
        .each((_i, c) => {
          contextLength += Utils.getContextLength(c.textContent);
        });
    this.updateCurrentTextLength(contextLength);
  }

  /**
   * 把源码编辑器的内容写回原生编辑器（防抖后的实际执行体）。
   *
   * - 内容与原生编辑器里已有的内容一致时直接跳过，避免无谓地重置原生编辑器的选区；
   * - 写回后立刻记下原生正文的**实际** HTML：UEditor 的 `setContent` 会过滤并规范化 HTML
   *   （`filterInputRule` + 给裸文本套 `<p>`），所以原生正文并不等于我们写进去的文本。
   *   记下它，随后来自这次写回的 `contentchange`（同步或异步）所触发的拉取，
   *   都会因为「原生正文没变」而成为空操作——这才是真正切断「推 → 拉 → 再推」乒乓的地方。
   */
  private doPushHtmlToNative() {
    if (!this.htmlEditor || !this.editor || !this.htmlEditorApp?.available()) return;
    const value = this.htmlEditor.getValue();
    if (value !== this.syncedHtml) {
      // 冲突可见化（审计 U5）：置脏期间原生的外部改动（上传回填、远端日志回填等）
      // 会被本次 setContent 整篇覆盖。不能依赖防抖拉取先觉察（写回与拉取是两个
      // 300ms 防抖，写回可能先开火，拉取侧 pullPending 尚未置位）——就地比对当前
      // 正文与上次同步点。窗口窄、外部改动源低频，不做自动合并也不设恢复入口，
      // 只告知（刻意不设开关的修复）。
      const currentNative = this.$body?.html() ?? "";
      if (this.htmlEditorDirty && currentNative !== this.lastNativeHtml) {
        Utils.commonMsg("源码编辑期间正文有外部改动，已被源码内容覆盖~");
      }
      this.editor.setContent(value);
      // 写回成功后才更新状态：万一 setContent 抛错，下次仍会重试
      this.syncedHtml = value;
      // 原生正文的实际结果（已被 UEditor 规范化），供后续拉取比对。
      // 此处同步记录一份，保证紧接着的暂缓拉取处理是空操作；再在宏任务里补记一份
      //（审计 U5 尾段时序）：setContent 触发的基类微任务会在其后补尾随段落，
      // 直接读 body 会早于它——源码以表格结尾时补出的尾随 <p> 会引发一次全篇
      // 重拉、光标弹回开头。宏任务落点时微任务链（尾段修补 + 观察者调度）已结算。
      this.lastNativeHtml = this.$body?.html() ?? "";
      setTimeout(() => {
        this.lastNativeHtml = this.$body?.html() ?? "";
      }, 0);
    }
    // 本地改动已写回（或本来就与原生编辑器一致）
    this.htmlEditorDirty = false;
    if (this.pullPending) {
      // 之前有一次拉取被暂缓（用户在源码编辑器里改过），现在本地改动已写回，重新同步一次
      this.pullPending = false;
      this.pullHtmlFromNative();
    }
  }

  /**
   * 从原生编辑器拉取正文到源码编辑器（防抖后的实际执行体）。
   *
   * 三重保护，缺一不可：
   * 1. 原生正文没变 → 直接返回，**不碰**源码编辑器
   *    （`setValue` 会把光标弹回文档开头、滚动位置归零，这正是「内容跳动」的元凶）；
   * 2. 源码编辑器里有尚未写回的用户改动 → 暂缓拉取（记在 {@link pullPending}），
   *    绝不覆盖用户正在编辑的内容，等本地改动写回后再同步；
   * 3. 美化后的结果与源码编辑器现有内容相同 → 不调用 `setValue`（同上，光标会丢）。
   */
  private doPullHtmlFromNative() {
    if (!this.htmlEditor || !this.htmlEditorApp?.available()) return;
    const text = this.$body?.html() ?? "";
    if (text === this.lastNativeHtml) return; // 原生正文没变，别去动源码编辑器
    if (this.htmlEditorDirty) {
      // 用户正在源码编辑器里编辑：不能覆盖，等本地改动写回后再同步（写回侧
      // 就地比对冲突，见 doPushHtmlToNative）
      this.pullPending = true;
      return;
    }
    this.lastNativeHtml = text;
    const indentStyle = this.configs.getSettings("htmlEditorIndentSize") ?? 2;
    const formatted =
      indentStyle === 0
        ? text
        : htmlBeautify(text, {
            indent_size: indentStyle,
            indent_char: indentStyle === 1 ? "\t" : " ",
          });
    if (formatted === this.htmlEditor.getValue()) {
      // 内容一致，视为已同步（否则会被原样写回原生编辑器，白白重置一次原生编辑器的选区）
      this.syncedHtml = formatted;
      return;
    }
    this.htmlEditor.setValue(formatted);
    this.syncedHtml = formatted;
  }

  /**
   * 「匿名吐槽」：覆写百科的 `uknowtoomuch` 命令，把选中文本包进
   * `<span class="uknowtoomuch">` 存进正文，但不记录吐槽创建者的昵称和 UID。
   */
  anonymiseUknowtoomuch() {
    baidu.editor.commands.uknowtoomuch.execCommand = function () {
      editor.selection.getRange().select();
      const b = editor.selection.getText();
      return b
        ? (editor.execCommand(
            "insertHtml",
            // 选区文本按纯文本包进 span：不转义会让粘贴内容里的标签序列被解析成真实元素
            `<span class="uknowtoomuch">${Utils.escapeHTML(b)}</span>`,
            true,
          ),
          void 0)
        : (Utils.commonMsg(PublicLangData["warning"]["inform"][164], false), void 0);
    };
  }

  /** 在 swal 弹窗里挂载并初始化自动链接面板（已有弹窗打开时早退防叠开） */
  showAutoLinkList() {
    if (document.querySelector(".swal2-container")) return;
    Utils.createModal(
      {
        title: PublicLangData.editor.autolink.title,
        html: `<div class="mcmodder-autolink-outerframe" />`,
        customClass: "mcmodder-autolink-modal",
        showConfirmButton: false,
        showCancelButton: true,
        cancelButtonText: PublicLangData.close,
        preConfirm: () => {},
      },
      this.autoLink!.interceptEvents,
    );
    this.autoLinkFrame?.appendTo(".swal2-content .mcmodder-autolink-outerframe");
    this.autoLink?.init();
  }

  /**
   * 编辑器 iframe 内的快捷键总入口。
   *
   * 先转交百科侧的快速提交处理（`bindFastSubmit` 由 {@link GeneralEditInit} 按配置装填），
   * 再叠加本脚本的按键：快速链接面板；PgUp/PgDn 临时折叠展开左侧菜单（下一轮事件循环立即恢复）。
   */
  fastSubmitOverride(e: JQueryKeyEventObject) {
    bindFastSubmit(e);
    if (this.parent.configRepository.isKeyMatchConfig("keybindFastLink", e)) {
      e.preventDefault();
      this.showAutoLinkList();
    }
    if (
      $(".common-menu-area").length > 0 &&
      (Utils.isKeyMatch({ keyCode: 33 }, e) || Utils.isKeyMatch({ keyCode: 34 }, e))
    ) {
      $(".common-menu-area").hide();
      setTimeout(() => {
        $(".common-menu-area").show();
      }, 0);
    }
  }
}
