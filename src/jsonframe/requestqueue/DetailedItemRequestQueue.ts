import type { GmResponseEvent } from "$";
import { Utils } from "../../Utils";
import { isItemEditFinalUrl, RequestQueue } from "./RequestQueue";
import type { Logger, RequestQueueContext } from "./types";

/**
 * 抓取「物品编辑页」的详细信息——即 JSON 框架 STEP 3。
 * （上游 src/requestqueue/DetailedItemRequestQueue.ts 忠实移植；解析走 ctx.parseItemResponse。）
 *
 * 与 {@link InferItemListRequestQueue}（STEP 2，往外拓展找隐藏资料）相反，这一步是**向内**的：
 * 输入一份已知 ID 的 `itemList`，逐个访问 `/item/edit/{id}/` 把编辑页里的完整资料解析出来，
 * 回填到 `itemList` 的对应下标上。
 *
 * 因为每个 ID 已知、要访问哪个 URL 一开始就能列全，所以是标准的静态队列（并发 6、间隔 750ms），
 * 直接用基类的循环即可。断点续传也由基类兜住：中断时 `execution`（含整个 `itemList`）被备份，
 * 下次运行直接接着跑，**不需要重新从 STEP 1 抓一遍**。
 */
export class DetailedItemListRequestQueue extends RequestQueue {
  /**
   * @param ctx 宿主上下文
   * @param id 队列标识，决定备份的存储键（与上游同构：详查与手动同步各一份实例，互不干扰）
   * @param maxConcurrent 最大并发数
   * @param minInterval 单个请求派发前的最小等待（ms）
   * @param logger 进度输出目标
   */
  constructor(
    ctx: RequestQueueContext,
    id: string,
    maxConcurrent = 6,
    minInterval = 750,
    logger?: Logger,
  ) {
    super(ctx, id, maxConcurrent, minInterval, logger);
  }

  /** 解析编辑页文档得到完整 `Item`，并每 50 个打印一次百分比进度 */
  protected override onCallback(
    resp: GmResponseEvent<"text", unknown>,
    index: number,
    requestQueue: RequestList,
  ) {
    if (!resp.responseXML || !isItemEditFinalUrl(resp.finalUrl, this.ctx.hostname)) return;
    const data = this.ctx.parseItemResponse(resp, true);
    this.logger.log(`${data?.id} 信息读取完成`);

    const completed = index + 1;
    // 用下标当进度：静态队列的结果按 `queue` 下标对齐，且下标大体按派发顺序递增
    if (completed % 50 === 0) {
      const total = requestQueue.length;
      this.logger.success(
        `${completed.toLocaleString()}/${total.toLocaleString()} 已完成 (${Utils.getPrecisionFormatter().format((completed / total) * 100)}%)`,
      );
    }

    return data;
  }

  /**
   * 抓取整份 `itemList` 的详细信息。
   *
   * 两条路径：存在备份 → 基类 `executeBackup` 从断点续跑（此时 `itemList` 直接取自
   * 备份里的现场）；否则按 `itemList` 的长度**打洞**出一份等长的 `requestList`——
   * 跳过的那几项留作空洞，基类会跳过它们并在对齐的结果数组里留空位（见基类 `execute` 中的
   * `hasOwnProperty` 判断）。
   *
   * @param itemList 待补全的资料列表；会**就地**被返回对象合并修改
   * @returns 补全后的 `itemList`
   */
  async run(itemList: ItemList) {
    // 其实就是 STEP 3
    // 偏离⑮同族加固（推断档跨任务串号 bug 的详查面，见 InferRequestQueue.run 注）：
    // 清掉上一任务的活现场——详查的 fresh 路径 execute() 会整体重建 execution（无推断
    // 档「读旧现场」的读取点），但异常退出遗留的忙态/旧结果仍可能让尾部合并吃旧数据；
    // 清场 + 守卫让它和推断档一样「要么干净跑、要么响亮报错」。偏离⑰：终止标记同属
    // 任务边界，一并重置。
    this.execution = undefined;
    this.results = undefined;
    this.aborted = false;
    if (this.backupManager.hasBackup()) {
      // 续跑：`execution.itemList` 来自备份，与调用方传进来的这份未必是同一批数据
      await this.executeBackup();
      // 备份损坏恢复失败：executeBackup 已报错并早退，现场未建——别再走底部合并砸
      // 裸 TypeError，改抛可读错误引导用户丢弃断点备份重跑（与推断档同款）
      if (!this.execution) {
        throw new Error("详查队列备份恢复失败，请丢弃断点备份后重跑");
      }
    } else {
      const itemListLength = itemList.length;
      if (!itemListLength) {
        // 空列表兜底（上游同病）：execute() 对空队列直接拒绝启动、execution 不建，
        // 走到底部的 execution!.itemList 合并会砸裸 TypeError（如推断断点在案跳过
        // STEP 1 后未勾推断续跑的场景）。记 warn 原样返回，任务继续走 STEP 3/4。
        this.logger.warn("列表为空，没有可详查的资料");
        return itemList;
      }
      // 先按 itemList 的长度开好等长的洞，跳过的项留空——下标必须保持一一对应
      const requestList = new Array(itemListLength);
      this.logger.log(`共 ${itemListLength.toLocaleString()} 个资料`);
      this.logger.log("获取资料详细信息");
      for (let i = 0; i < itemListLength; i++) {
        if (!itemList[i].id) {
          this.logger.log(`百科内资料 ID 为空，跳过`);
          continue;
        }
        if (itemList[i].registerName) {
          // 以注册名的存在与否作为资料是否已有详细信息的判断基准
          this.logger.log(`${itemList[i].id} 已有注册名，跳过`);
          continue;
        }
        requestList[i] = {
          config: {
            url: `${this.ctx.hostname}/item/edit/${itemList[i].id}/`,
            method: "GET",
            // 跟随待审项占用的重定向（/item/edit/{id}/ → /item/edit/{id}-{redoId}/），
            // 失效/无权限跳转到非编辑页时由 onCallback 的 isItemEditFinalUrl 拦截
            redirect: "follow",
          },
        };
      }
      this.setQueue(requestList);
      // itemList 挂到现场上：它既是备份的一部分（中断后据此还原），也是结果的落点
      this.preExecution = {
        itemList: itemList,
      };
      await this.execute();
    }

    // 按下标合并回原对象：队列下标与 itemList 下标一一对应（空洞除外，其结果槽也是空的）。
    // 上游用 for-in 天然跳过空洞槽位；这里显式判空等价改写（no-for-in-array）。
    const requestResults = this.getResult();
    for (let i = 0; i < (requestResults?.length ?? 0); i++) {
      const parsed = requestResults?.[i];
      if (parsed === undefined) continue;
      this.execution!.itemList[i] = Object.assign(this.execution!.itemList[i], parsed);
    }
    this.logger.log("获取资料详细信息 完成");
    // 终止期不清尾备份：abort() 写的终断点是接跑凭据（偏离⑰）
    if (!this.aborted) this.backupManager.clear();
    return this.execution!.itemList;
  }
}
