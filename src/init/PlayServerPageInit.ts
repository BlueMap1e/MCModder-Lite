import { chartAccent, chartCssVar, chartNight, type ChartInstance } from "../chart/night";
import { Init } from "./Init";

/** 图表 tooltip 与坐标轴配色的日间原值（首次夜间改写时捕获，日间还原用） */
interface ChartOriginals {
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  xLabel: string;
  xLine: string;
  yLabel: string;
  yLine: string;
  ySplit: string;
}

/**
 * 找服玩服务器详情页（play.mcmod.cn/sv*.html）：历史在线人数折线图的夜间适配。
 *
 * 站点内联建图代码（sv 页模板）把折线与数据点写死为深灰 #3c454c、tooltip 写死白底
 * 黑字、坐标轴文字灰、辅助线 #E0E6F1（适配日间白底）。夜间贴深底时：折线不可见、
 * tooltip 刺眼、辅助线比标签更亮（主次颠倒）。canvas 绘制，CSS 无法覆盖，只能写
 * ECharts option。上游靠给图表叠背景图"缓解"，此处按用户当前主题重绘：
 *
 * - 折线/数据点：主题强调色（既有逻辑）；
 * - tooltip：夜间面底色 + 浅色文字；
 * - 坐标轴标签：正文亮色；轴线/刻度：次级文字色；辅助线：深面底色（压暗）；
 * - 日间还原全部捕获的原值，昼夜对称可逆。
 *
 * 另修一个站点竞态：图建在布局稳定前时 canvas 宽度会大于容器（实测 1232 vs 1206），
 * 辅助线与横轴溢出内容右边界，刷新偶发。每次 apply 时对宽度做一次校正 resize。
 *
 * 时序：内联脚本 echarts.init 后同步 setOption，共享基建的 `_echarts_instance_` 属性
 * 观察者在回调触发时（微任务点）拿到的必是已带配色的实例；我们晚于其执行时由注册
 * 时的首次刷新兜底。改查询日期范围时站点只重设数据（details.js 的 getOnlineLogData
 * 仅 setOption xAxis/series.data，ECharts merge 语义保留我们改过的样式，故本页关闭
 * 补打）。
 */
export class PlayServerPageInit extends Init {
  canRun() {
    return /\/\/play\.mcmod\.cn\/sv\d+\.html/.test(this.parent.href);
  }

  /** 容器宽度监听：站点首屏布局会把容器从 1232 收缩到 1206，图表只在建图时量一次宽 */
  private resizeObserver?: ResizeObserver;
  private resizeObserverEl?: HTMLElement;
  private resizeRaf?: number;

  /** 下一帧校正 canvas 宽度（ResizeObserver 一帧内可能多次回调，rAF 合并） */
  private scheduleSizeCorrection(el: HTMLElement) {
    if (this.resizeRaf !== undefined) return;
    this.resizeRaf = window.requestAnimationFrame(() => {
      this.resizeRaf = undefined;
      const chart = echarts.getInstanceByDom(el);
      const canvas = el.querySelector("canvas");
      if (!chart || !canvas || !el.clientWidth) return;
      if (Math.abs(Math.round(canvas.getBoundingClientRect().width) - el.clientWidth) > 1) {
        chart.resize();
      }
    });
  }

  /** 系列色三处显式写满：color / lineStyle / itemStyle 才能盖过上一态的显式值，昼夜对称可逆 */
  private writeSeriesColor(chart: ChartInstance, color: string) {
    chart.setOption({
      series: [
        {
          color,
          lineStyle: { color },
          itemStyle: { color },
        },
      ],
    });
  }

  /** 夜间 tooltip / 坐标轴配色：只写颜色，不动数据与布局（日间原值由捕获片段保存） */
  private applyNightChrome(chart: ChartInstance) {
    const current = chart.getOption();
    if (!current) return;
    const target = {
      tooltipBg: chartCssVar("--mcmodder-color-background-dark2", "#232323"),
      tooltipBorder: chartCssVar("--mcmodder-color-background-dark4", "#3a3a3a"),
      tooltipText: chartCssVar("--mcmodder-color-text", "#ddd"),
      label: chartCssVar("--mcmodder-color-text-dark1", "#bbb"),
      axis: chartCssVar("--mcmodder-color-text-dark2", "#999"),
      split: chartCssVar("--mcmodder-color-background-dark2", "#232323"),
    };
    const tooltip = current.tooltip?.[0];
    // 幂等标记：tooltip 底色已是夜间目标则跳过
    if (tooltip?.backgroundColor === target.tooltipBg) return;
    chart.setOption({
      tooltip: {
        backgroundColor: target.tooltipBg,
        borderColor: target.tooltipBorder,
        textStyle: { color: target.tooltipText },
      },
      xAxis: {
        axisLabel: { color: target.label },
        axisLine: { lineStyle: { color: target.axis } },
        axisTick: { lineStyle: { color: target.axis } },
      },
      yAxis: {
        axisLabel: { color: target.label },
        axisLine: { lineStyle: { color: target.axis } },
        axisTick: { lineStyle: { color: target.axis } },
        splitLine: { lineStyle: { color: target.split } },
      },
    });
  }

  /** 日间还原 tooltip / 坐标轴原值 */
  private restoreDayChrome(chart: ChartInstance, o: ChartOriginals) {
    chart.setOption({
      tooltip: {
        backgroundColor: o.tooltipBg,
        borderColor: o.tooltipBorder,
        textStyle: { color: o.tooltipText },
      },
      xAxis: {
        axisLabel: { color: o.xLabel },
        axisLine: { lineStyle: { color: o.xLine } },
        axisTick: { lineStyle: { color: o.xLine } },
      },
      yAxis: {
        axisLabel: { color: o.yLabel },
        axisLine: { lineStyle: { color: o.yLine } },
        axisTick: { lineStyle: { color: o.yLine } },
        splitLine: { lineStyle: { color: o.ySplit } },
      },
    });
  }

  private setupNightChartFix() {
    chartNight().register({
      containerId: "chart-online",
      // 关闭补打：站点改查询日期范围时只重设数据（details.js 仅 setOption
      // xAxis/series.data），ECharts merge 语义保留我们改过的样式，补打无的放矢
      recheck: false,
      adapter: {
        beforeApply: (chart) => {
          // 建图早于布局稳定时 canvas 会比容器宽（实测 1232 vs 1206），轴线溢出右边界。
          // 站点首屏会把容器分多帧收缩，ECharts 只在建图时量一次宽——监听容器尺寸，
          // 稳定后再校正一次，避免逐帧 resize 抖动；不支持 ResizeObserver 时退回即时检查。
          const el = chart.getDom();
          if (typeof ResizeObserver !== "undefined") {
            if (this.resizeObserverEl !== el) {
              this.resizeObserver?.disconnect();
              this.resizeObserver = new ResizeObserver(() => this.scheduleSizeCorrection(el));
              this.resizeObserver.observe(el);
              this.resizeObserverEl = el;
            }
          } else {
            const canvas = el.querySelector("canvas");
            if (canvas && el.clientWidth) {
              const canvasWidth = Math.round(canvas.getBoundingClientRect().width);
              if (Math.abs(canvasWidth - el.clientWidth) > 1) chart.resize();
            }
          }
        },
        isNightStyled: (chart) =>
          chart.getOption()?.series?.[0]?.lineStyle?.color === chartAccent(),
        applyNight: (chart) => {
          this.writeSeriesColor(chart, chartAccent());
          this.applyNightChrome(chart);
        },
        captureDay: (chart) => {
          const current = chart.getOption();
          const splitColor = current?.yAxis?.[0]?.splitLine?.lineStyle?.color;
          const chrome: ChartOriginals = {
            tooltipBg: current?.tooltip?.[0]?.backgroundColor ?? "#fff",
            tooltipBorder: current?.tooltip?.[0]?.borderColor ?? "#ccc",
            tooltipText: current?.tooltip?.[0]?.textStyle?.color ?? "#666",
            xLabel: current?.xAxis?.[0]?.axisLabel?.color ?? "#6E7079",
            xLine: current?.xAxis?.[0]?.axisLine?.lineStyle?.color ?? "#6E7079",
            yLabel: current?.yAxis?.[0]?.axisLabel?.color ?? "#6E7079",
            yLine: current?.yAxis?.[0]?.axisLine?.lineStyle?.color ?? "#6E7079",
            ySplit: (Array.isArray(splitColor) ? splitColor[0] : splitColor) ?? "#E0E6F1",
          };
          return JSON.stringify({ color: current?.series?.[0]?.color || "#3c454c", chrome });
        },
        restoreDay: (chart, captured) => {
          const original = JSON.parse(captured) as { color: string; chrome: ChartOriginals };
          this.writeSeriesColor(chart, original.color);
          this.restoreDayChrome(chart, original.chrome);
        },
      },
    });
  }

  run() {
    // 页面标记：夜间引用块规则只在本页生效，不波及主站资料页的 blockquote
    document.documentElement.classList.add("mcmodder-play-page");
    this.setupNightChartFix();
  }
}
