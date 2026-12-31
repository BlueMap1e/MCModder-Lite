/**
 * 爬取链「从模组导入」编排（上游 ItemJsonFrame.vue 的 performClassSearch /
 * getItemListByClassID / getItemListFromPage / getImageBlobByItemList /
 * appendImageDataToItemList 忠实移植，宿主面收窄——上游这些逻辑内联在组件里）。
 *
 * 流水线（详见 CRAWL-DESIGN-DRAFT §一）：
 * STEP 0 模组页总览（名称/条目数）→ STEP 1 资料列表按分支遍历（含 .more 大分类递归、
 * 合并/综合资料展开）→ STEP 1.5 去重 → STEP 2 推断档（可选，隐藏资料区间探测）→
 * STEP 3 getall（编辑页详查队列）/ geticon（图标批量下载）→ STEP 4 存盘。
 *
 * 有意偏离上游三处（§六.4，先修 + 记档）：
 * ① 综合父资料页抓取失败：上游 `return` 截断整趟遍历（后续物品静默全丢），这里记日志跳过；
 * ② geticon 档「已有双图标跳过」分支：上游 `continue` 不推进游标（真触发即死循环），
 *    这里补 i++；
 * ③ 存盘文件名过 getUniqueRegulatedFileName（上游裸 regulateFileName，时间戳粒度下
 *    碰撞概率极低，Lite 顺手防重）。
 *
 * ⑱ 站点拦截面（2026-12-01 真机）：站点对**无 Cookie** 的请求下发 HTTP 403「安全验证」
 * 算式页（该页仍是一份可解析文档，responseXML 非空）。上游式 `anonymous: true` 的两次
 * 读页面（STEP 0 模组页、综合父资料物品页）因此拿到验证页 → 解析不出条目 → 只剩一句
 * 「这里啥都木有...」，状态行/控制台零反馈。本文件两处改为登录态请求（与资料列表页、
 * 队列请求一致），并对拦截页显式抛错（{@link throwIfBlocked}）。
 */

import type { GmResponseEvent, GmXmlhttpRequestOption } from "$";
import { Utils } from "../Utils";
import { getUniqueRegulatedFileName } from "./JsonFrameData";
import { parseItemDocument, parseItemEditorDocument } from "./JsonFrameParse";
import { configBackupStore } from "./requestqueue/BackupManager";
import { DetailedItemListRequestQueue } from "./requestqueue/DetailedItemRequestQueue";
import { InferItemListRequestQueue } from "./requestqueue/InferRequestQueue";
import type { Logger, RequestQueueContext } from "./requestqueue/types";
import type { AppRepository } from "./repository/AppRepository";
import type { ConfigRepository } from "../config/ConfigRepository";

/** 爬取链的网络面：Lite 网络层 Mcmodder.web.createRequest + hostname */
export interface CrawlNetwork {
  createRequest(
    config: GmXmlhttpRequestOption<"text", unknown>,
    message?: string,
  ): Promise<GmResponseEvent<"text", unknown>>;
  hostname: string;
}

/** 爬取链依赖：网络面 + 设置仓（读爬取间隔/并发）+ JSON 仓储（STEP 4 存盘落点） */
export interface CrawlDeps {
  network: CrawlNetwork;
  configs: ConfigRepository;
  repo: AppRepository<Item>;
}

/** 从模组导入一次运行的结果（STEP 4 落盘信息） */
export interface ModImportOutcome {
  fileName: string;
  itemList: ItemList;
  /** 模组页标注的条目总数（STEP 0）；itemList.length 与它的差值 = 完备性核对点 */
  maxNumber: number;
}

export interface ModImportOptions {
  config: ItemJsonFrameConfig;
  logger: Logger;
  /** GUI 持有的详查队列实例（暂停按钮/断点备份对齐同一实例）；getall 档必传 */
  detailedQueue?: DetailedItemListRequestQueue;
  /** GUI 持有的推断队列实例（5c；勾选 infer 时必传） */
  inferQueue?: InferItemListRequestQueue;
  /** 队列阶段回调（推断/详查段的进出）：GUI 据此显隐暂停钮——STEP 0/1 与 geticon
   *  段无队列（短促/自有并发循环，无暂停钩子），钮在场即可真暂停（诚实 UI） */
  onQueuePhase?: (active: boolean) => void;
  /** 终止询问（偏离⑰）：GUI 的「终止」钮置位后，编排层在段边界/分支循环/图标循环
   *  就地收场——不落盘、队列侧的终断点备份保留供接跑 */
  shouldAbort?: () => boolean;
  /** 存盘防重的现有文件名表（GUI 的 selectionList） */
  existingFileNames: string[];
}

/** 组 RequestQueue 上下文：生产端解析钩子（jQuery 包装 + 页面解析器）在此落位 */
export function buildQueueContext(deps: CrawlDeps): RequestQueueContext {
  return {
    hostname: deps.network.hostname,
    // 队列请求不带 message（网络层日志走缺省通道）；编排行内请求各自带目的描述
    createRequest: (config) => deps.network.createRequest(config),
    parseItemResponse: (resp, wantDetail) => {
      if (!resp.responseXML) return null;
      const $doc = $(resp.responseXML);
      return wantDetail ? parseItemEditorDocument($doc) : parseItemDocument($doc);
    },
    sleep: (ms) => Utils.sleep(ms),
    now: () => Date.now(),
    schedule: (callback, ms) => setTimeout(callback, ms),
    backupStore: configBackupStore(deps.configs),
  };
}

/** 读爬取节奏设置（每键必有读者；实际派发节奏还被全局 minimumRequestInterval 托底） */
export function readCrawlPacing(configs: ConfigRepository) {
  return {
    minInterval: Math.max(configs.getSettings("crawlMinInterval") ?? 750, 500),
    maxConcurrent: configs.getSettings("crawlConcurrency") ?? 6,
  };
}

/**
 * 详查段耗时预估（2026-12-02 用户反馈：大型模组要干等很久，且不知道要等多久）。
 *
 * 详查是整条链里唯一「按资料条数线性膨胀」的段——一条资料一个编辑页请求，而发包又被
 * 硬性间隔卡住，所以耗时可估且必然发生，与其让用户盯着，不如先告诉他大概多久、可以
 * 切走。生效间隔取两层里的较大者：队列自己的 minInterval 与全局
 * `minimumRequestInterval`（{@link readCrawlPacing} 与 `WebFetchUtils.updateRequestTime`
 * 各卡一层，两层都是 500ms 地板）。
 *
 * 只报「详查」这一段的墙钟下限，不含响应耗时与推断段——宁可说少不说多。
 */
function logDetailedEta(logger: Logger, count: number, configs: ConfigRepository): void {
  if (count <= 0) return;
  const interval = Math.max(
    readCrawlPacing(configs).minInterval,
    Math.max(configs.getSettings("minimumRequestInterval") ?? 750, 500),
  );
  const totalSeconds = (count * interval) / 1000;
  let human: string;
  if (totalSeconds < 60) {
    human = "不到 1 分钟";
  } else if (totalSeconds < 3600) {
    human = `约 ${Math.round(totalSeconds / 60)} 分钟`;
  } else {
    let hours = Math.floor(totalSeconds / 3600);
    let minutes = Math.round((totalSeconds % 3600) / 60);
    if (minutes === 60) {
      hours += 1;
      minutes = 0;
    }
    human = `约 ${hours} 小时${minutes ? ` ${minutes} 分钟` : ""}`;
  }
  logger.log(
    `共 ${count.toLocaleString()} 条资料待逐条详查（完整数据档），按每 ${interval}ms 一个请求计，预计 ${human}；这段时间可以切走做别的，任务会自己跑完。`,
  );
}

/**
 * ⑯：断点备份归属校验（§十一同族防串号，2026-12-01 用户裁定同修）——备份内 itemList
 * 首项的 classID/itemType 与本次任务一致才允许续跑。STEP 1 产物恒带 classID/itemType
 * （getItemListFromPage 写入），任何真实备份的 itemList 非空（备份按频次落盘，此时
 * 列表早已入库）；不符（含 itemList 缺席的畸形/旧版备份）返回 false，由调用方丢弃。
 */
export function backupMatchesTask(data: unknown, config: ItemJsonFrameConfig): boolean {
  const first = (data as { itemList?: ItemList } | null)?.itemList?.[0];
  return !!first && first.classID === config.classID && (first.itemType || 1) === config.typeID;
}

/** 读备份里记录的任务归属（warn 文案用；畸形备份显示为 ?） */
function backupOwnerLabel(data: unknown): string {
  const first = (data as { itemList?: ItemList } | null)?.itemList?.[0];
  return first ? `${first.classID}（类型 ${first.itemType || 1}）` : "?";
}

/**
 * 站点拦截页识别（⑱，2026-12-01 真机）：403 / 429 / 503 与「安全验证」页一律抛出带
 * 处置指引的错误，交由 GUI 的失败通道（红状态行 + fatal 日志 + console）呈现——不识别时
 * STEP 0 只会把 maxNumber 解析成 0，日志一句「这里啥都木有...」就收场，控制台与状态行
 * 全静默。404 不在口径内：模组 ID 写错仍走既有的友好提示。
 */
function throwIfBlocked(status: number, $doc: JQuery | null, what: string, url: string): void {
  const blocked =
    status === 403 ||
    status === 429 ||
    status === 503 ||
    ($doc !== null && /安全验证/.test($doc.find("title").text()));
  if (!blocked) return;
  const state = status >= 400 ? `HTTP ${status}` : "「安全验证」页";
  throw new Error(
    `打开${what} 失败：站点返回 ${state}（安全验证或限流），未拿到资料页内容。` +
      `请在浏览器中直接打开 ${url} 完成验证，稍等片刻再重试；连续重试会延长拦截时间。`,
  );
}

/**
 * STEP 0：打开模组页取名称与指定 `typeID` 的条目总数（`.mold.mold-${typeID} .count` = "xxx (N 条)"）。
 * 返回 null = 打不开或无条目（调用方以 warn 收场）。
 */
async function fetchClassOverview(
  deps: CrawlDeps,
  classID: number,
  typeID: number,
  logger: Logger,
): Promise<{ className: string; classEname: string; maxNumber: number } | null> {
  logger.log(`打开模组页 ${classID}`);
  const url = Utils.getClassURL(classID);
  // ⑱：不带 anonymous——站点对无 Cookie 请求下发「安全验证」页（详见 {@link throwIfBlocked}）
  const resp = await deps.network.createRequest({
    url,
    method: "GET",
  });
  // 拦截判定先于「有没有文档」：403 页在部分管理器下 responseXML 为空，若先走常规解析
  // 就会退化成「打开模组页失败」+ 静默返回 null（同款静默失败）
  throwIfBlocked(
    resp.status,
    resp.responseXML ? $(resp.responseXML) : null,
    `模组页 ${classID}`,
    url,
  );
  if (!resp.responseXML) {
    logger.fatal(`打开模组页 ${classID} 失败`);
    return null;
  }
  logger.log(`打开模组页 ${classID} 完成`);
  const doc = $(resp.responseXML);
  const { className, classEname } = parseClassOverview(doc);
  const maxNumber = parseClassMaxNumber(doc, typeID);
  if (!maxNumber) return null;
  return { className, classEname, maxNumber };
}

/** 从模组页 DOM 提取指定资料类型的条目总数（`.mold.mold-${typeID} .count` = "xxx (N 条)"） */
export function parseClassMaxNumber(
  doc: { find: (selector: string) => { text: () => string } },
  typeID: number,
): number {
  return (
    Number.parseInt(
      doc.find(`.mold.mold-${typeID} .count`).text()?.split("(")[1]?.split("条)")[0] ?? "",
    ) || 0
  );
}

/** 模组页名称解析（上游 parseClassDocument 的取用面收窄：爬取链只要名称两个） */
function parseClassOverview($doc: JQuery): { className: string; classEname: string } {
  return {
    className: $doc.find(".class-title h3").text(),
    classEname: $doc.find(".class-title h4").text(),
  };
}

/**
 * STEP 1：按分支遍历资料列表页，收集全部已知物品基础信息。
 * 先抓 `/item/list/{classID}-{typeID}.html` 的分支条（`.item-list-branch-frame`），
 * 再逐分支展开；超大分类由 `.more` 链接递归展开；合并资料（`.skip`）记 jumpTo、
 * 综合父资料（`data-loop`）抓物品页展开子资料（上限 100，见上游原样警告）。
 */
async function getItemListByClass(
  deps: CrawlDeps,
  config: ItemJsonFrameConfig,
  logger: Logger,
  shouldAbort?: () => boolean,
): Promise<ItemList> {
  const classID = config.classID;
  const typeID = config.typeID;
  const branchList = [`${classID}-${typeID}`];
  const branchNameList: string[] = [];

  // 隐藏分类获取段在上游即注释搁置态（需编辑员后台权限，Lite 同样够不到），不移植
  const listUrl = `${deps.network.hostname}/item/list/${classID}-${typeID}.html`;
  const resp = await deps.network.createRequest(
    {
      url: listUrl,
      method: "GET",
    },
    "从资料列表获取分支",
  );
  throwIfBlocked(
    resp.status,
    resp.responseXML ? $(resp.responseXML) : null,
    `资料列表页 ${classID}-${typeID}`,
    listUrl,
  );
  if (!resp.responseXML) return [];
  const $doc = $(resp.responseXML);
  const doc = $doc.find(".item-list-branch-frame");
  if (doc.length) {
    // 偏离 ⑨（数据正确性）：分支名与分支 ID 就位配对——上游「a 收集分支 / a∪span
    // 收集名单」两扫错位（默认分支拿到第一个锚点分支的名、命名分支拿到 span 的
    // 「默认分支」）。现行分支名 = span 文本（站点词汇：当前分支为 span），锚点
    // 分支名 = 锚点自身文本，与 branchList = [现行, ...锚点] 一一对齐。
    branchNameList.push(doc.find("span").first().text().trim());
    doc.find("a").each((_, c) => {
      const href = (c as HTMLAnchorElement).href.split("/item/list/")[1]?.split(".html")[0];
      if (href) {
        branchList.push(href);
        branchNameList.push(c.textContent?.trim() ?? "");
      }
    });
  }

  const itemList: ItemList = [];
  // 偏离 ⑧（数据正确性）：合并/综合父资料旗标改为**全程累积名单 + 收尾一次性标记**——
  // 上游在每次 getItemListFromPage 结尾用调用局部的名单重刷整个累积列表，跨分支/跨
  // 递归互相抹旗（后处理的空名单会把先标好的父资料旗标全部冲掉）。名单贯穿递归，
  // 标记只发生一次。
  const marks = { jump: new Set<number>(), general: new Set<number>() };
  for (let i = 0; i < branchList.length; i++) {
    // 偏离⑰：分支边界响应终止（整段就地收场，后续段由编排层边界拦截）
    if (shouldAbort?.()) return itemList;
    logger.log(`展开分支 [${branchList[i]}] ${branchNameList[i] || "默认分支"}`);
    await getItemListFromPage(
      deps,
      `${deps.network.hostname}/item/list/${branchList[i]}.html`,
      itemList,
      branchNameList[i],
      config,
      logger,
      marks,
      shouldAbort,
    );
    logger.log(`展开分支 [${branchList[i]}] ${branchNameList[i] || "默认分支"} 完成`);
  }
  itemList.forEach((e) => {
    e.jumpParent = marks.jump.has(e.id);
    e.generalParent = marks.general.has(e.id);
  });
  return itemList;
}

/**
 * 单页资料列表解析（上游 getItemListFromPage 忠实移植，含 .more 递归与综合展开）。
 * 偏离 ①：综合父资料页抓取失败记日志跳过本条，绝不截断整趟遍历。
 * 偏离 ⑧：父资料旗标不再在本函数结尾就地重刷（上游局部名单抹旗 bug），跳转/综合
 * 目标 ID 累积进 marks 由调用方收尾一次性标记。
 */
async function getItemListFromPage(
  deps: CrawlDeps,
  url: string,
  itemList: ItemList,
  branchName: string,
  config: ItemJsonFrameConfig,
  logger: Logger,
  marks: { jump: Set<number>; general: Set<number> },
  shouldAbort?: () => boolean,
): Promise<void> {
  let repeatedData: Item | undefined;
  if (shouldAbort?.()) return;
  const resp = await deps.network.createRequest({ url: url, method: "GET" }, "从资料列表获取资料");
  throwIfBlocked(resp.status, resp.responseXML ? $(resp.responseXML) : null, "资料列表页", url);
  if (!resp.responseXML) return;
  const doc = $(resp.responseXML);
  const table = doc.find(".item-list-table");
  let s: JQuery;
  for (const _c of table.find(".item-list-type-right li").toArray()) {
    if (shouldAbort?.()) return;
    let c = $(_c);
    const itemID = Utils.abstractIDFromURL(c.find("a").last().attr("href") ?? "", "item");

    // 递归处理超大分类的情况
    if (c.find(".more").length) {
      const categoryURL = c.find(".more").prop("href") as string;
      const categoryID = Number(
        categoryURL.split(`${config.classID}-${config.typeID}-`)[1].slice(0, -5),
      );
      logger.log(`展开分类 ${categoryID}`);
      await getItemListFromPage(
        deps,
        categoryURL,
        itemList,
        branchName,
        config,
        logger,
        marks,
        shouldAbort,
      );
      logger.log(`展开分类 ${categoryID} 完成`);
    }

    // 处理普通资料
    if (!itemID || isNaN(Number(itemID))) continue;
    if ((repeatedData = itemList.filter((e) => e.id === itemID)[0])) {
      mergeRepeatedItemBranch(repeatedData, branchName);
      continue;
    }
    c = c.find("a").last();
    const categoryArray = c
      .parents(".item-list-type-right")
      .prev()
      .toArray()
      .reverse()
      .map((a) => a.textContent);

    const item: Item = {
      id: itemID,
      classID: config.classID,
      smallIcon: "",
      largeIcon: "",
      name: c.text(),
      englishName: c.attr("data-en"),
      creativeTabName: categoryArray.length ? categoryArray.join(":") : "",
      branch: branchName,
    };
    item.itemType = config.typeID;
    logger.success(`[${item.id}] ${Utils.getItemFullName(item.name, item.englishName)}`);

    // 处理合并资料
    s = c.parents(".skip");
    if (s.length) {
      item.jumpTo = Utils.abstractIDFromURL(s.prev().find("a").last().attr("href") ?? "", "item");
      if (item.jumpTo !== undefined) marks.jump.add(item.jumpTo);
    }

    // 处理综合资料
    const dataLoop = c.attr("data-loop");
    if (dataLoop) {
      marks.general.add(item.id);
      // 偏离 ①：抓取失败（传输层 rejection 或无响应文档）记日志跳过本条、遍历继续——
      // 上游两路都裸奔（rejection 炸穿整趟遍历 / !responseXML 时 return 截断整趟遍历）
      let generalResp: GmResponseEvent<"text", unknown>;
      const generalUrl = Utils.getItemURL(item.id);
      try {
        // ⑱：不带 anonymous——与其它读页面一致走登录态，避免拿到「安全验证」页
        generalResp = await deps.network.createRequest(
          {
            url: generalUrl,
            method: "GET",
          },
          "获取综合子资料列表",
        );
      } catch (error) {
        logger.error(`展开综合父资料 ${item.id} 失败，跳过该资料的子资料展开`);
        console.error(error);
        itemList.push(item);
        continue;
      }
      throwIfBlocked(
        generalResp.status,
        generalResp.responseXML ? $(generalResp.responseXML) : null,
        `物品页 ${item.id}`,
        generalUrl,
      );
      if (!generalResp.responseXML) {
        logger.error(`展开综合父资料 ${item.id} 失败，跳过该资料的子资料展开`);
        itemList.push(item);
        continue;
      }
      const generalDoc = $(generalResp.responseXML);

      // 展开综合父资料
      logger.log(`${item.id} 是综合父资料，展开此物品页`);
      item.generalNum = Number(
        generalDoc.find(".item-skip-list legend").text().split("共有 ")[1]?.split(" 个")[0],
      );
      if (item.generalNum === 100) {
        logger.warn("综合子资料达到上限 (100)，可能无法访问部分子资料");
      }
      for (const _b of generalDoc.find(".item-skip-list ul a").toArray()) {
        const b = $(_b);
        const nameNode = generalDoc.find(`.name[data-id=${b.attr("data-for")}]`);
        const childID = Utils.abstractIDFromURL(
          nameNode.next().find("a").first().attr("href") ?? "",
          "item",
        );
        // 偏离 ⑥（数据质量）：无 data-for 的锚点（如子资料跳转链接）与解析不出 ID 的
        // 条目不再落行——上游会推入 id 0/NaN 的垃圾行污染数据（STEP 1.5 去重后仍残留一条）
        if (!childID || isNaN(childID)) continue;
        const generalData: Item = {
          id: childID,
          itemType: config.typeID,
          smallIcon: "",
          largeIcon: "",
          name: b.text(),
          englishName: nameNode
            .text()
            .split(b.text() + " (")[1]
            ?.split(")")[0],
          creativeTabName: item.creativeTabName,
          generalTo: item.id,
          branch: branchName,
          classID: config.classID,
        };
        itemList.push(generalData);
        logger.success(
          `[${generalData.id}] ${Utils.getItemFullName(generalData.name, generalData.englishName)}`,
        );
      }
      logger.log(`展开物品 ${item.id} 完成`);
    }

    itemList.push(item);
  }
  // 父资料旗标由调用方按全程累积名单统一标记（偏离 ⑧）——此处不再就地重刷
}

/** 合并同一物品跨分支出现时的分支名（过滤空串并用英文逗号拼接，避免前导逗号或重复） */
export function mergeRepeatedItemBranch(existing: Item, branchName: string): void {
  if (!branchName) return;
  const branches = existing.branch ? existing.branch.split(",").filter(Boolean) : [];
  if (!branches.includes(branchName)) {
    branches.push(branchName);
    existing.branch = branches.join(",");
  }
}

/**
 * STEP 3 geticon 档：32x + 128x 图标批量下载（原生 fetch 直连静态资源，不经全局限速
 * 门——上游同款语义），转 Base64 填回列表。偏离 ②：已有双图标的项跳过时推进游标。
 */
async function appendImageDataToItemList(
  itemList: ItemList,
  logger: Logger,
  maxConcurrent = 6,
  shouldAbort?: () => boolean,
): Promise<ItemList> {
  const blobs32x = await getImageBlobByItemList(itemList, 32, logger, maxConcurrent, shouldAbort);
  const blobs128x = await getImageBlobByItemList(itemList, 128, logger, maxConcurrent, shouldAbort);
  for (let i = 0; i < itemList.length; i++) {
    if (blobs32x[i]) itemList[i].smallIcon = await Utils.blob2Base64(blobs32x[i]);
    if (blobs128x[i]) itemList[i].largeIcon = await Utils.blob2Base64(blobs128x[i]);
  }
  return itemList;
}

/** 按指定宽度并发下载条目列表的图标 Blob；导出供逻辑单测直接覆盖并发游标 */
export async function getImageBlobByItemList(
  itemList: ItemList,
  width: 32 | 128,
  logger: Logger,
  maxConcurrent = 6,
  shouldAbort?: () => boolean,
): Promise<Blob[]> {
  const concurrency = Math.max(1, Math.floor(maxConcurrent) || 1);
  const results: Blob[] = new Array(itemList.length);
  const running = new Set<Promise<void>>();
  let i = 0;
  while (i < itemList.length) {
    // 偏离⑰：图标循环响应终止（在飞收完即止，缺图标项留空）
    if (shouldAbort?.()) break;
    // 偏离 ②：跳过时推进游标（上游 continue 不推进，真触发即死循环；正常流程图标恒空、不进此支）
    if (itemList[i].smallIcon && itemList[i].largeIcon) {
      results[i] = null as unknown as Blob;
      i++;
      continue;
    }
    if (running.size < concurrency) {
      const index = i++;
      const promise = fetch(Utils.getImageURLByItemID(itemList[index].id, width), {
        redirect: "manual",
      })
        .then((resp) => resp.blob())
        .then((blob) => {
          if (blob.size) {
            results[index] = blob;
            logger.log(`获取 ${itemList[index].id}-${width}x 图标 完成`);
          } else {
            results[index] = null as unknown as Blob;
            logger.log(`${itemList[index].id} 没有图标`);
          }
        })
        .catch((err) => {
          if (err instanceof TypeError) logger.error("网络连接失败");
          else {
            logger.error("未知错误");
            console.error(err);
          }
          results[index] = null as unknown as Blob;
        })
        .finally(() => {
          running.delete(promise);
        });
      running.add(promise);
    } else {
      await Promise.race(running);
    }
  }
  await Promise.all(running);
  return results;
}

/**
 * 「从模组导入」整趟编排（上游 performClassSearch 忠实移植；STEP 2 推断档 5c 落位）。
 * 返回 null = 模组页无条目或打开失败（状态行已有 warn/fatal，调用方不再重复报错）；
 * 站点拦截（403/429/503 或「安全验证」页）则抛错，由调用方走失败通道（⑱）。
 */
export async function runModImport(
  deps: CrawlDeps,
  opts: ModImportOptions,
): Promise<ModImportOutcome | null> {
  const { config, logger } = opts;
  const shouldAbort = opts.shouldAbort;
  const abortNotice = () =>
    logger.warn("任务已终止（用户中止）：未保存文件；已有断点备份保留，同模组同档执行可接跑。");
  // STEP 0: 前置数据收集
  const overview = await fetchClassOverview(deps, config.classID, config.typeID, logger);
  if (!overview) {
    logger.warn("未获取到该模组概览，请检查模组 ID 或网络连接。");
    return null;
  }

  if (shouldAbort?.()) {
    abortNotice();
    return null;
  }

  let itemList: ItemList = [];

  const detailedQueue = opts.detailedQueue;
  if (config.getall && !detailedQueue) {
    throw new Error("getall 档需要详查队列实例（GUI 未注入）");
  }
  const inferQueue = opts.inferQueue;
  if (config.infer && !inferQueue) {
    throw new Error("infer 档需要推断队列实例（GUI 未注入）");
  }

  // ⑯（备份归属校验，§十一同族防串号）：与本次任务不符的遗留备份就地丢弃、绝不续跑
  // ——上游门控只看 hasBackup，换模组接跑 = 备份内容（旧模组）+ 新模组命名，与主 bug
  // 同症状的备份路径形态。校验先行，后续 hasBackup 读到的都是归属相符的备份。
  if (inferQueue?.backupManager.hasBackup()) {
    const data = inferQueue.backupManager.restore();
    if (!backupMatchesTask(data, config)) {
      logger.warn(
        `检测到模组 ${backupOwnerLabel(data)} 的推断断点备份，与本次模组 ${config.classID}（类型 ${config.typeID}）不符，已丢弃该备份并按新任务执行。`,
      );
      inferQueue.backupManager.clear();
    }
  }
  if (detailedQueue?.backupManager.hasBackup()) {
    const data = detailedQueue.backupManager.restore();
    if (!backupMatchesTask(data, config)) {
      logger.warn(
        `检测到模组 ${backupOwnerLabel(data)} 的详查断点备份，与本次模组 ${config.classID}（类型 ${config.typeID}）不符，已丢弃该备份并按新任务执行。`,
      );
      detailedQueue.backupManager.clear();
    }
  }

  const detailedBackup = detailedQueue ? detailedQueue.backupManager.hasBackup() : false;
  const inferBackup = inferQueue ? inferQueue.backupManager.hasBackup() : false;
  // ⑯ 门控：STEP 1 只在「备份将被本次任务实际消费」时跳过——上游只看 hasBackup，
  // 同模组但未勾对应档也跳列表重抓，产出空文件。resume = 对应档勾选 + 相符备份在案。
  const inferResume = config.infer && inferBackup;
  const detailedResume = config.getall && detailedBackup;
  // STEP 1: 初步获取所有物品的基础信息（上游语义：推断/详查任一断点在案即跳过重抓——
  // 续跑的 itemList 整份挂在备份现场里，与本次传入值无关）
  if (!inferResume && !detailedResume) {
    itemList = await getItemListByClass(deps, config, logger, shouldAbort);
    // STEP 1.5: 似乎仍然会出现重复 ID 资料，在这加个去重
    itemList = [...new Map(itemList.map((item) => [item.id, item])).values()];
  }
  if (shouldAbort?.()) {
    abortNotice();
    return null;
  }

  // STEP 2 (可选): 推断档（InferItemListRequestQueue，区间双向交替探隐藏资料）。
  // 详查断点将被消费时整段跳过（详查备份的 itemList 已含推断结果，重扫既重复又会把
  // 未知态混进续跑现场）；推断断点将被消费时走队列的备份续跑路径。
  if (!detailedResume && config.infer) {
    opts.onQueuePhase?.(true);
    try {
      itemList = await inferQueue!.run(itemList, config);
    } finally {
      opts.onQueuePhase?.(false);
    }
  }

  if (shouldAbort?.()) {
    abortNotice();
    return null;
  }

  // STEP 3 (可选): 编辑页详查 / 图标下载
  if (config.getall) {
    // 诚实预期管理（2026-12-02 用户反馈：大型模组要等很久且不知道要等多久，只能干等）
    // 详查档是整条链里唯一按「资料条数」线性膨胀的段，节奏又有硬性发包间隔，因此可估。
    // 接跑时不估：剩余条数挂在备份现场里，队列自己会打「共 N 个资料」。
    if (!detailedResume) logDetailedEta(logger, itemList.length, deps.configs);
    opts.onQueuePhase?.(true);
    try {
      itemList = await detailedQueue!.run(itemList);
    } finally {
      opts.onQueuePhase?.(false);
    }
  } else if (config.geticon) {
    itemList = await appendImageDataToItemList(
      itemList,
      logger,
      readCrawlPacing(deps.configs).maxConcurrent,
      shouldAbort,
    );
  }
  if (shouldAbort?.()) {
    abortNotice();
    return null;
  }

  // STEP 4: 保存结果，任务结束
  const rawName = `${config.classID}-${overview.className}-${overview.classEname}-${config.typeID}-${new Date().toLocaleString()}-${itemList.length}-Original.json`;
  const fileName = getUniqueRegulatedFileName(rawName, opts.existingFileNames);
  logger.success(
    `成功加载全部 ${overview.maxNumber.toLocaleString()} 中的 ${itemList.length.toLocaleString()} 个物品资料，并保存于 ${fileName}。`,
  );
  await deps.repo.createFile(fileName);
  await deps.repo.write(fileName, itemList);
  return { fileName, itemList, maxNumber: overview.maxNumber };
}
