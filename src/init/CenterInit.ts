import { BackgroundPool } from "../background/BackgroundPool";
import { Values } from "../Values";
import { Utils } from "../Utils";
import { type ChartInstance, chartAccent, chartCssVar, chartNight } from "../chart/night";
import { CenterCardInit } from "./center/CenterCardInit";
import { CenterSettingInit } from "./center/CenterSettingInit";
import { Init } from "./Init";

/** SPA 子页的挂载配置 */
interface CenterPage {
  /** 子页容器选择器，不在 DOM 中时直接跳过 */
  selector: string;
  /** 就绪后执行的初始化 */
  init: () => void;
  /** 当前 DOM 是否已就绪；不传则视为「已就绪」（回调自身幂等时可只依赖变化通知） */
  isReady?: () => boolean;
  /** 是否为一次性初始化，默认为 true；为 false 时持续监听后续重渲染 */
  once?: boolean;
  subtree?: boolean;
}

export class CenterInit extends Init {
  protected pageUID = -1;

  canRun() {
    return this.parent.href.includes("center.mcmod.cn");
  }

  isMyPage() {
    return this.pageUID === this.parent.currentUID;
  }

  getPageUID() {
    return this.pageUID;
  }

  /**
   * 夜间模式下的活跃度热力图（个人中心首页 `#center-editchart-obj`，ECharts 日历图）
   * 重主题化：站点建图代码把空白格子的 `itemStyle.color` 硬编码为 "#fff"、日/月标签
   * 为 "#000"，tooltip 也是白底（canvas 绘制，CSS 无法覆盖），夜间模式下是一块白格子
   * 拼图。站点自己的日间 `setOption` 晚于我们异步到达会把夜主题覆盖回白底——由
   * src/chart/night.ts 的有界补打队列应对（本页曾是 4 路嵌套 setTimeout 指数发散的
   * F-09 事故现场，队列形态即从这里的修复提纯而来）；日间按首次捕获的原始 option
   * 片段原样还原，尚无内容时什么都不做（站点随后到达的 setOption 本身就是日间样式）。
   */
  private setupNightChartFix() {
    const useGithubSkin = Boolean(this.configs.getSettings("centerGithubChart"));
    const applyGithubTheme = (chart: ChartInstance, mode: "day" | "night") => {
      const isNight = mode === "night";
      const cardBg = chartCssVar("--mcmodder-quiet-surface", isNight ? "#212121" : "#ffffff");
      const emptyColor = isNight ? "#2c2c2c" : "#ebedf0";
      const pieces = isNight
        ? [
            { max: 0, color: emptyColor },
            { min: 1, max: 4, color: "#164328" },
            { min: 5, max: 12, color: "#1f6f3b" },
            { min: 13, max: 24, color: "#2ea043" },
            { min: 25, color: "#56d364" },
          ]
        : [
            { max: 0, color: emptyColor },
            { min: 1, max: 4, color: "#9be9a8" },
            { min: 5, max: 12, color: "#40c463" },
            { min: 13, max: 24, color: "#30a14e" },
            { min: 25, color: "#216e39" },
          ];
      chart.setOption({
        tooltip: isNight
          ? { backgroundColor: "#222", textStyle: { color: "#aaa" } }
          : { backgroundColor: "rgba(255,255,255,0.95)", textStyle: { color: "#24292f" } },
        visualMap: {
          type: "piecewise",
          show: false,
          pieces,
        },
        calendar: {
          cellSize: ["auto", 16],
          splitLine: { show: false },
          itemStyle: { color: emptyColor, borderColor: cardBg, borderWidth: 3, borderRadius: 3 },
          dayLabel: { color: isNight ? "#8b949e" : "#57606a" },
          monthLabel: { color: isNight ? "#8b949e" : "#57606a" },
          yearLabel: {
            color: isNight
              ? chartAccent()
              : chartCssVar("--mcmodder-color-primary-dark2", "#0969da"),
          },
        },
        series: [
          {
            itemStyle: { borderColor: cardBg, borderWidth: 3, borderRadius: 3 },
          },
        ],
      });
    };
    chartNight().register({
      containerId: "center-editchart-obj",
      adapter: {
        isNightStyled: (chart) => {
          const cal = chart.getOption()?.calendar?.[0];
          const emptyColor = useGithubSkin ? "#2c2c2c" : "#3330";
          return (
            cal?.itemStyle?.color === emptyColor && (!useGithubSkin || cal?.cellSize?.[1] === 16)
          );
        },
        applyNight: (chart) => {
          if (!useGithubSkin) {
            chart.setOption({
              tooltip: { backgroundColor: "#222", textStyle: { color: "#aaa" } },
              calendar: {
                itemStyle: { color: "#3330", borderColor: "#444" },
                dayLabel: { color: "#fff" },
                monthLabel: { color: "#fff" },
                yearLabel: { color: chartAccent() },
              },
            });
            return;
          }
          applyGithubTheme(chart, "night");
        },
        ...(useGithubSkin
          ? {
              isDayStyled: (chart) => {
                const cal = chart.getOption()?.calendar?.[0];
                return cal?.itemStyle?.color === "#ebedf0" && cal?.cellSize?.[1] === 16;
              },
              applyDay: (chart) => applyGithubTheme(chart, "day"),
            }
          : {}),
        captureDay: (chart) => {
          const current = chart.getOption();
          // 站点 setOption 尚未到达时无可捕获，返回空串——日间还原即 no-op
          //（站点随后到达的 setOption 本身就是日间样式）
          if (!current?.calendar?.length) return "";
          return JSON.stringify({
            tooltip: current.tooltip,
            calendar: current.calendar,
            ...(useGithubSkin
              ? {
                  visualMap: current.visualMap,
                  series: current.series?.map(
                    (s: {
                      itemStyle?: {
                        borderWidth?: number;
                        borderColor?: string;
                        borderRadius?: number;
                      };
                    }) => ({
                      itemStyle: {
                        borderWidth: s.itemStyle?.borderWidth ?? 0,
                        borderColor: s.itemStyle?.borderColor ?? "transparent",
                        borderRadius: s.itemStyle?.borderRadius ?? 0,
                      },
                    }),
                  ),
                }
              : {}),
          });
        },
        restoreDay: (chart, captured) =>
          chart.setOption(
            JSON.parse(captured),
            useGithubSkin ? { replaceMerge: ["visualMap"] } : undefined,
          ),
      },
    });
    if (useGithubSkin) {
      // 年份切换只走 AJAX + setOption，不重建实例；监听下拉 change 触发一次有界补打，零常驻开销
      $(document)
        .off("change.mcmodderGithubChart")
        .on("change.mcmodderGithubChart", ".edit-chart-frame select.selectpicker", () => {
          chartNight().recheck();
        });
    }
  }

  /**
   * 挂载一个 SPA 子页：子页 DOM 有可能在本脚本注入之前就已渲染完成（bFCache 恢复、注入偏晚等），
   * 此时 MutationObserver 不会再补发之前的变更记录，所以先同步检测一次「当前是否已就绪」。
   * 就绪条件只写一遍，之后每次 DOM 变动都用它重新判定，故无需再区分 added/removed 节点。
   */
  private watchPage(page: CenterPage) {
    const target = $(page.selector).get(0);
    if (!target) return;
    const tryInit = () => {
      if (page.isReady && !page.isReady()) return false;
      page.init();
      return true;
    };
    // 一次性初始化在这里就已经完成，无需再挂观察者
    if (tryInit() && page.once !== false) return;
    const observer = new MutationObserver(() => {
      if (tryInit() && page.once !== false) observer.disconnect();
    });
    observer.observe(target, { childList: true, subtree: page.subtree });
  }

  run() {
    this.pageUID = Number(this.parent.href.split("center.mcmod.cn/")[1].split("/")[0]);

    // 活跃度热力图的夜间重主题化（图表在首页 tab，SPA 切换后重建也能被观察者接住）
    this.setupNightChartFix();

    this.watchPage({
      selector: "#center-page-setting",
      init: () => new CenterSettingInit(this).run(),
      isReady: () => $("#center-page-setting").children().length > 1,
      // 设置页每次进入都会重渲染，回调只重绑事件，保持观察
      once: false,
    });
    this.watchPage({
      selector: "#center-page-card",
      init: () => new CenterCardInit(this).run(),
      // 占位 loading 已移除且卡片内容已渲染
      isReady: () =>
        $("#center-page-card .loading").length === 0 &&
        $("#center-page-card .center-content.background").length > 0,
    });
    // 快捷获取背景图像
    const bgImg = window
      .getComputedStyle(document.body)
      .backgroundImage.replace('url("', "")
      .replace('")', "");
    const suffix = bgImg.split(".").pop()?.toLowerCase();
    if (
      // 本脚本自己设置的背景（图池任一图 / 未迁移的旧版手填值）不算「个人中心背景」，
      // 不给用户一个指向自己设的图的链接
      !BackgroundPool.isOwnImage(bgImg, this.configs) &&
      suffix &&
      Values.supportedImageSuffix.includes(suffix)
    ) {
      // 背景图 URL 由被访问页的主人设置（CSSOM 序列化不转义 HTML 属性），必须过
      // safeURL 白名单 + 属性转义再进 href；不合规格（如 data:/javascript:）降级为不渲染链接
      const safeBg = Utils.safeURL(bgImg);
      if (safeBg)
        $("div.bbs-link").append(
          `<p align="right"><a href="${Utils.escapeHTML(safeBg)}" target="_blank">查看个人中心背景图片</a></p>`,
        );
    }

    // 近期编辑记录
    if (this.pageUID > 0) {
      $("div.bbs-link").append(`
        <p align="right"><a href="${this.parent.hostname}/verify.html?order=createtime&userid=${this.getPageUID()}" target="_blank">查看近期提交审核列表</a></p>
      `);
    }
  }
}
