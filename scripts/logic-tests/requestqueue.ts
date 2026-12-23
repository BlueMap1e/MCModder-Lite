/**
 * RequestQueue 族逻辑测试（第 5 步 5a「队列调度等效」的行为探针，2026-11-30）。
 *
 * 被测对象 = src/jsonframe/requestqueue/（自上游 81d9885 忠实移植的队列家族）：
 * 基类调度循环（并发上限 / 派发节奏 / 暂停恢复——偏离⑩语义：暂停阻塞收账不烧
 * progress / 空洞跳过 / 备份频次 / 断点续跑 / 429·断网 30 倍退避 / 非目标态码弃单）、
 * 动态队列滑动窗口与结果追加、推断档区间压缩与双向交替游标（forceSkip 掉头 / 区间
 * 外扩 / 边界碰撞 / 下界）、推断档暂停端到端（数据丢失回归）与空列表早退、详查档
 * 打洞与按下标合并（含空列表早退）、限流信号分类遥测（A 段）、BackupManager 读写面。
 *
 * 计时全部走手动时钟（Clock），发包走脚本化假通道（FakeWeb，可挂起可出牌）——上游
 * 默认间隔 750ms 在测试里压到毫秒级不损失语义；解析钩子按 finalUrl 出罐头资料（生产
 * 钩子 5b 落位，DOM 面不在本卷）。
 *
 * 运行 `npx tsx --tsconfig tsconfig.test.json scripts/logic-tests/requestqueue.ts`。
 */

import { backupMatchesTask } from "../../src/jsonframe/crawl.ts";
import { BackupManager } from "../../src/jsonframe/requestqueue/BackupManager.ts";
import { DetailedItemListRequestQueue } from "../../src/jsonframe/requestqueue/DetailedItemRequestQueue.ts";
import {
  InferItemListRequestQueue,
  buildIdRanges,
} from "../../src/jsonframe/requestqueue/InferRequestQueue.ts";
import { isItemEditFinalUrl, RequestQueue } from "../../src/jsonframe/requestqueue/RequestQueue.ts";
import {
  classifyThrottleSignal,
  STALL_THRESHOLD_MS,
} from "../../src/jsonframe/requestqueue/throttle.ts";
import type {
  BackupStore,
  Logger,
  RequestQueueContext,
} from "../../src/jsonframe/requestqueue/types.ts";
import type { GmResponseEvent } from "$";

let passed = 0;
function ok(cond: unknown, name: string, detail = ""): asserts cond {
  if (!cond) throw new Error(`FAIL ${name}${detail ? " —— " + detail : ""}`);
  passed++;
  console.log(`  PASS ${name}`);
}

// ── 测试基建 ──────────────────────────────────────────────────────────────────

const HOST = "https://www.mcmod.cn";

/** 手动时钟：schedule/sleep 登记到期时刻，advance 按到期顺序推进并等微任务落定 */
class Clock {
  now = 0;
  private timers: { at: number; fn: () => void }[] = [];
  private sleepers: { at: number; resolve: () => void }[] = [];

  schedule = (fn: () => void, ms: number) => {
    this.timers.push({ at: this.now + ms, fn });
  };

  sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      this.sleepers.push({ at: this.now + ms, resolve });
    });

  async advance(ms: number) {
    const target = this.now + ms;
    while (true) {
      const dueTimers = this.timers.filter((t) => t.at <= target).sort((a, b) => a.at - b.at);
      const dueSleeps = this.sleepers.filter((s) => s.at <= target).sort((a, b) => a.at - b.at);
      const next = Math.min(dueTimers[0]?.at ?? Infinity, dueSleeps[0]?.at ?? Infinity);
      if (next === Infinity) break;
      this.now = next;
      const timer = this.timers.find((t) => t.at === next);
      if (timer) {
        this.timers.splice(this.timers.indexOf(timer), 1);
        timer.fn();
      }
      const sleeper = this.sleepers.find((s) => s.at === next);
      if (sleeper) {
        this.sleepers.splice(this.sleepers.indexOf(sleeper), 1);
        sleeper.resolve();
      }
      // 让被唤醒回调链上的微任务（.then / await）全部落定后再看下一个到期点
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    this.now = target;
  }
}

/** 出牌规格：缺省 = 200 + 可解析文档；hold = 挂起不回（等 releaseAll）；reject = 断网类 */
interface Spec {
  status?: number;
  noXml?: boolean;
  reject?: Error;
  hold?: boolean;
  finalUrl?: string;
}

/** 脚本化发包通道：按 URL 出牌，记录每次派发的时刻与 URL */
class FakeWeb {
  calls: { url: string; at: number }[] = [];
  private specs = new Map<string, Spec[]>();
  private held: { url: string; resolve: (r: GmResponseEvent<"text", unknown>) => void }[] = [];

  constructor(private clock: Clock) {}

  /** 登记 URL 的出牌序列（逐次消费，消费尽后走缺省 200） */
  on(url: string, specs: Spec[]) {
    this.specs.set(url, [...specs]);
  }

  createRequest = (config: { url?: string }): Promise<GmResponseEvent<"text", unknown>> => {
    const url = config.url as string;
    this.calls.push({ url, at: this.clock.now });
    const spec = this.specs.get(url)?.shift();
    if (spec?.reject) return Promise.reject(spec.reject);
    const response = this.buildResponse(url, spec);
    if (spec?.hold) {
      return new Promise((resolve) => {
        this.held.push({ url, resolve });
      });
    }
    return Promise.resolve(response);
  };

  /** 放行全部挂起中的请求（以缺省 200 回应） */
  releaseAll() {
    const all = this.held.splice(0);
    for (const h of all) h.resolve(this.buildResponse(h.url, undefined));
  }

  response(url: string) {
    return this.calls.filter((c) => c.url === url).length;
  }

  private buildResponse(url: string, spec?: Spec): GmResponseEvent<"text", unknown> {
    // finalUrl 携带 URL：解析钩子据此抠物品 ID（生产形态里 ID 嵌在文档 DOM 中）
    return {
      status: spec?.status ?? 200,
      statusText: spec?.status ? "X" : "OK",
      readyState: 4,
      response: "",
      responseText: spec?.status === 200 ? "<html></html>" : "",
      responseXML: spec?.noXml ? null : ({} as Document),
      responseHeaders: "",
      finalUrl: spec?.finalUrl ?? url,
      context: undefined,
    };
  }
}

/** 罐头解析钩子：按 finalUrl 抠 ID；`foreign` 集合里的出「非目标模组」形态 */
function fakeParse(foreign: Set<number> = new Set()) {
  return (resp: GmResponseEvent<"text", unknown>): Partial<Item> | null => {
    const m = resp.finalUrl.match(/\/item\/(?:edit\/)?(\d+)/);
    if (!m) return null;
    const id = Number(m[1]);
    if (foreign.has(id)) return { id, classID: 999, itemType: 1, name: `异物${id}` };
    return { id, classID: 320, itemType: 1, name: `物品${id}`, englishName: `Item${id}` };
  };
}

/** 组一个上下文（备份走内存 Map，时钟/发包可注入） */
function makeCtx(clock: Clock, web: FakeWeb, foreign?: Set<number>) {
  const store = new Map<string, unknown>();
  const backupStore: BackupStore = {
    get: (id) => store.get(id),
    set: (id, value) => store.set(id, value),
  };
  const ctx: RequestQueueContext = {
    hostname: HOST,
    createRequest: web.createRequest as RequestQueueContext["createRequest"],
    parseItemResponse: fakeParse(foreign),
    sleep: clock.sleep,
    now: () => clock.now,
    schedule: clock.schedule,
    backupStore,
  };
  return { ctx, store };
}

/** 驱动一轮 run 到落定：小步推时钟直至承诺兑现（时钟即真实时间源），返回承诺原值 */
async function driveUntil<T>(p: Promise<T>, clock: Clock, maxTicks = 200): Promise<T> {
  let done = false;
  void p.then(
    () => {
      done = true;
    },
    () => {
      done = true;
    },
  );
  for (let i = 0; i < maxTicks && !done; i++) {
    await clock.advance(10);
  }
  return await p;
}

/** 推断档实例工厂：ranges + 起始游标挂 preExecution（不经网络直测游标） */
function makeInfer(
  ctx: RequestQueueContext,
  id: string,
  ranges: { l: number; r: number }[],
  opts: { getall?: boolean } = {},
) {
  const infer = new InferItemListRequestQueue(ctx, id);
  infer.preExecution = {
    config: {
      classID: 320,
      typeID: 1,
      infer: true,
      getall: opts.getall ?? false,
      geticon: false,
    },
    itemList: [],
    idRanges: ranges.map((r) => ({ ...r })),
    idsLength: 6,
    checkedRangeLength: 0,
    dir: -1,
    rangeIndex: 0,
    currentID: ranges[0].l,
  };
  return infer;
}

const hit = (id: number): RequestResult => ({
  index: 0,
  success: true,
  value: { id, classID: 320, itemType: 1 },
});
const miss: RequestResult = { index: 0, success: true, value: null };

// ── §1 区间压缩（buildIdRanges）───────────────────────────────────────────────
{
  console.log("§1 区间压缩");
  ok(
    JSON.stringify(buildIdRanges([5, 6, 7])) === JSON.stringify([{ l: 5, r: 7 }]),
    "单一连续段收成一个区间",
  );
  ok(
    JSON.stringify(buildIdRanges([10, 11, 20, 21, 22, 30])) ===
      JSON.stringify([
        { l: 10, r: 11 },
        { l: 20, r: 22 },
        { l: 30, r: 30 },
      ]),
    "多段断裂收成多区间（含单点区间）",
  );
  ok(
    JSON.stringify(buildIdRanges([3, 1, 2])) === JSON.stringify([{ l: 1, r: 3 }]),
    "乱序输入先排序再压区间",
  );
  ok(buildIdRanges([]).length === 0, "空列表零区间");
  ok(
    JSON.stringify(buildIdRanges([100])) === JSON.stringify([{ l: 100, r: 100 }]),
    "孤立单点收成单点区间",
  );
  ok(
    JSON.stringify(buildIdRanges([2, 4])) ===
      JSON.stringify([
        { l: 2, r: 2 },
        { l: 4, r: 4 },
      ]),
    "缺口 1 也算断裂",
  );
}

// ── §2 推断档游标（getNextRequest 单元驱动，不经网络）────────────────────────
{
  console.log("§2 推断档游标");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx } = makeCtx(clock, web);
  const infer = makeInfer(ctx, "inferCursor", [
    { l: 10, r: 12 },
    { l: 20, r: 22 },
  ]);
  const step = (r?: RequestResult) =>
    infer.getNextRequest(r)?.config.url?.replace(`${HOST}/item/`, "") ?? "null";

  // 八步全序列：已知 [{10,12},{20,22}]、隐藏 {9,13,14}
  const firstUrl = step();
  ok(firstUrl === "9.html", "① 首探第一区间左端外 1", firstUrl);
  ok(step(hit(9)) === "8.html", "② 命中后同向继续左探（区间左界外扩）");
  ok(step(miss) === "13.html", "③ 左落空立刻掉头右端外 1——绝不向落空方向再探一步");
  ok(step(hit(13)) === "14.html", "④ 右端命中后继续右探（区间右界外扩）");
  ok(step(hit(14)) === "15.html", "⑤ 连续命中继续右探");
  ok(step(miss) === "19.html", "⑥ 右落空弃段 → 下一区间左端外 1（gap 宽度无关性）");
  ok(step(miss) === "23.html", "⑦ 新区间左落空 → 掉头右端外 1");
  ok(step(miss) === "null", "⑧ 右落空后无区间可进 → null（搜索结束）");
  ok(infer.preExecution!.idRanges[0].l === 8, "左界外扩落盘（9、8 已并入已知区间）");
  ok(infer.preExecution!.idRanges[0].r === 15, "右界外扩落盘（13、14、15 位并入）");
}
{
  // 边界：下界 / 左端碰撞 / 左探无碰撞 / 右端碰撞换段 / getall URL 形态
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx } = makeCtx(clock, web);

  // 下界：currentID=1、dir=-1 → nextID=0 触下界 → 不探 0，掉头右端外 1
  const lower = makeInfer(ctx, "inferLower", [{ l: 1, r: 3 }]);
  const lowerUrl = lower.getNextRequest()?.config.url;
  ok(lowerUrl === `${HOST}/item/4.html`, "下界 0 不发包，直接掉头右端外 1", lowerUrl);

  // 左端碰撞：currentID=13、dir=-1 → nextID=12 贴前区间右端 → 立即掉头右端外 1
  const collideLeft = makeInfer(ctx, "inferCollideL", [
    { l: 10, r: 12 },
    { l: 20, r: 22 },
  ]);
  collideLeft.preExecution!.rangeIndex = 1;
  collideLeft.preExecution!.currentID = 13;
  const collideLeftUrl = collideLeft.getNextRequest()?.config.url;
  ok(
    collideLeftUrl === `${HOST}/item/23.html`,
    "左探贴上前区间右端 → 立即掉头，不重扫已知资料",
    collideLeftUrl,
  );

  // 左探无碰撞：currentID=20、dir=-1 → nextID=19（19 ≠ 前区间右端 12，正常探）
  const free = makeInfer(ctx, "inferFree", [
    { l: 10, r: 12 },
    { l: 20, r: 22 },
  ]);
  free.preExecution!.rangeIndex = 1;
  free.preExecution!.currentID = 20;
  const freeUrl = free.getNextRequest()?.config.url;
  ok(freeUrl === `${HOST}/item/19.html`, "左探无碰撞照常发包", freeUrl);

  // 右端碰撞换段：rangeIndex=0、dir=1、currentID=19 → nextID=20 贴后区间左端 → 换下一区间
  const collideRight = makeInfer(ctx, "inferCollideR", [
    { l: 10, r: 12 },
    { l: 20, r: 22 },
  ]);
  collideRight.preExecution!.dir = 1;
  collideRight.preExecution!.currentID = 19;
  const collideRightUrl = collideRight.getNextRequest()?.config.url;
  ok(
    collideRightUrl === `${HOST}/item/19.html`,
    "右探贴上后区间左端 → 换下一区间左探（不重扫已知资料）",
    collideRightUrl,
  );

  // getall 档探编辑页
  const detail = makeInfer(ctx, "inferDetail", [{ l: 10, r: 10 }], { getall: true });
  const detailUrl = detail.getNextRequest()?.config.url;
  ok(detailUrl === `${HOST}/item/edit/9/`, "getall 档探编辑页 URL", detailUrl);
}

// ── §3 动态窗口端到端：滑动窗口 + forceSkip + 结果追加 + 备份清场 ─────────────
{
  console.log("§3 动态窗口端到端");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx, store } = makeCtx(clock, web, new Set([15]));
  const infer = new InferItemListRequestQueue(ctx, "inferE2E", 5);

  web.on(`${HOST}/item/8.html`, [{ status: 404 }]); // 非目标态码 → success=false → 同样触发掉头
  web.on(`${HOST}/item/15.html`, [{ status: 200 }]); // 200 但解析出异物模组 → value null → 掉头

  const known: ItemList = [10, 11, 12].map((id) => ({ id, classID: 320 }) as Item);
  await driveUntil(
    infer.run(known, { classID: 320, typeID: 1, infer: true, getall: false, geticon: false }),
    clock,
  );

  const urls = web.calls.map((c) => c.url.replace(`${HOST}/item/`, ""));
  ok(
    JSON.stringify(urls) === JSON.stringify(["9.html", "8.html", "13.html", "14.html", "15.html"]),
    "端到端请求序列 = 9,8,13,14,15（单区间两落空 + 三命中）",
    JSON.stringify(urls),
  );
  const inferred = infer.execution!.itemList.slice(3).map((e) => e.id);
  ok(
    JSON.stringify(inferred) === JSON.stringify([9, 13, 14]),
    "命中项按序追加（9,13,14）；404/异物不入列",
    JSON.stringify(inferred),
  );
  ok(store.get("inferE2E_backup") === null, "搜索结束备份清场（null 壳）");
}

// ── §3b 推断档暂停端到端（偏离⑩数据丢失回归）：零在飞暂停不提前收尾 ────────────
// 上游病灶：并发 1 的动态队列一按暂停（哪怕恰逢零在飞），主循环把 progress 烧完即判定
// 结束——扫描提前收尾、备份清场，剩余隐藏资料静默丢失（恢复后的幽灵请求结果也不入账）。
// 现行：主循环阻塞在收账上，恢复后扫描全序列补齐。
{
  console.log("§3b 推断档暂停");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  // 8/16 异物模组 = 两侧扫描的边界落空；9 挂起在飞制造暂停窗口
  const { ctx, store } = makeCtx(clock, web, new Set([8, 16]));
  web.on(`${HOST}/item/9.html`, [{ hold: true }]);
  const infer = new InferItemListRequestQueue(ctx, "inferPause", 5);
  const known: ItemList = [10, 11, 12].map((id) => ({ id, classID: 320 }) as Item);
  let done = false;
  const runP = infer.run(known, {
    classID: 320,
    typeID: 1,
    infer: true,
    getall: false,
    geticon: false,
  });
  void runP.then(() => {
    done = true;
  });
  for (let i = 0; i < 100 && web.calls.length < 1; i++) await clock.advance(5);
  ok(web.calls.length === 1 && web.calls[0].url.endsWith("/9.html"), "首探 9 挂起在飞");
  infer.pause();
  web.releaseAll();
  await clock.advance(5000); // 9 补收 → 下一请求 8 停車 → 暂停期轮询睡 1s 循环
  ok(web.calls.length === 1, "暂停期零派发", JSON.stringify(web.calls));
  ok(!done, "暂停期主循环不提前收尾（零在飞暂停的数据丢失病灶回归）");
  infer.resume();
  const finalList = await driveUntil(runP, clock);
  const urls = web.calls.map((c) => c.url.replace(`${HOST}/item/`, ""));
  ok(
    JSON.stringify(urls) ===
      JSON.stringify(["9.html", "8.html", "13.html", "14.html", "15.html", "16.html"]),
    "恢复后扫描全序列补齐（9,8 + 13,14,15,16 终界落空）",
    JSON.stringify(urls),
  );
  const inferred = finalList.slice(3).map((e) => e.id);
  ok(
    JSON.stringify(inferred) === JSON.stringify([9, 13, 14, 15]),
    "命中项全数入列（旧病灶在此丢失 8 及其后全部）",
    JSON.stringify(inferred),
  );
  ok(store.get("inferPause_backup") === null, "搜索结束备份清场（null 壳）");
}

// ── §3c 推断档空区间早退：STEP 1 颗粒无收 → warn 原样返回（旧病灶砸 execution!）──
{
  console.log("§3c 推断档空列表");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx } = makeCtx(clock, web);
  const inferEmpty = new InferItemListRequestQueue(ctx, "inferEmpty", 5);
  const emptyRes = await driveUntil(
    inferEmpty.run([], { classID: 320, typeID: 1, infer: true, getall: false, geticon: false }),
    clock,
  );
  ok(emptyRes.length === 0, "空列表原样返回不炸（旧病灶 execution! TypeError）");
  ok(web.calls.length === 0, "无可探测区间零发包", JSON.stringify(web.calls));
}

// ── §4 基类静态队列：节奏 / 并发 / 暂停 / 空洞 / 退避 / 弃单 ──────────────────
{
  console.log("§4 基类静态队列");
  // 4a. 派发节奏与并发上限：5 请求、并发 2、间隔 100
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx } = makeCtx(clock, web);
  class SimpleQueue extends RequestQueue {
    protected onCallback(resp: GmResponseEvent<"text", unknown>) {
      return fakeParse()(resp);
    }
  }
  const q = new SimpleQueue(ctx, "simpleQ", 2, 100);
  const reqs = [1, 2, 3, 4, 5].map((id) => ({
    config: { url: `${HOST}/item/edit/${id}/`, method: "GET" as const },
  }));
  await driveUntil(q.setQueue(reqs).execute(), clock);

  ok(web.calls.length === 5, "五请求全派发", String(web.calls.length));
  const at = web.calls.map((c) => c.at);
  ok(at[0] === at[1], "首发并发冲到上限 2（同刻）", JSON.stringify(at));
  ok(
    at[2] - at[0] === 100 && at[3] === at[2] && at[4] - at[2] === 100,
    "补位按 minInterval 节奏推进（管道填充：2 并发 × 100ms 派发拍）",
    JSON.stringify(at),
  );
  ok(
    q.getResult()!.every((r, i) => r?.id === i + 1),
    "结果按下标对齐回收（槽位直接存解析值）",
    JSON.stringify(q.getResult()),
  );
  ok(q.getThrottleSummary() === null, "全程干净 → 无限流信号汇总");

  // 4b. 暂停恢复（偏离⑩后语义）：#1/#2 双挂起让暂停压在真「在飞」窗口上——
  // 暂停期零派发、主循环阻塞在收账上不提前收尾（旧病灶：progress 空转烧完先行结束，
  // 停車场式 create 逃过并发闸与收账——动态队列丢扫描、静态队列结果不入账）、
  // 恢复后补齐派发且结果全数入账
  const clock2 = new Clock();
  const web2 = new FakeWeb(clock2);
  const { ctx: ctx2 } = makeCtx(clock2, web2);
  const q2 = new SimpleQueue(ctx2, "pauseQ", 2, 50);
  web2.on(`${HOST}/item/edit/1/`, [{ hold: true }]);
  web2.on(`${HOST}/item/edit/2/`, [{ hold: true }]);
  q2.setQueue(
    [1, 2, 3].map((id) => ({
      config: { url: `${HOST}/item/edit/${id}/`, method: "GET" as const },
    })),
  );
  let settled2 = false;
  const p2 = q2.execute().then(() => {
    settled2 = true;
  });
  for (let i = 0; i < 100 && web2.calls.length < 2; i++) await clock2.advance(10);
  ok(web2.calls.length === 2, "#1/#2 双挂起在飞", JSON.stringify(web2.calls));
  q2.pause();
  web2.releaseAll();
  await clock2.advance(3000); // 暂停期：#1/#2 补收 → #3 停車（登记进 running）→ 轮询睡 1s
  ok(web2.calls.length === 2, "暂停期零派发（#3 停車不发）", String(web2.calls.length));
  ok(!settled2, "主循环阻塞在收账上，不提前收尾（偏离⑩核心断言）");
  ok(q2.execution?.results?.[2] === undefined, "停車请求尚未收账（execute 未结束，#3 槽位空）");
  q2.resume();
  for (let i = 0; i < 300 && !settled2; i++) await clock2.advance(20);
  ok(settled2, "恢复后任务收尾");
  ok(web2.calls.length === 3, "恢复后补齐派发", String(web2.calls.length));
  ok(
    q2.getResult()![2]?.id === 3,
    "暂停窗口后的请求结果全数入账（旧病灶：结果不再进 results）",
    JSON.stringify(q2.getResult()),
  );
  await p2; // execute 已落定，此处仅收尾

  // 4c. 空洞跳过
  const clock3 = new Clock();
  const web3 = new FakeWeb(clock3);
  const { ctx: ctx3 } = makeCtx(clock3, web3);
  const q3 = new SimpleQueue(ctx3, "holeQ", 2, 10);
  const holeQueue: AppRequest[] = new Array(3);
  holeQueue[0] = { config: { url: `${HOST}/item/edit/1/`, method: "GET" } };
  holeQueue[2] = { config: { url: `${HOST}/item/edit/3/`, method: "GET" } };
  await driveUntil(q3.setQueue(holeQueue).execute(), clock3);
  ok(web3.calls.length === 2, "空洞位不发包", JSON.stringify(web3.calls.map((c) => c.url)));
  ok(q3.getResult()![1] === undefined, "空洞位结果留空（下标对齐）");

  // 4d. 429 → 30 倍退避重发同一下标
  const clock4 = new Clock();
  const web4 = new FakeWeb(clock4);
  const { ctx: ctx4 } = makeCtx(clock4, web4);
  const q4 = new SimpleQueue(ctx4, "r429Q", 1, 10);
  web4.on(`${HOST}/item/edit/7/`, [{ status: 429 }, { status: 200 }]);
  await driveUntil(
    q4.setQueue([{ config: { url: `${HOST}/item/edit/7/`, method: "GET" } }]).execute(),
    clock4,
  );
  ok(web4.response(`${HOST}/item/edit/7/`) === 2, "429 后同一下标重发");
  const r429 = web4.calls.filter((c) => c.url.endsWith("/7/")).map((c) => c.at);
  ok(r429[1] - r429[0] === 300, "重发间隔 = minInterval×30", JSON.stringify(r429));
  ok(q4.getResult()![0]?.id === 7, "重发成功后结果正常回收");
  ok(q4.throttleCounts.rate429 === 1, "遥测计数：429 一次");

  // 4e. 断网类 → 同样 30 倍退避。注入生产形态的网络层 Error（WebFetchUtils.createRequest
  // 一律以 Error 拒绝：断网 onerror / 超时 ontimeout / 排队超限——审计 F2：旧实现只重试
  // TypeError，与生产形态零交集，此前的注入恰是生产不会有的类型）
  const clock5 = new Clock();
  const web5 = new FakeWeb(clock5);
  const { ctx: ctx5 } = makeCtx(clock5, web5);
  const q5 = new SimpleQueue(ctx5, "netQ", 1, 10);
  web5.on(`${HOST}/item/edit/8/`, [
    { reject: new Error("getaddrinfo ENOTFOUND www.mcmod.cn") },
    { status: 200 },
  ]);
  await driveUntil(
    q5.setQueue([{ config: { url: `${HOST}/item/edit/8/`, method: "GET" } }]).execute(),
    clock5,
  );
  ok(web5.response(`${HOST}/item/edit/8/`) === 2, "断网类（Error）rejection 30 倍退避重发");

  // 4f. 非目标态码（404）→ 弃单不重试，槽位留空；偏离⑫：走普通日志不走错误通道
  const clock6 = new Clock();
  const web6 = new FakeWeb(clock6);
  const { ctx: ctx6 } = makeCtx(clock6, web6);
  const q6 = new SimpleQueue(ctx6, "goneQ", 1, 10);
  // 双实例各消费一张 404 牌（出牌序列逐次消费，消费尽走缺省 200）
  web6.on(`${HOST}/item/edit/9/`, [{ status: 404 }, { status: 404 }]);
  const missLog: string[] = [];
  const missErr: string[] = [];
  const capLogger: Logger = {
    log: (m) => missLog.push(m),
    warn: () => {},
    success: () => {},
    error: (m) => missErr.push(m),
    fatal: () => {},
    key: () => {},
    scrollToBottom: () => {},
  };
  const q6b = new SimpleQueue(ctx6, "goneQ2", 1, 10, capLogger);
  await driveUntil(
    q6.setQueue([{ config: { url: `${HOST}/item/edit/9/`, method: "GET" } }]).execute(),
    clock6,
  );
  await driveUntil(
    q6b.setQueue([{ config: { url: `${HOST}/item/edit/9/`, method: "GET" } }]).execute(),
    clock6,
  );
  ok(web6.response(`${HOST}/item/edit/9/`) === 2, "404 弃单不重试（双实例各一发）");
  ok(q6.getResult()![0] === undefined, "弃单结果槽位留空");
  ok(
    missLog.some((m) => m.includes("资料不存在或已失效")),
    "偏离⑫：404 走普通日志（资料不存在语义）",
    JSON.stringify(missLog),
  );
  ok(
    missErr.length === 0,
    "偏离⑫：404 零 error 通道（推断档大批落空不刷红）",
    JSON.stringify(missErr),
  );

  // 4g. 解析钩子抛错 → 就地弃单不重试（F2 修复的另一半：只有网络层 Error 才退避重发，
  // 解析失败重发同一份响应只会再炸一次；旧实现两种错混在 .catch 里无法区分）
  const clock7 = new Clock();
  const web7 = new FakeWeb(clock7);
  const { ctx: ctx7 } = makeCtx(clock7, web7);
  class BoomQueue extends RequestQueue {
    protected onCallback(): unknown {
      throw new Error("解析钩子炸了");
    }
  }
  const boomErr: string[] = [];
  const boomLogger: Logger = {
    log: () => {},
    warn: () => {},
    success: () => {},
    error: (m) => boomErr.push(m),
    fatal: () => {},
    key: () => {},
    scrollToBottom: () => {},
  };
  const q7 = new BoomQueue(ctx7, "boomQ", 1, 10, boomLogger);
  await driveUntil(
    q7.setQueue([{ config: { url: `${HOST}/item/edit/10/`, method: "GET" } }]).execute(),
    clock7,
  );
  ok(web7.response(`${HOST}/item/edit/10/`) === 1, "解析失败弃单不重发");
  ok(q7.getResult()![0] === undefined, "解析失败槽位留空");
  ok(
    boomErr.some((m) => m.includes("解析失败")),
    "解析失败走 error 通道且点明弃单",
    JSON.stringify(boomErr),
  );
}

// ── §5 备份频次与断点续跑（详查档，挂在备份上的 itemList 一并还原）────────────
{
  console.log("§5 备份与断点续跑");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx, store } = makeCtx(clock, web);
  const oldFreq = RequestQueue.BACKUP_FREQUENCY;
  RequestQueue.BACKUP_FREQUENCY = 2;
  try {
    const q = new DetailedItemListRequestQueue(ctx, "detailQ", 2, 50);
    web.on(`${HOST}/item/edit/1/`, [{ hold: true }]);
    web.on(`${HOST}/item/edit/2/`, [{ hold: true }]);
    const itemList: ItemList = [1, 2, 3, 4].map((id) => ({ id, classID: 320 }) as Item);
    const abandoned = q.run(itemList);
    await clock.advance(50); // 首发 #1 #2 挂起；progress=2 触发自动备份
    const backup = store.get("detailQ_backup") as RequestQueueBackup | undefined;
    ok(backup != null, "达到频次自动落盘");
    ok(
      JSON.stringify(backup!.runningIndex) === JSON.stringify([0, 1]),
      "备份携带在飞下标（断点续跑的重发依据）",
      JSON.stringify(backup!.runningIndex),
    );
    ok(backup!.queue.length === 4, "备份整份队列（续跑不重走 STEP 1）");
    // 弃单：原队列不再驱动；同 id 新实例从断点续跑
    const q2 = new DetailedItemListRequestQueue(ctx, "detailQ", 2, 50);
    const itemList2: ItemList = [9, 9, 9, 9].map((id) => ({ id, classID: 320 }) as Item);
    // 有备份 → 续跑现场取自备份，与传入 itemList 无关
    const resumed = await driveUntil(q2.run(itemList2), clock);
    void abandoned; // 原运行保持挂起，故意弃置
    ok(web.response(`${HOST}/item/edit/1/`) === 2, "在飞下标按备份原样重发");
    ok(resumed !== itemList2, "续跑现场取自备份，与调用方传入数组不同一");
    ok(
      resumed.every((e, i) => e.id === i + 1 && e.name === `物品${i + 1}`),
      "续跑补全四项并合并回备份现场",
    );
    ok(store.get("detailQ_backup") === null, "续跑完成后备份清场");
  } finally {
    RequestQueue.BACKUP_FREQUENCY = oldFreq;
  }
}

// ── §6 详查档打洞与按下标合并 ─────────────────────────────────────────────────
{
  console.log("§6 详查档打洞与合并");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx } = makeCtx(clock, web);
  const q = new DetailedItemListRequestQueue(ctx, "mergeQ", 2, 10);
  const itemList: ItemList = [1, 2, 3].map((id) => ({ id, classID: 320 }) as Item);
  itemList[1].registerName = "minecraft:stone"; // 已有注册名 → 跳过详查
  const merged = await driveUntil(q.run(itemList), clock);
  ok(
    web.calls.length === 2 && web.calls.every((c) => !c.url.endsWith("/2/")),
    "已有注册名的项打洞跳过",
    JSON.stringify(web.calls.map((c) => c.url)),
  );
  ok(merged === itemList, "就地合并：返回同一数组");
  ok(merged[0].name === "物品1" && merged[2].name === "物品3", "详查结果按下标合并回原对象");
  ok(
    merged[1].registerName === "minecraft:stone" && merged[1].name === undefined,
    "跳过项不被覆盖（assign 空洞为无操作）",
  );
}

// ── §6c 编辑页待审占用重定向（89e783a 移植）──────────────────────────────────
{
  console.log("§6c 编辑页待审占用重定向");
  ok(isItemEditFinalUrl(`${HOST}/item/edit/123/`, HOST), "标准编辑页终址放行");
  ok(isItemEditFinalUrl(`${HOST}/item/edit/123-456/`, HOST), "待审占用重定向终址放行");
  ok(!isItemEditFinalUrl(`${HOST}/404.html`, HOST), "失效跳转页拦截");
  ok(!isItemEditFinalUrl(`${HOST}/login/`, HOST), "未登录跳转拦截");

  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx } = makeCtx(clock, web);
  // #1 有待审项（重定向到 1-456），#2 被跳转到错误页
  web.on(`${HOST}/item/edit/1/`, [{ finalUrl: `${HOST}/item/edit/1-456/` }]);
  web.on(`${HOST}/item/edit/2/`, [{ finalUrl: `${HOST}/404.html` }]);
  const q = new DetailedItemListRequestQueue(ctx, "redoDetail", 2, 10);
  const list: ItemList = [1, 2].map((id) => ({ id, classID: 320 }) as Item);
  const merged = await driveUntil(q.run(list), clock);
  ok(merged[0].name === "物品1", "详查：待审占用重定向（/item/edit/1-456/）正常解析并回填");
  ok(merged[1].name === undefined, "详查：非编辑页重定向不覆盖原项");

  const infer = new InferItemListRequestQueue(ctx, "redoInfer", 5);
  web.on(`${HOST}/item/edit/9/`, [{ finalUrl: `${HOST}/item/edit/9-88/` }]);
  web.on(`${HOST}/item/edit/8/`, [{ finalUrl: `${HOST}/404.html` }]);
  web.on(`${HOST}/item/edit/13/`, [{ finalUrl: `${HOST}/404.html` }]);
  const known: ItemList = [10, 11, 12].map((id) => ({ id, classID: 320 }) as Item);
  const r = await driveUntil(
    infer.run(known, { classID: 320, typeID: 1, infer: true, getall: true, geticon: false }),
    clock,
  );
  ok(
    JSON.stringify(r.map((e) => e.id)) === JSON.stringify([10, 11, 12, 9]),
    "推断（getall）：待审占用重定向命中，非编辑页终址触发掉头",
    JSON.stringify(r.map((e) => e.id)),
  );
}

// ── §6b 详查档空列表早退：STEP 1 颗粒无收（如推断断点在案跳过列表抓取）→ warn 原样
// 返回（旧病灶：execute 拒绝空队列启动、execution 不建，走到底部合并砸 execution!）
{
  console.log("§6b 详查档空列表");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx } = makeCtx(clock, web);
  const qEmpty = new DetailedItemListRequestQueue(ctx, "detailEmpty", 2, 10);
  const emptyRes = await driveUntil(qEmpty.run([]), clock);
  ok(emptyRes.length === 0, "空列表原样返回不炸");
  ok(web.calls.length === 0, "零发包", JSON.stringify(web.calls));
}

// ── §7 限流信号遥测（A 段）───────────────────────────────────────────────────
{
  console.log("§7 限流信号遥测");
  const xml = {} as Document;
  ok(
    classifyThrottleSignal({ status: 429 } as GmResponseEvent<"text", unknown>, 10)?.kind ===
      "rate429",
    "429 → rate429",
  );
  ok(
    classifyThrottleSignal(
      {
        status: 200,
        responseText: "<title>页面重载开启</title>",
        responseXML: xml,
      } as GmResponseEvent<"text", unknown>,
      10,
    )?.kind === "reloadGate",
    "Discuz 洪控页标记 → reloadGate",
  );
  ok(
    classifyThrottleSignal(
      { status: 200, responseText: "", responseXML: null } as GmResponseEvent<"text", unknown>,
      10,
    )?.kind === "emptyDoc",
    "2xx 无 responseXML → emptyDoc",
  );
  ok(
    classifyThrottleSignal(
      { status: 301, responseText: "", responseXML: null } as GmResponseEvent<"text", unknown>,
      10,
    ) === null,
    "偏离⑭：301 无 responseXML 不记（失效资料重定向语义，非解析面异常/限流）",
  );
  ok(
    classifyThrottleSignal(
      { status: 200, responseText: "<html></html>", responseXML: xml } as GmResponseEvent<
        "text",
        unknown
      >,
      STALL_THRESHOLD_MS + 1,
    )?.kind === "stall",
    "超时门槛之上 → stall",
  );
  ok(
    classifyThrottleSignal(
      { status: 200, responseText: "<html></html>", responseXML: xml } as GmResponseEvent<
        "text",
        unknown
      >,
      STALL_THRESHOLD_MS,
    ) === null,
    "恰在门槛之上不记（严格大于）",
  );
  ok(
    classifyThrottleSignal(
      { status: 404, responseText: "", responseXML: null } as GmResponseEvent<"text", unknown>,
      10,
    ) === null,
    "404 是「资料不存在」的正常语义，不算限流信号",
  );
  ok(
    classifyThrottleSignal(
      {
        status: 429,
        responseText: "<title>页面重载开启</title>",
        responseXML: xml,
      } as GmResponseEvent<"text", unknown>,
      STALL_THRESHOLD_MS + 1,
    )?.kind === "rate429",
    "多信号并发按优先级只记一条",
  );

  // 集成：stall 全链（挂起 → 时钟推过门槛 → 放行）
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx } = makeCtx(clock, web);
  class SimpleQueue extends RequestQueue {
    protected onCallback(resp: GmResponseEvent<"text", unknown>) {
      return fakeParse()(resp);
    }
  }
  const q = new SimpleQueue(ctx, "stallQ", 1, 10);
  web.on(`${HOST}/item/edit/1/`, [{ hold: true }]);
  const p = q.setQueue([{ config: { url: `${HOST}/item/edit/1/`, method: "GET" } }]).execute();
  await clock.advance(20); // 派发
  await clock.advance(STALL_THRESHOLD_MS + 100); // 时钟越过门槛（Date 读取 = clock.now）
  web.releaseAll();
  await p;
  ok(q.throttleCounts.stall === 1, "挂起超门槛 → stall 计数（上下文时钟口径）");
  ok(q.getThrottleSummary()?.includes("慢响应×1") === true, "汇总文案携信号计数");
}

// ── §8 BackupManager 读写面 ──────────────────────────────────────────────────
{
  console.log("§8 BackupManager");
  const store = new Map<string, unknown>();
  const backupStore: BackupStore = {
    get: (id) => store.get(id),
    set: (id, value) => store.set(id, value),
  };
  const bm = new BackupManager<{ a: number }>(backupStore, "qX");
  ok(bm.subKey === "qX_backup", "备份子键 = `${id}_backup`（上游同构）");
  ok(bm.hasBackup() === false, "无备份时 hasBackup=false");
  bm.backup({ a: 1 });
  ok(bm.hasBackup() === true && bm.restore()?.a === 1, "备份/还原往返");
  bm.clear();
  ok(store.get("qX_backup") === null && bm.hasBackup() === false, "清场 = 置 null 壳（上游同构）");
}

// ── §9 跨任务实例复用（偏离⑮回归锚，2026-12-01 真机 bug：先导模组 A 再导模组 B，
// 推断档产出「命名为模组 B 的模组 A 资料」）────────────────────────────────────
// 上游/旧病灶：run() 不清上一任务的 execution/results，实例跨任务复用时 fresh 路径的
// getNextRequest 读到上一任务的终态现场（`this.execution || this.preExecution`）——
// 游标停在扫描终点恒返 null（日志空转、execute 不启动），尾部 concat 的也是上一任务
// 的 itemList → B 命名 A 内容。修法 = run() 开头清场（备份路径的 execution 由
// executeBackup 重建，不受影响）。本节断言在同一实例上连跑两个模组。
{
  console.log("§9 跨任务实例复用");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const store9 = new Map<string, unknown>();
  const ctx9: RequestQueueContext = {
    hostname: HOST,
    createRequest: web.createRequest as RequestQueueContext["createRequest"],
    // 双模组罐头：{9,13,14,15} 属模组 320（A 的隐藏资料）；{23,24} 属模组 321
    // （B 的隐藏资料）；其余 ID = 999 异物（两侧共同的落空边界）
    parseItemResponse: (resp) => {
      const m = resp.finalUrl.match(/\/item\/(?:edit\/)?(\d+)/);
      if (!m) return null;
      const id = Number(m[1]);
      const classID = [9, 13, 14, 15].includes(id) ? 320 : [23, 24].includes(id) ? 321 : 999;
      return { id, classID, itemType: 1, name: `物品${id}` };
    },
    sleep: clock.sleep,
    now: () => clock.now,
    schedule: clock.schedule,
    backupStore: { get: (id) => store9.get(id), set: (id, v) => store9.set(id, v) },
  };
  const infer = new InferItemListRequestQueue(ctx9, "inferReuse", 5);
  const listA: ItemList = [10, 11, 12].map((id) => ({ id, classID: 320 }) as Item);
  const listB: ItemList = [20, 21, 22].map((id) => ({ id, classID: 321 }) as Item);
  const cfgA = { classID: 320, typeID: 1, infer: true, getall: false, geticon: false };
  const cfgB = { classID: 321, typeID: 1, infer: true, getall: false, geticon: false };

  const r1 = await driveUntil(infer.run(listA, cfgA), clock);
  const r1Ids = r1.map((e) => e.id);
  ok(
    JSON.stringify(r1Ids) === JSON.stringify([10, 11, 12, 9, 13, 14, 15]),
    "第一趟收模组 A（含隐藏 9,13,14,15）",
    JSON.stringify(r1Ids),
  );

  const callsBeforeRun2 = web.calls.length;
  const r2 = await driveUntil(infer.run(listB, cfgB), clock);
  const run2Urls = web.calls.slice(callsBeforeRun2).map((c) => c.url.replace(`${HOST}/item/`, ""));
  ok(
    JSON.stringify(run2Urls) === JSON.stringify(["19.html", "23.html", "24.html", "25.html"]),
    "第二趟真扫模组 B 区间（19 落空掉头 → 23,24 命中 → 25 落空收尾；旧病灶 = 零发包空转）",
    JSON.stringify(run2Urls),
  );
  const r2Ids = r2.map((e) => e.id);
  ok(
    JSON.stringify(r2Ids) === JSON.stringify([20, 21, 22, 23, 24]),
    "第二趟返回模组 B 自己的列表+命中（旧病灶 = 模组 A 的 7 条：B 命名 A 内容）",
    JSON.stringify(r2Ids),
  );
  ok(
    r2.every((e) => e.classID === 321),
    "第二趟产物全部属于模组 B",
    JSON.stringify(r2),
  );
  ok(store9.get("inferReuse_backup") === null, "第二趟结束备份清场（null 壳）");
}

// ── §10 断点备份归属校验（偏离⑯，crawl 编排的门控契约，纯函数直测）────────────
{
  console.log("§10 备份归属校验");
  const cfgA = { classID: 320, typeID: 1, infer: true, getall: false, geticon: false };
  const backupOf = (itemList: ItemList) => ({
    queue: [],
    results: [],
    runningIndex: [],
    progress: 0,
    itemList,
  });
  const item = (classID: number, itemType?: number) => ({ id: 1, classID, itemType }) as Item;

  ok(
    backupMatchesTask(backupOf([item(320, 1)]), cfgA) === true,
    "归属相符（classID+typeID）→ 允许续跑",
  );
  ok(
    backupMatchesTask(backupOf([item(320)]), cfgA) === true,
    "itemType 缺席按 1 计（站点缺省语义，与推断档判定同口径）",
  );
  ok(
    backupMatchesTask(backupOf([item(6055, 1)]), cfgA) === false,
    "classID 不符（跨模组遗留备份）→ 丢弃",
  );
  ok(
    backupMatchesTask(backupOf([item(320, 2)]), cfgA) === false,
    "typeID 不符（同模组异类型遗留备份）→ 丢弃",
  );
  ok(
    backupMatchesTask(backupOf([]), cfgA) === false &&
      backupMatchesTask(null, cfgA) === false &&
      backupMatchesTask({}, cfgA) === false,
    "空列表/畸形备份 → 丢弃（真实备份 itemList 恒非空，此为防御面）",
  );
  ok(
    backupMatchesTask(backupOf([item(320, 1), item(999, 1)]), cfgA) === true,
    "归属只看首项（STEP 1 产物同源，混入项不影响判定）",
  );
}

// ── §11 终止与断点接跑（偏离⑰契约）：abort() 写终断点备份、收场不落尾清、新实例
// 同 id 从备份接跑 ──────────────────────────────────────────────────────────────
{
  console.log("§11 静态队列终止→接跑");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx, store } = makeCtx(clock, web);
  web.on(`${HOST}/item/edit/1/`, [{ hold: true }]);
  const q = new DetailedItemListRequestQueue(ctx, "abortQ", 2, 50);
  web.on(`${HOST}/item/edit/1/`, [{ hold: true }]);
  web.on(`${HOST}/item/edit/2/`, [{ hold: true }]);
  const itemList: ItemList = [1, 2, 3].map((id) => ({ id, classID: 320 }) as Item);
  let done = false;
  const runP = q.run(itemList).then(() => {
    done = true;
  });
  for (let i = 0; i < 100 && web.calls.length < 2; i++) await clock.advance(10);
  q.pause(); // 双在飞挂起时暂停——真实 GUI 的暂停→终止时序
  q.abort(); // 终止：终断点备份（含双在飞下标）
  web.releaseAll(); // 放行在飞：收账侧静默弃单
  await driveUntil(runP, clock);
  ok(done, "终止后任务就地收场（execute 落定）");
  ok(
    web.calls.length === 2,
    "终止后零新发包（#3 未派发、#1/#2 弃单静默）",
    String(web.calls.length),
  );
  const backup = store.get("abortQ_backup");
  ok(backup != null, "终止写终断点备份（接跑凭据，尾清被守卫跳过）");
  const backupData = backup as RequestQueueBackup;
  ok(
    JSON.stringify(backupData.runningIndex) === JSON.stringify([0, 1]),
    "备份携带在飞下标（#1/#2 终止时仍在飞，续跑原样重发）",
    JSON.stringify(backupData.runningIndex),
  );

  // 新实例同 id 接跑：现场取自备份，#1 重发（出牌已消费尽走缺省 200）+ #2/#3 补齐
  const q2 = new DetailedItemListRequestQueue(ctx, "abortQ", 2, 50);
  const itemList2: ItemList = [9, 9, 9].map((id) => ({ id, classID: 320 }) as Item);
  const resumed = await driveUntil(q2.run(itemList2), clock);
  ok(
    resumed.every((e, i) => e.id === i + 1 && e.name === `物品${i + 1}`),
    "接跑补全三项并合并回备份现场",
    JSON.stringify(resumed),
  );
  ok(store.get("abortQ_backup") === null, "接跑完成后备份清场");
}
{
  console.log("§11b 推断档终止→接跑");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const store11b = new Map<string, unknown>();
  const ctx11b: RequestQueueContext = {
    hostname: HOST,
    createRequest: web.createRequest as RequestQueueContext["createRequest"],
    // {9,13,14,15} 命中；{8,16} 落空边界（§9 的双模组罐头单侧复用）
    parseItemResponse: (resp) => {
      const m = resp.finalUrl.match(/\/item\/(?:edit\/)?(\d+)/);
      if (!m) return null;
      const id = Number(m[1]);
      const classID = [9, 13, 14, 15].includes(id) ? 320 : 999;
      return { id, classID, itemType: 1, name: `物品${id}` };
    },
    sleep: clock.sleep,
    now: () => clock.now,
    schedule: clock.schedule,
    backupStore: { get: (id) => store11b.get(id), set: (id, v) => store11b.set(id, v) },
  };
  const infer = new InferItemListRequestQueue(ctx11b, "inferAbort", 5);
  web.on(`${HOST}/item/9.html`, [{ hold: true }]);
  const known: ItemList = [10, 11, 12].map((id) => ({ id, classID: 320 }) as Item);
  let done11b = false;
  const runP = infer
    .run(known, { classID: 320, typeID: 1, infer: true, getall: false, geticon: false })
    .then(() => {
      done11b = true;
    });
  for (let i = 0; i < 100 && web.calls.length < 1; i++) await clock.advance(5);
  infer.abort(); // 9 在飞时终止：终断点备份（游标 + 在飞 req9）
  web.releaseAll(); // 放行在飞：收账侧静默弃单
  await driveUntil(runP, clock);
  ok(done11b, "终止后扫描就地收场");
  const backup11b = store11b.get("inferAbort_backup") as RequestQueueBackup | undefined;
  ok(backup11b != null, "推断档终止同样写终断点备份（动态窗口的备份清场被守卫跳过）");
  ok(
    backup11b!.queue.length === 1 && (backup11b!.queue[0].config.url ?? "").endsWith("/9.html"),
    "备份携带滑动窗口（在飞 req9，续跑原样重发）",
    JSON.stringify(backup11b!.queue),
  );

  const infer2 = new InferItemListRequestQueue(ctx11b, "inferAbort", 5);
  const r2 = await driveUntil(
    infer2.run([], { classID: 320, typeID: 1, infer: true, getall: false, geticon: false }),
    clock,
  );
  const r2Ids = r2.map((e) => e.id);
  ok(
    JSON.stringify(r2Ids) === JSON.stringify([10, 11, 12, 9, 13, 14, 15]),
    "接跑从断点续扫（req9 重发 → 8 落空掉头 → 13,14,15 命中 → 16 落空收尾）",
    JSON.stringify(r2Ids),
  );
  ok(store11b.get("inferAbort_backup") === null, "续扫完成后备份清场");
}

// ── §11 F4：重试窗口内的备份必须包含在飞下标 ─────────────────────────────────
// 旧实现 finally 无条件 delete(index)，会把 429/断网重试 create 刚同步登记的下标又摘掉
// ——重试窗口（30 倍间隔）内落盘的备份缺此条，中断续跑后该条静默丢失。现行：requeued
// 标记下 finally 跳过摘除，下标跨重试窗口保留
{
  console.log("§11 F4 重试窗口备份");
  const clock = new Clock();
  const web = new FakeWeb(clock);
  const { ctx, store } = makeCtx(clock, web);
  class SimpleQueue extends RequestQueue {
    protected onCallback(resp: GmResponseEvent<"text", unknown>) {
      return fakeParse()(resp);
    }
  }
  const queue = new SimpleQueue(ctx, "f4Q", 1, 10);
  web.on(`${HOST}/item/edit/11/`, [{ status: 429 }, { status: 200 }]);
  queue.setQueue([{ config: { url: `${HOST}/item/edit/11/`, method: "GET" } }]);
  const runPromise = queue.execute();
  // 首发出去并收到 429：重试 create 已同步重登记下标；此刻推进一小步落在重试窗口中间
  await clock.advance(50);
  queue.tryBackup();
  const saved = store.get("f4Q_backup") as
    { queue: unknown[]; runningIndex: number[]; results: unknown[] } | undefined;
  ok(
    !!saved && Array.isArray(saved.runningIndex) && saved.runningIndex.includes(0),
    "F4：重试窗口内的备份包含在飞下标 0",
    JSON.stringify(saved?.runningIndex),
  );
  // 续跑语义：该下标的槽位无成功负载（尚未拿到），恢复后须凭 runningIndex 重发
  ok(
    !!saved && saved.results[0]?.success !== true,
    "F4：同一下标的槽位无成功负载（尚未拿到，恢复后凭 runningIndex 重发）",
  );
  // 重试窗口走完 → 200 成功收尾
  await driveUntil(runPromise, clock);
  ok(web.response(`${HOST}/item/edit/11/`) === 2, "F4：重试后成功收尾");
}

console.log(`RequestQueue 族逻辑测试：${passed} 断言全通过`);
