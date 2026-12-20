/**
 * ECharts 图表夜间重主题化共享基建（审计 B19 合并产物，2026-12-08）。
 *
 * # 背景
 * 百科的统计图表（类页评分雷达/贡献饼图、个人中心活跃度热力图、找服玩在线折线图）为
 * canvas 绘制，CSS 无法覆盖，夜间模式只能改写 ECharts option。历史上三个页面各养一套
 * 同构补丁，基建（观察者挂法/幂等标记/日间捕获/补打策略）三样且已漂移——个人中心的
 * 旧版嵌套 setTimeout 补打曾指数发散（审计 F-09），修复只在一份里落地。本模块把基建
 * 收敛为一份：单一有界补打队列（F-09 修复后的形态提纯）、统一观察者挂法、统一日间
 * 捕获存储；各页经 {@link chartNight} 注册，只保留自己的 option 改写体与页级特例
 * （找服玩的 canvas 宽度竞态修正等，走适配器钩子）。
 *
 * # 与上游 EChartsUtils 的关系（2026-12-08 对比评估，口径见 PROJECT-HISTORY）
 * 上游是单文件 god-class（全部图表按名注册为 any 字段挂在组合根上、日夜两套硬编码
 * 色板、无捕获还原、无补打、被外部 Init 掏改字段）——11-03 砍它砍得对，砍后逐页救火
 * 形成三份漂移。本模块取两边并集：上游的「一处安家」结构 + Lite 已进化出的机制
 * （捕获精确还原 / 主题色联动 / 有界补打）。
 *
 * # 时序语义（与三份原实现逐一对齐）
 * - `_echarts_instance_` 属性在 echarts.init() 时即出现，站点自己的日间 setOption
 *   随后异步到达会把夜色覆盖回白底——夜间应用后按有界队列补打（可按页关闭）；
 * - 日间按首次捕获的原始片段原样还原；捕获为空（站点 setOption 尚未到达）时还原
 *   no-op——站点随后到达的 setOption 本身就是日间样式；
 * - 昼夜判定走 `html.dark`（与 Mcmodder 翻面钩子同一真值源），dark 类切换触发全量
 *   刷新；翻面本身已由该钩子同步各 iframe，本模块不处理 iframe。
 */

/** ECharts 实例（宿主库为 any，按返回值推导，避免显式 any） */
export type ChartInstance = NonNullable<ReturnType<typeof echarts.getInstanceByDom>>;

/** 读取根节点 CSS 变量（夜间图表配色统一走调色板变量，随用户主题联动） */
export function chartCssVar(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/** 夜间图表强调色：用户当前主题（夜档）的 accent，未定义时回落历史默认 */
export function chartAccent(): string {
  return chartCssVar("--mcmodder-color-accent", "#35c1fd");
}

/** 页级适配器：一个图表「怎么算夜间 / 怎么改夜 / 怎么存日 / 怎么还原」 */
export interface NightChartAdapter {
  /** 每轮刷新（无论昼夜）在应用/还原前调用——页级钩子，如找服玩的 canvas 宽度校正 */
  beforeApply?(chart: ChartInstance): void;
  /** 幂等标记：该图表当前是否已是夜间配色（同时是补打轮内的「还需补打」判定） */
  isNightStyled(chart: ChartInstance): boolean;
  /** 夜间 option 改写体（页级专属；调用点保证 chart 在场且尚未幂等） */
  applyNight(chart: ChartInstance): void;
  /** 日间幂等标记（仅提供 applyDay 的图表使用） */
  isDayStyled?(chart: ChartInstance): boolean;
  /** 日间 option 改写体（可选；未提供时日间按 captureDay 原样还原） */
  applyDay?(chart: ChartInstance): void;
  /** 捕获日间原值片段（必须是 JSON 安全的纯数据）；空串 = 暂无可捕获 */
  captureDay(chart: ChartInstance): string;
  /** 日间还原；captured 为空串时本方法不会被调用 */
  restoreDay(chart: ChartInstance, captured: string): void;
}

export interface NightChartRegistration {
  /** 图表容器元素 id */
  containerId: string;
  adapter: NightChartAdapter;
  /** 关闭有界补打（默认开）。找服玩详情页关：站点改查询范围只重设数据，ECharts
   *  merge 语义保留已改样式，补打对它无的放矢 */
  recheck?: boolean;
}

/**
 * 有界线性补打队列（个人中心 F-09 修复后的形态提纯）：夜间应用与站点晚到的日间
 * setOption 竞态，按固定间隔补打至多 maxTicks 轮；重复 arm 重置余量并取消旧链，
 * 永不嵌套发散。调度函数可注入（logic tests 无窗口环境）。
 */
export class ChartRecheckQueue {
  private handle: ReturnType<typeof setTimeout> | undefined;
  private left = 0;

  constructor(
    /** 每轮补打体 */
    private readonly task: () => void,
    private readonly schedule: (fn: () => void, ms: number) => unknown = (fn, ms) =>
      setTimeout(fn, ms),
    private readonly cancel: (handle: unknown) => void = (h) => clearTimeout(h as number),
    private readonly interval = 250,
    private readonly maxTicks = 8,
  ) {}

  /** 安排补打；已在飞行中时重置余量重新起链（与旧实现「arm 即清旧重排」一致） */
  arm() {
    if (this.handle !== undefined) this.cancel(this.handle);
    this.left = this.maxTicks;
    this.run();
  }

  stop() {
    if (this.handle !== undefined) {
      this.cancel(this.handle);
      this.handle = undefined;
    }
  }

  get pending() {
    return this.handle !== undefined;
  }

  private run() {
    this.handle = this.schedule(() => this.tick(), this.interval) as ReturnType<typeof setTimeout>;
  }

  private tick() {
    this.left -= 1;
    this.task();
    if (this.left > 0) this.run();
    else this.handle = undefined;
  }
}

export class ChartNightManager {
  private readonly registrations = new Map<string, NightChartRegistration>();
  /** 各容器首次夜间改写前捕获的日间原值片段（JSON 串），日间还原用 */
  private readonly captured = new Map<string, string>();
  private readonly queue: ChartRecheckQueue;
  private attributeObserver?: MutationObserver;
  private classObserver?: MutationObserver;

  constructor() {
    // 补打轮：只对「夜间 + 图表在场 + 尚未幂等」的注册项补打；轮内先补捕获
    //（图表可能在 refresh 与补打轮之间新出现，「先捕获后改写」是时序不变量）
    this.queue = new ChartRecheckQueue(() => this.recheckPass());
  }

  /** 注册一个图表（同 id 重复注册 = 更新适配器；首次注册后立即刷新一次兜底初建） */
  register(registration: NightChartRegistration) {
    this.registrations.set(registration.containerId, registration);
    this.ensureObservers();
    this.refresh();
  }

  unregister(containerId: string) {
    this.registrations.delete(containerId);
    this.captured.delete(containerId);
  }

  /** 主动触发一次有界补打（用于年份切换等不重建 DOM/实例的异步重绘场景） */
  recheck() {
    const night = document.documentElement.classList.contains("dark");
    if (
      night ||
      [...this.registrations.values()].some((reg) => reg.adapter.applyDay !== undefined)
    ) {
      this.queue.arm();
    }
  }

  /** 全量刷新：对所有注册项按当前昼夜状态应用/还原（幂等，缺图表的项静默跳过） */
  refresh() {
    const night = document.documentElement.classList.contains("dark");
    for (const [containerId, reg] of this.registrations) {
      const el = document.getElementById(containerId);
      if (!el || typeof echarts === "undefined") continue;
      const chart = echarts.getInstanceByDom(el);
      if (!chart) continue;
      reg.adapter.beforeApply?.(chart);
      if (night) {
        if (reg.adapter.isNightStyled(chart)) continue;
        if (!this.captured.has(containerId)) {
          const fragment = reg.adapter.captureDay(chart);
          if (fragment) this.captured.set(containerId, fragment);
        }
        reg.adapter.applyNight(chart);
        if (reg.recheck !== false) this.queue.arm();
      } else if (reg.adapter.applyDay) {
        if (reg.adapter.isDayStyled?.(chart)) continue;
        reg.adapter.applyDay(chart);
        if (reg.recheck !== false) this.queue.arm();
      } else {
        const captured = this.captured.get(containerId);
        if (captured) {
          reg.adapter.restoreDay(chart, captured);
          this.captured.delete(containerId);
        }
      }
    }
  }

  private recheckPass() {
    const night = document.documentElement.classList.contains("dark");
    for (const [containerId, reg] of this.registrations) {
      if (reg.recheck === false) continue;
      if (!night && !reg.adapter.applyDay) continue;
      const el = document.getElementById(containerId);
      if (!el || typeof echarts === "undefined") continue;
      const chart = echarts.getInstanceByDom(el);
      if (!chart) continue;
      if (night) {
        if (reg.adapter.isNightStyled(chart)) continue;
        if (!this.captured.has(containerId)) {
          const fragment = reg.adapter.captureDay(chart);
          if (fragment) this.captured.set(containerId, fragment);
        }
        reg.adapter.applyNight(chart);
      } else if (reg.adapter.applyDay) {
        if (reg.adapter.isDayStyled?.(chart)) continue;
        reg.adapter.applyDay(chart);
      }
    }
  }

  private ensureObservers() {
    if (this.attributeObserver) return;
    // 图表创建：站点给容器打上 _echarts_instance_ 属性（attributeFilter 过滤后触发极廉价）
    this.attributeObserver = new MutationObserver(() => this.refresh());
    this.attributeObserver.observe(document.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ["_echarts_instance_"],
    });
    // 夜间开关：dark 类切换时全量应用/还原
    this.classObserver = new MutationObserver(() => this.refresh());
    this.classObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
  }
}

let manager: ChartNightManager | undefined;
/** 管理器单例：所有页面共用一对观察者与一条补打队列（bbs 域不注册即零开销） */
export function chartNight(): ChartNightManager {
  return (manager ??= new ChartNightManager());
}
