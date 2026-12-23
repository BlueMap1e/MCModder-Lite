import type { GmResponseEvent } from "$";
import { Utils } from "../../Utils";
import { BackupManager } from "./BackupManager";
import { ConsoleLogger } from "./types";
import { classifyThrottleSignal, formatThrottleSignal, formatThrottleSummary } from "./throttle";
import type { ThrottleSignalKind } from "./throttle";
import type { Logger, RequestQueueContext } from "./types";

/**
 * 校验跟随重定向后的编辑页终址是否仍落在 `/item/edit/{id}/` 或 `/item/edit/{id}-{redoId}/`：
 * 百科在资料存在待审项时会自动将 `/item/edit/{id}/` 重定向到 `/item/edit/{id}-{redoId}/`，
 * 而失效资料或未登录状态则会跳到错误页/登录页。`finalUrl` 缺席时（部分最小测试桩）放行。
 */
export function isItemEditFinalUrl(finalUrl: string | undefined, hostname: string): boolean {
  if (!finalUrl) return true;
  try {
    return /\/item\/edit\/\d+(?:-\d*)?\/?$/.test(new URL(finalUrl, hostname).pathname);
  } catch {
    return false;
  }
}

/**
 * 批量请求队列的抽象基类：把「一堆要发的请求」包装成**可暂停、可限速、可中断恢复**的执行器。
 * （上游 src/requestqueue/RequestQueue.ts 忠实移植；宿主面收窄见 ./types.ts 头注。）
 *
 * # 它解决什么问题
 * 从百科抓数据动辄上千个请求，一次性全发出去会被限流、会被中途打断（关页面、切走、报错）。
 * 这里用一个「生产者-消费者」式的循环来消化队列：
 * - **并发上限** `maxConcurrent`：同时在飞的请求不超过这个数；
 * - **最小间隔** `minInterval`：每个请求派发前至少等待这么久（真正的全局限速还叠在
 *   网络层 `createRequest` 的全局游标里一层）；
 * - **暂停** `pause()` / `resume()`：只影响「还没派发出去」的请求，在飞的不打断；
 * - **断点续传**：`execution`（执行现场）每隔 {@link BACKUP_FREQUENCY} 个请求就落盘一次备份，
 *   下次运行发现备份存在就直接从断点接着跑。
 *
 * # 两种执行现场
 * - {@link execution}：本次运行真正在用的现场（`runningIndex` 是 `Set`，只能存在内存里）；
 * - {@link preExecution}：子类在启动前塞进来的「附加数据」（如待处理的 `itemList`、目标模组配置），
 *   `execute()` 启动时会与新现场合并——它同时也是**备份里保存这些附加数据的载体**，
 *   所以「从备份恢复」时不必由调用方重新提供。
 *
 * # 静态队列 vs 动态队列
 * 本类的 `queue` 在运行前就已完全确定。需要「下一个请求由上一个请求的结果决定」的场景，
 * 请改用 {@link DynamicRequestQueue}——它会把这套循环整个反过来用。
 *
 * # Lite 增补：限流信号遥测
 * 每个响应经 {@link classifyThrottleSignal} 分类一次（429 / 重载门页 / 无 responseXML /
 * 慢响应），聚合计数、任务结束时打一条汇总（throttle.ts 头注有标定方案背景）。上游无此面。
 */
export abstract class RequestQueue {
  /** 每派发多少个请求做一次现场备份（静态队列按 `progress` 计，动态队列按成功数计） */
  static BACKUP_FREQUENCY = 50;

  /** 终止哨兵响应（偏离⑰）：排队中的请求在终止后以此 resolve，收账侧静默弃单 */
  static ABORTED_RESPONSE: GmResponseEvent<"text", unknown> = {
    status: -1,
    statusText: "aborted",
    readyState: 4,
    response: "",
    responseText: "",
    responseXML: null,
    responseHeaders: "",
    finalUrl: "",
    context: undefined,
  };

  /** 宿主上下文：发包通道 / hostname / 解析钩子 / 计时原语 / 备份存储 */
  ctx: RequestQueueContext;
  /** 本队列的标识，同时决定备份的存储键（`${id}_backup`） */
  id: string;
  /** 最大并发数 */
  maxConcurrent: number;
  /** 单个请求派发前的最小等待（ms） */
  minInterval: number;
  /** 进度与错误信息的输出目标 */
  logger: Logger;
  /** 待执行的请求表；子类在 `run()` 里填好后交给 {@link execute} */
  queue: RequestList = [];
  /** 是否处于暂停态（`run()` 中调用不会立即生效，只挡住后续派发） */
  isPaused = false;
  /**
   * 终止标记（偏离⑰，2026-12-01 真机报告：暂停后任务无限期挂起、入口按钮无声假死
   * ——⑩ 把暂停修成真暂停后，缺一个不刷新页面就结束任务的手段）。`abort()` 置位：
   * 放行暂停等待、在飞请求收完即止、排队请求以哨兵响应静默弃单、就地写终断点备份
   * （可同模组同档接跑）；调度循环见标记即收场，`run()` 不清尾备份。
   */
  aborted = false;
  /** 是否空闲：`false` 表示从启动到全部完成的整个周期内都算忙（外部据此禁用按钮） */
  isIdle = true;
  /** 备份的读写门面（落到 GM 存储的 `mcmodderBackup` 下） */
  backupManager: BackupManager<RequestQueueBackup>;
  /** 本次运行的执行现场：队列副本、已回收的结果、进行中的下标集合、派发游标 */
  execution?: RequestQueueExecution;
  /** 子类在启动前提供的附加现场数据（会被合并进 `execution`，也随备份一起持久化） */
  preExecution?: RequestQueuePreExecution;
  /** 当前在飞的请求 Promise 集合（同时也是并发计数的依据） */
  running?: Set<Promise<RequestResult>>;
  /** 全部完成后按 `queue` 下标对齐的结果数组 */
  results?: RequestResult[];
  /** A 段遥测：本任务的限流信号计数（新任务起算清零，结束时随汇总打出） */
  throttleCounts: Record<ThrottleSignalKind, number> = {
    rate429: 0,
    reloadGate: 0,
    emptyDoc: 0,
    stall: 0,
  };

  /**
   * @param ctx 宿主上下文
   * @param id 队列标识，决定备份的存储键
   * @param maxConcurrent 最大并发数
   * @param minInterval 单个请求派发前的最小等待（ms）
   * @param logger 进度输出目标，缺省用控制台 sink（5b 起面板 sink 显式传入）
   */
  constructor(
    ctx: RequestQueueContext,
    id: string,
    maxConcurrent = 6,
    minInterval = 750,
    logger: Logger = new ConsoleLogger(),
  ) {
    this.ctx = ctx;
    this.id = id;
    this.maxConcurrent = maxConcurrent;
    this.minInterval = minInterval;
    this.logger = logger;
    this.backupManager = new BackupManager(ctx.backupStore, id);
  }

  /**
   * 从备份恢复现场并继续执行。
   *
   * 备份里的 `runningIndex` 是「上次中断时正在飞的那几个请求」——它们的**结果当时还没拿到**，
   * 因此原样重发一遍（`results` 里缺失的槽位正是它们的），这也是为什么 `queue` 必须整个存进备份。
   * 恢复期间沿用 `minInterval`，不额外惩罚。
   */
  protected async executeBackup() {
    const backup = this.backupManager.restore();
    if (backup === null) {
      this.logger.error("备份读取失败...");
      return;
    }
    this.isIdle = false;
    // JSON 存盘会把 Set 拍平成数组，这里还原回 Set（备份形态与运行现场的差异仅在 runningIndex）
    (backup as unknown as RequestQueueExecution).runningIndex = new Set<number>(
      backup.runningIndex,
    );
    this.execution = backup as unknown as RequestQueueExecution;
    this.running = new Set();
    backup.runningIndex.forEach((index) => {
      void this.create(index, this.minInterval);
    });
    this.logger.success("读取到先前的备份，请求队列已重启。");
    // 从备份恢复时跳过「建现场 / 检查队列」那段初始化，直接消费已有现场
    await this.execute(true);
    // 终止期不清尾备份：abort() 写的终断点是接跑凭据（偏离⑰）
    if (!this.aborted) this.backupManager.clear();
  }

  /**
   * 每个请求拿到响应后的加工钩子：把原始响应转成队列要用的数据（通常是一个 `Item`）。
   *
   * @param resp 响应（调用方已保证 `status` 为 200/301）
   * @param index 该请求在 `queue` 中的下标
   * @param queue 整个请求表（子类可用它算总进度）
   */
  protected abstract onCallback(
    resp: GmResponseEvent<"text", unknown>,
    index: number,
    queue: RequestList,
  ): unknown;

  /**
   * 派发前的挂起点，语义上是「等到可以继续为止」。
   *
   * 偏离⑩（基类暂停机件修正，上游 `create` 开头 `while (this.isPaused)` 轮询的病灶）：
   * 上游把暂停等待放在 promise 登记 `running` **之前**——暂停期间 `execute` 主循环
   * 照常 `progress++`，派发游标空转烧完、停車场式积压的 create 既不在并发闸的计数里
   * 也不在收账循环里。后果两型：动态队列（推断档，并发 1）零在飞时一按暂停主循环
   * 立即判定结束 → 扫描提前收尾、备份清场、剩余隐藏资料静默丢失；静态队列（详查档）
   * 恢复瞬间全部积压请求同时引爆（并发上限失效）。现行：等待移入 promise 链（即本
   * 钩子），派发即登记——暂停时主循环阻塞在 `Promise.race` 上，进度不烧、恢复后
   * 照常收账；并发闸恒把「在飞 + 停車场」合计压在 `maxConcurrent` 内，恢复无爆发。
   */
  protected pausing(): Promise<void> {
    const poll = (): Promise<void> =>
      this.isPaused && !this.aborted ? this.ctx.sleep(1000).then(poll) : Promise.resolve();
    return poll();
  }

  /**
   * A 段遥测：响应到达后分类一次限流信号，计数 + 打点。
   */
  private recordThrottle(resp: GmResponseEvent<"text", unknown>, elapsedMs: number) {
    const signal = classifyThrottleSignal(resp, elapsedMs);
    if (!signal) return;
    this.throttleCounts[signal.kind]++;
    this.logger.warn(`[限流信号] ${formatThrottleSignal(signal)}`);
  }

  /** 本任务限流信号汇总；全程干净时返回 null（A 段标定读数口） */
  getThrottleSummary() {
    return formatThrottleSummary(this.throttleCounts);
  }

  /**
   * 派发第 `index` 个请求，把返回的 Promise 登记到 `running` 里。
   *
   * 注意它**没有**把 Promise return 给调用方——调用方只关心「它跑完了自然会从 `running` 里消失」，
   * 真正的等待发生在 {@link execute} 的 `Promise.race` 上。
   *
   * @param index 请求在 `queue` 中的下标
   * @param interval 本次派发前的等待时长
   * @param baseInterval 重试时倍增的基准间隔（缺省即本次的 `interval`），避免递归重试时基准被逐层放大
   */
  protected create(index: number, interval: number, baseInterval = interval) {
    const request = this.execution!.queue[index];
    // 结果对象是「就地改」的：它在 Promise 链外声明，好让 `.then` / `.catch` 都能往同一份里写
    const result: RequestResult = {
      index: index,
      success: false,
      value: null,
    };
    // 审计 F4：本尝试若触发退避重试（429 / 网络层 Error），重试 create 会同步把下标
    // 重新登记进 runningIndex；下方 finally 若无条件 delete 会把刚登记的又摘掉——
    // 重试窗口（30 倍间隔）内落盘的备份缺此条，中断续跑后该条静默丢失。requeued = true
    // 时 finally 跳过摘除，下标跨重试窗口保留，由重试链自己的终态 finally 摘除
    let requeued = false;
    const promise = new Promise<GmResponseEvent<"text", unknown>>((resolve) => {
      // 暂停等待在 pausing() 钩子里（偏离⑩，见其注释）：promise 此刻已登记进 running，
      // 并发闸把停車场计入，主循环不会因 progress 烧完而提前收账。
      // 终止（偏离⑰）：暂停等待与间隔等待的出口都查 aborted——命中即以哨兵响应
      // resolve（收账侧静默弃单，不打错误行、不触发退避重试），绝不真发请求。
      void this.pausing().then(() => {
        if (this.aborted) {
          resolve(RequestQueue.ABORTED_RESPONSE);
          return;
        }
        // 真正的限速靠这里的计时原语加上网络层 createRequest 内部的全局间隔
        this.ctx.schedule(() => {
          if (this.aborted) {
            resolve(RequestQueue.ABORTED_RESPONSE);
            return;
          }
          const start = this.ctx.now();
          // 分类钩子挂在成功支路上；rejection（如排队超限）原样穿透给下方 .catch
          resolve(
            this.ctx.createRequest(request.config).then((resp) => {
              this.recordThrottle(resp, this.ctx.now() - start);
              return resp;
            }),
          );
        }, interval);
      });
    })
      .then((resp) => {
        // 终止期：哨兵或在飞响应一律静默弃单（进度已随终断点备份落盘）
        if (this.aborted) {
          return result;
        }
        if (resp.status === 200 || resp.status === 301) {
          // 解析钩子的异常就地分流：网络失败走下方 .catch 的退避重试（重发有意义），
          // 解析失败重发同一份响应只会再炸一次——就地弃单、槽位留空（审计 F2 拆分的另一半）
          try {
            result.value = this.onCallback(resp, index, this.execution!.queue);
            result.success = true;
          } catch (error) {
            this.logger?.error(`解析失败，本条弃单：${String(error)}`);
            console.error(error);
          }
        } else if (resp.status === 404) {
          // 偏离⑫：404 =「资料不存在/已失效」的正常语义（推断档落空掉头、详查档弃单
          // 留空）——不走错误通道：大批落空时红色 error 行会淹没日志面板（上游 error +
          // console.error 原样；真实站点失效资料主路径是 301 重定向，此为直接 404 防御面）
          this.logger?.log("资料不存在或已失效，跳过");
        } else {
          // 网络连接成功但返回异常
          this.logger?.error(`访问失败 ${resp.status}: ${resp.statusText}`);
          console.error("Failed to access: ", resp);
          if (resp.status === 429) {
            // 被限流：间隔 30 倍后重发同一个下标（重发会走 `create` 重新登记进 running）
            this.logger?.error("等待重试");
            requeued = true;
            void this.create(index, baseInterval * 30, baseInterval);
          }
          // 其它状态码视为「这一项本来就不存在」，直接放弃，对应结果槽位留空
        }
        return result;
      })
      .catch((err) => {
        // 网络无法连接
        if (this.aborted) {
          return result;
        }
        // 网络层的全部失败都以 Error 形态拒绝（WebFetchUtils.createRequest：断网 onerror /
        // 超时 ontimeout / 排队超限上限哨兵，一律 `new Error`）——都是环境性的、可随时间
        // 恢复，一律退避 30 倍重发。旧判断 `instanceof TypeError` 与生产形态零交集，断网/
        // 超时/超限曾全部记「未知错误」弃单（审计 F2；在案断网测试注入的恰是生产不会有的
        // TypeError）。解析钩子的异常已在上方 .then 分流，到不了这里。
        if (err instanceof Error) {
          console.error(err);
          this.logger?.error("请求失败（断网/超时/排队超限），等待重试");
          requeued = true;
          void this.create(index, baseInterval * 30, baseInterval);
        } else {
          // 非 Error 形态的裸抛（reject() 无参 / 字符串）：无从判断可否恢复，直接放弃
          this.logger?.error("未知错误");
          console.error(err);
        }
        return result;
      })
      .finally(() => {
        this.running!.delete(promise);
        // F4：重试窗口内保留下标（见上方 requeued 注），重试链终态由其自身 finally 摘除
        if (!requeued) this.execution!.runningIndex.delete(index);
      });
    this.running!.add(promise);
    // runningIndex 记录「在飞的下标」，它会被写进备份：中断后据此判断哪些结果尚未拿到
    this.execution!.runningIndex.add(index);
  }

  /** 手动触发一次备份（外部按钮、以及循环里每 {@link BACKUP_FREQUENCY} 个请求的自动备份都走这里） */
  tryBackup() {
    if (this.isIdle) {
      this.logger.warn("该队列空闲中，无法备份");
      return;
    }
    this.backup();
    this.logger.key("备份已完成。");
  }

  /** 把执行现场深拷贝后落盘；`Set` 无法直接 JSON 序列化，先转成数组 */
  protected backup() {
    const data = Utils.simpleDeepCopy(this.execution) as RequestQueueExecution;
    // Set 无法直接 JSON 序列化，先转成数组（与备份形态 RequestQueueBackup 对齐）
    data.runningIndex = Array.from(this.execution!.runningIndex) as unknown as Set<number>;
    this.backupManager.backup(data as unknown as RequestQueueBackup);
  }

  /** 结果数组的初始形态：按请求数开同长度的空槽（下标对齐）；动态队列会 override 成空数组 */
  protected getResultInitializer(requestLength?: number) {
    return new Array(requestLength);
  }

  /** 回收一个完成的结果：按 `index` 写回对齐槽位，失败与缺下标的结果直接丢弃 */
  protected storeResult(result: RequestResult) {
    if (result?.success && result.index != undefined) {
      this.execution!.results[result.index] = result.value;
    }
  }

  /**
   * 主循环：尽可能填满并发地派发请求，直到全部派发完且在飞请求全部落地。
   *
   * 每轮二选一——**有空位就继续派发**（并按频次自动备份），**没空位就等最先回来的那个**。
   * `queue` 中的空槽（子类用 `new Array(n)` 打洞、跳过某些项留下的 `undefined`）会被直接跳过。
   *
   * @param isRestoredFromBackup 为真时沿用 {@link executeBackup} 已建好的现场，不重新初始化
   */
  async execute(isRestoredFromBackup = false) {
    if (!isRestoredFromBackup) {
      // 三道前置检查：不许重入、不许空跑
      if (!this.isIdle) {
        console.error("该队列已在运行中");
        return;
      }
      if (!this.queue.length) {
        console.error("队列为空，无法启动");
        return;
      }
      this.isIdle = false;
      const execution: RequestQueueExecution = {
        queue: this.queue,
        results: this.getResultInitializer(this.queue.length),
        runningIndex: new Set(),
        progress: 0,
      };
      // preExecution 在左侧：附加字段在前、核心字段在后，保证核心字段不会被附加数据覆盖
      if (this.preExecution) this.execution = Object.assign(this.preExecution, execution);
      else this.execution = execution;
      this.running = new Set();
      this.throttleCounts = { rate429: 0, reloadGate: 0, emptyDoc: 0, stall: 0 };
    }
    if (!this.execution || this.running === undefined) return;
    const requestLength = this.execution.queue.length;
    // 派发条件与结束条件是两个「或」：队列派完 ≠ 结束，在飞的还得等回来；
    // 终止标记置位即收场（在飞/停車按哨兵路径排空）
    while ((this.execution.progress < requestLength || this.running.size) && !this.aborted) {
      if (this.running.size < this.maxConcurrent && this.execution.progress < requestLength) {
        const index = this.execution.progress;
        const request = this.execution.queue[index];
        if (request !== undefined && Object.prototype.hasOwnProperty.call(request, "config")) {
          void this.create(index, this.minInterval);
        }
        // 无论这一格是否为空洞，游标都要前进（洞位只留空结果）
        this.execution.progress++;
        if (this.execution.progress % RequestQueue.BACKUP_FREQUENCY === 0) {
          this.tryBackup();
        }
      } else {
        // 并发已满：等最先返回的那个，收完立刻回到循环顶部补位
        const result = await Promise.race(this.running);
        this.storeResult(result);
      }
    }
    this.results = this.execution.results;
    this.isIdle = true;
    const summary = this.getThrottleSummary();
    if (summary) this.logger.key(summary);
  }

  /**
   * 设置待执行的请求表（返回 `this` 以便链式调用）。
   * 运行中禁止替换——`execution.queue` 与之共享引用，中途改动会让下标全部错位。
   */
  setQueue(queue: AppRequest[]) {
    if (!this.isIdle) this.logger.error("该队列正在运行中，禁止中途修改队列");
    else this.queue = queue;
    return this;
  }

  /** 取最终结果（仅在 {@link execute} 全部结束后有值），下标与 `queue` 对齐，失败的项为空洞 */
  getResult() {
    return this.results;
  }

  /**
   * 用户终止（偏离⑰）：置终止标记；运行中即刻写终断点备份（下次同模组同档从断点
   * 接跑）、解除暂停让停車请求走哨兵弃单路径；空闲队列只置标记（跨阶段终止——
   * 未开工的段由编排层 shouldAbort 门控拦截，不打「空闲无法备份」噪声）。
   */
  abort() {
    this.aborted = true;
    if (this.isIdle) return;
    this.isPaused = false;
    this.tryBackup();
  }

  /** 暂停：只挡住尚未派发的请求，在飞的不受影响 */
  pause() {
    this.logger.key("已暂停运行");
    this.isPaused = true;
  }

  /** 恢复：解除暂停，排队中的请求继续以原节奏派发 */
  resume() {
    this.logger.key("已恢复运行");
    this.isPaused = false;
  }
}
