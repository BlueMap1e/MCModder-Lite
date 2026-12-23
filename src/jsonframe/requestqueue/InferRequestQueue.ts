import type { GmResponseEvent } from "$";
import { Utils } from "../../Utils";
import { DynamicRequestQueue } from "./DynamicRequestQueue";
import { isItemEditFinalUrl } from "./RequestQueue";
import type { Logger, RequestQueueContext } from "./types";

/**
 * 「推」出隐藏资料——即 JSON 框架 STEP 2。
 * （上游 src/requestqueue/InferRequestQueue.ts 忠实移植；解析走 ctx.parseItemResponse，
 * 生产钩子在 5b 落位——队列本体保持 DOM 无关，游标逻辑直接进 logic tests。）
 *
 * # 它在干什么
 * 百科上有些资料没有出现在模组的物品列表里（未关联到分类、或被隐藏），但 ID 往往就**夹在**
 * 已知 ID 之间。于是：把已知 ID 排序后压成若干**连续区间**，再对每个区间**从两端往中间**扫描，
 * 凡是解析出来「属于目标模组且类型正确」的，就捞进来。
 *
 * # 请求量形态（2026-11-30 逐行核验，CRAWL-DESIGN-DRAFT §六.2）
 * 每个 ID 空档（gap）最多付 2 次落空——落空立即掉头（左→右）或弃段（右→下一区间），
 * 只有**连续命中**才向 gap 深处推进。总量 ≈ 区块数×2 + 命中数，由 ID 碎片化驱动、
 * 与 gap 宽度无关；代价 = 只能找到紧贴已知区块的连续隐藏段（上游算法取舍，忠实保留）。
 *
 * 区间长度完全不可预知，所以它是标准的动态队列：每拿到一个结果才决定下一个 ID 是什么。
 * 遍历游标（`idRanges` / `dir` / `currentID` / `rangeIndex` 等）全部挂在 `execution` 上，
 * 备份会一并存下来，因此中断后能从断点继续扫。
 */
export class InferItemListRequestQueue extends DynamicRequestQueue {
  /**
   * @param ctx 宿主上下文
   * @param id 队列标识，决定备份的存储键
   * @param minInterval 单个请求派发前的最小等待（ms）；默认比基类的 750ms 更保守
   * @param logger 进度输出目标
   */
  constructor(ctx: RequestQueueContext, id: string, minInterval = 1000, logger?: Logger) {
    super(ctx, id, minInterval, logger);
  }

  /**
   * 判定这个 ID 是不是「目标模组里我们想要的资料」，是则返回解析后的 `Item`，否则返回 `null`
   * （返回 `null` 会被基类视为无效结果丢弃，同时触发「掉头/弃段」——见 {@link getNextRequest}）。
   */
  protected override onCallback(resp: GmResponseEvent<"text", unknown>) {
    if (
      resp.status === 301 ||
      resp.status === 404 ||
      !resp.responseXML ||
      (this.execution!.config.getall && !isItemEditFinalUrl(resp.finalUrl, this.ctx.hostname))
    ) {
      this.logger.log(`目标物品已失效`);
      return null;
    }
    // 要详细信息就得进编辑页，普通资料页解析出来的字段少得多
    const data = this.ctx.parseItemResponse(resp, this.execution!.config.getall);
    // 双向判定：先看是不是目标模组，再看是不是目标类型（两关都过才算命中）
    if (data == null || data.classID != this.execution!.config.classID) {
      this.logger.log(`${data?.id ?? "?"} 不属于目标模组，而是属于 ${data?.classID ?? "?"}`);
      return null;
    }
    // 资料没填类型时按 1 算，与百科的默认行为保持一致
    if ((data.itemType || 1) != this.execution!.config.typeID) {
      this.logger.log(
        `${data.id} 属于目标模组，但资料类型编号是 ${data.itemType || 1} 而不是 ${this.execution!.config.typeID}`,
      );
      return null;
    }
    // Partial<Item> 下 name 理论可缺省——命中路径的解析产物恒带 name，兜底空串仅护类型
    this.logger.success(`[${data.id}] ${Utils.getItemFullName(data.name ?? "", data.englishName)}`);
    return data;
  }

  /**
   * 扫描全部区间，捞出隐藏资料。
   *
   * 与 {@link DetailedItemListRequestQueue} 同理：先看有没有备份，有则从断点续跑（`itemList`
   * 与扫描游标都从备份里来）；否则把已知 ID 压成区间后**只放一个请求进队列**，
   * 之后每一步都由 {@link getNextRequest} 现场生成。
   *
   * @param itemList STEP 1 得到的已知资料列表；结果以 `concat` 追加在其后（不修改传入的数组）
   * @param config 目标模组与类型，以及是否需要详细信息
   * @returns 追加了隐藏资料后的列表
   */
  async run(itemList: ItemList, config: ItemJsonFrameConfig) {
    // 偏离⑮（跨任务实例复用清场，2026-12-01 真机「B 命名 A 内容」bug 的根修；上游
    // InferRequestQueue/RequestQueue 同病——上游作者留有注释掉的 `delete this.config`
    // 可见曾察觉状态泄漏）：GUI 面板跨任务复用同一队列实例，上一任务的 execution/
    // results 不清 → 本任务 fresh 路径的 getNextRequest 读到上一任务的终态现场
    // （`this.execution || this.preExecution`，游标停在扫描终点）恒返 null——扫描
    // 空转、execute 不启动，尾部 concat 的也是上一任务的 itemList，产物 = 命名为
    // 模组 B 的模组 A 资料。run() 即任务边界：开扫前清掉上一任务的活现场；备份
    // 路径的 execution 由 executeBackup 从备份重建，不受影响。
    // 偏离⑰：上一任务的终止标记同属任务边界，一并重置。
    this.execution = undefined;
    this.results = undefined;
    this.aborted = false;
    // 其实就是 STEP 2
    if (this.backupManager.hasBackup()) {
      await this.executeBackup();
      // 备份损坏恢复失败：executeBackup 已报错并早退，现场未建——这里若继续走
      // execution! 合并就会砸出裸 TypeError（上游同病），改抛可读错误让调用方
      // 引导用户丢弃断点备份重跑
      if (!this.execution) {
        throw new Error("推断队列备份恢复失败，请丢弃断点备份后重跑");
      }
    } else {
      this.logger.log(`共 ${itemList.length.toLocaleString()} 个资料`);
      this.logger.log("搜索潜在资料");

      const ids = itemList.map((item) => item.id);
      const idsLength = ids.length;

      const idRanges = buildIdRanges(ids);
      if (!idRanges.length) {
        // 空区间（STEP 1 颗粒无收，如列表页全断供）→ 无可扫：上游在游标装配处砸
        // TypeError（idRanges[0].l 越界），改记 warn 原样返回调用方列表
        this.logger.warn("没有可探测的 ID 区间（已知列表为空），推断档跳过");
        return itemList;
      }

      // 全部挂在 preExecution 上：execute() 会把它们并入 execution，也一起进备份。
      // 偏离⑬：checkedRangeLength 初始化为首区间长度——上游初始 0 且只在换段分支
      // 累加，首区间长度从不入账 → 进度终值到不了 100%（探针实测 37.5%）；修后终区间
      // 恰走满 100%（探过的 ID 数仍会比已知多，口径注释见 getNextRequest）
      this.preExecution = {
        config: config,
        itemList: itemList,
        idRanges: idRanges,
        idsLength: idsLength,
        checkedRangeLength: idRanges[0].r - idRanges[0].l + 1,
      };

      // 从第一个区间的左端往左扫（dir = -1 表示扫描方向朝下）
      this.preExecution.dir = -1;
      this.preExecution.rangeIndex = 0;
      this.preExecution.currentID = this.preExecution.idRanges[this.preExecution.rangeIndex].l;
      // 队列初始只有一个槽位（滑动窗口），之后每次回收结果才补上下一个
      const firstRequest = this.getNextRequest();
      if (firstRequest) {
        this.queue = [firstRequest];
        await this.execute();
      }
    }

    this.logger.log("搜索潜在资料 完成");
    // 终止期不清尾备份：abort() 写的终断点是接跑凭据（偏离⑰）
    if (!this.aborted) this.backupManager.clear();
    // 清场后若走到这里仍无现场 = execute() 未启动（上一任务异常退出遗留忙态）——给
    // 可读错误而非裸 TypeError（上游同位置砸 execution!）。局部承接需显式放宽类型：
    // 开头的 `= undefined` 赋值会把属性窄化穿透到此处（函数调用不重置属性窄化），
    // 守卫后的收窄型是 never
    const execution = this.execution as RequestQueueExecution | undefined;
    if (!execution) {
      throw new Error("推断队列未能启动（上一任务异常退出遗留忙态），请刷新页面后重试");
    }
    // 捞到的资料是「追加」而不是「填坑」：它们在原列表中并不存在
    execution.itemList = execution.itemList.concat(this.results);
    return execution.itemList;
  }

  /**
   * 推进扫描游标并产出下一个请求——动态队列的全部「思考」都在这里。
   *
   * 单个空档的扫描过程：从已知区间 `l` 端往左探（连续命中才继续），落空立即掉头从 `r` 端
   * 往右探，右端也落空就换下一个区间。`idRanges` 的 `l` / `r` 是**会被就地收窄（其实是外扩）**
   * 的——探过的部分写回区间本身，所以「还剩多少没扫」这件事不需要额外字段。
   *
   * @param result 刚回收的结果；`value === null` 表示上一个 ID 判定为不需要（失效/不属于目标），
   *               此时 `forceSkip` 让本侧立即结束——掉头或换段，绝不向落空方向再探一步
   * @returns 下一个请求；返回 `null` 表示全部区间扫完
   */
  getNextRequest(result?: RequestResult): AppRequest | null {
    // 首次调用发生在 execute() 之前，此时只有 preExecution；续跑时则用恢复好的 execution
    const execution = this.execution || this.preExecution;
    if (!execution) return null;
    const rangeLength = execution.idRanges.length;
    // 从上次那个 ID 再走一格（上次那个已经扫过了）
    let nextID = execution.currentID + execution.dir;
    // 上一个 ID 判定为无效 → 本侧立即结束（无效 ID 常连续出现，同向逐个试探太贵）
    let forceSkip = result?.value === null;
    while (true) {
      if (execution.rangeIndex >= rangeLength) {
        return null;
      }
      // 往左探到头：已贴上前一个区间的右端（否则会重复扫到已知资料）、越过 ID 下界、或落空
      if (
        execution.dir === -1 &&
        ((execution.rangeIndex > 0 && nextID === execution.idRanges[execution.rangeIndex - 1].r) ||
          nextID < 1 ||
          forceSkip)
      ) {
        // 掉头向右：改从本区间的右端往外探
        execution.dir = 1;
        nextID = execution.idRanges[execution.rangeIndex].r + execution.dir;
        forceSkip = false;
        continue;
      }
      // 往右探到头：贴上后一个区间的左端、或落空
      if (
        execution.dir === 1 &&
        ((execution.rangeIndex < rangeLength - 1 &&
          nextID === execution.idRanges[execution.rangeIndex + 1].l) ||
          forceSkip)
      ) {
        // 本空档扫完，换下一个区间
        execution.rangeIndex++;
        if (execution.rangeIndex >= rangeLength) {
          return null;
        }
        const range = execution.idRanges[execution.rangeIndex];
        // 进度按「已扫过的 ID 数 / 已知 ID 总数」估算（探过的 ID 数往往比已知的多，仅作参考）
        execution.checkedRangeLength += range.r - range.l + 1;
        this.logger.log(
          `连续区间 [${range.l}, ${range.r}] - ${Utils.getPrecisionFormatter().format(
            (execution.checkedRangeLength / execution.idsLength) * 100,
          )}% 已完成`,
        );
        // 新区间仍从左端往左探
        execution.dir = -1;
        nextID = range.l + execution.dir;
        forceSkip = false;
        continue;
      }
      break;
    }
    // 外扩区间边界：探到的隐藏资料就此并入已知区间，进度即体现在 l / r 上
    if (execution.dir === -1) {
      execution.idRanges[execution.rangeIndex].l = nextID;
    } else {
      execution.idRanges[execution.rangeIndex].r = nextID;
    }
    execution.currentID = nextID;
    return {
      config: {
        // 只要基础信息就走资料页，要详细信息才进编辑页（编辑页更重，也更容易触发限流）
        url: execution.config.getall
          ? `${this.ctx.hostname}/item/edit/${execution.currentID}/`
          : `${this.ctx.hostname}/item/${execution.currentID}.html`,
        method: "GET",
        // 资料页手动拦截 301 判失效；编辑页在存在待审项时会重定向到 /item/edit/{id}-{redoId}/，
        // 需跟随重定向并在 onCallback 用 isItemEditFinalUrl 过滤失效页/登录页
        redirect: execution.config.getall ? "follow" : "manual",
      },
    };
  }
}

/**
 * 把已知 ID 压成连续区间（Lite 提纯：上游内联在 run() 里，算法逐行等价，抽成纯函数
 * 供 logic tests 直接测——末尾哨兵 `MAX_SAFE_INTEGER` 让最后一段也走「遇断点收尾」的
 * 同一条路径）。
 */
export function buildIdRanges(ids: number[]): { l: number; r: number }[] {
  const sorted = [...ids].sort((a, b) => a - b);
  const idsLength = sorted.length;
  if (!idsLength) return [];
  sorted.push(Number.MAX_SAFE_INTEGER);
  const ranges: { l: number; r: number }[] = [];
  let prev = sorted[0];
  let l = 0;
  for (let i = 1; i <= idsLength; i++) {
    // 仍连续 → 延长当前区间
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
      continue;
    }
    // 断了 → 收下 [sorted[l], sorted[i-1]]，从 i 重新开一段
    ranges.push({ l: sorted[l], r: sorted[i - 1] });
    prev = sorted[i];
    l = i;
  }
  return ranges;
}
