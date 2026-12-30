/**
 * 背景图池决策层（BackgroundPool）逻辑测试：图池 → 旧版手填 URL 的回落链、
 * 「是不是本脚本的图」判定、图池变化的订阅通道，以及五种轮换模式的不变量。
 *
 * `tsx --tsconfig tsconfig.test.json scripts/logic-tests/background-pool.ts`
 */
import { GM_deleteValue, GM_setValue } from "$";
import { BackgroundPool, type BackgroundRotateMode } from "../../src/background/BackgroundPool";
import { BackgroundRepository } from "../../src/background/BackgroundRepository";

const STORAGE_KEY = "mcmodderBackgroundPool";
const DAY_DATA_URL = "data:image/png;base64,DAY";
const NIGHT_LINK = "https://example.com/night.jpg";
const LEGACY_NIGHT = "http://legacy.example/x.jpg";

let passed = 0;
let failed = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) {
    passed++;
    console.log(`PASS  ${label}`);
  } else {
    failed++;
    console.log(`FAIL  ${label}`, detail !== undefined ? JSON.stringify(detail) : "");
  }
}

/** 最小 ConfigRepository 假体 */
function makeConfigs(initial: Record<string, unknown>) {
  const values = new Map(Object.entries(initial));
  return {
    getSettings: (key: string) => values.get(key),
    setSettings: (key: string, value: unknown) => {
      values.set(key, value);
    },
  } as unknown as Parameters<typeof BackgroundPool.init>[0];
}

// 种一个白天本地图 + 一个夜间外链图；夜间另有一个「非法（http）」的旧版手填值，
// 迁移不会搬它 → 用于验证池空时回落到旧值
GM_setValue(
  STORAGE_KEY,
  JSON.stringify({
    day: [
      {
        id: 1,
        slot: "day",
        name: "day",
        type: "local",
        dataUrl: DAY_DATA_URL,
        order: 0,
        addedAt: 0,
        weight: 1,
      },
    ],
    night: [
      {
        id: 2,
        slot: "night",
        name: "night",
        type: "link",
        dataUrl: NIGHT_LINK,
        order: 0,
        addedAt: 0,
        weight: 1,
      },
    ],
  }),
);

const configs = makeConfigs({
  backgroundPoolEnabled: true,
  defaultNightBackground: LEGACY_NIGHT,
});
BackgroundPool.init(configs);

check(
  "init：两个 slot 的图都进了内存缓存",
  BackgroundPool.getImages("day").length === 1 && BackgroundPool.getImages("night").length === 1,
);
check(
  "resolve：图池有图时优先用池",
  BackgroundPool.resolve("day", configs) === DAY_DATA_URL &&
    BackgroundPool.resolve("night", configs) === NIGHT_LINK,
  { day: BackgroundPool.resolve("day", configs), night: BackgroundPool.resolve("night", configs) },
);
check(
  "fallback：白天槽无旧值 → null；夜间槽保留非法旧值 → 原样返回",
  BackgroundPool.fallback("day", configs) === null &&
    BackgroundPool.fallback("night", configs) === LEGACY_NIGHT,
  {
    day: BackgroundPool.fallback("day", configs),
    night: BackgroundPool.fallback("night", configs),
  },
);
check("anyAvailable：有图即为 true", BackgroundPool.anyAvailable(configs) === true);
check(
  "迁移：夜池有图 → 自动开启夜间单独设置",
  configs.getSettings("backgroundPoolNightSeparate") === true,
);

// ── 总开关：默认关（缺键即关）；关闭只暂停，数据与已选缓存都不动 ──
const unconfigured = makeConfigs({});
check(
  "默认关：缺键时即便池中有图也不生效",
  BackgroundPool.resolve("day", unconfigured) === null &&
    BackgroundPool.anyAvailable(unconfigured) === false,
);
configs.setSettings("backgroundPoolEnabled", false);
BackgroundPool.resetPicked();
check(
  "总开关关闭：日夜 resolve 均为 null",
  BackgroundPool.resolve("day", configs) === null &&
    BackgroundPool.resolve("night", configs) === null,
);
check("总开关关闭：anyAvailable 为 false", BackgroundPool.anyAvailable(configs) === false);
configs.setSettings("backgroundPoolEnabled", true);
BackgroundPool.resetPicked();
check(
  "总开关重开：恢复原图",
  BackgroundPool.resolve("day", configs) === DAY_DATA_URL &&
    BackgroundPool.resolve("night", configs) === NIGHT_LINK,
);

// ── 统一 / 拆分：统一时夜间整体委托主池 ──
configs.setSettings("backgroundPoolNightSeparate", false);
BackgroundPool.resetPicked();
check(
  "统一：夜间沿用主池（不是夜池）",
  BackgroundPool.resolve("night", configs) === DAY_DATA_URL,
  BackgroundPool.resolve("night", configs),
);
configs.setSettings("backgroundPoolNightSeparate", true);
BackgroundPool.resetPicked();
check(
  "拆分：夜间恢复使用夜池",
  BackgroundPool.resolve("night", configs) === NIGHT_LINK,
  BackgroundPool.resolve("night", configs),
);

check(
  "isOwnImage：池内的本地图 / 外链都算本脚本的图",
  BackgroundPool.isOwnImage(DAY_DATA_URL, configs) === true &&
    BackgroundPool.isOwnImage(NIGHT_LINK, configs) === true,
);
check(
  "isOwnImage：未迁移的旧值也算本脚本的图",
  BackgroundPool.isOwnImage(LEGACY_NIGHT, configs) === true,
);
check(
  "isOwnImage：站点自己设的背景不算",
  BackgroundPool.isOwnImage("https://www.mcmod.cn/center-bg.jpg", configs) === false &&
    BackgroundPool.isOwnImage("", configs) === false,
);

// ── 订阅通道：图池变化 → 通知；已选缓存作废 ──
let notified = 0;
BackgroundPool.subscribe(() => {
  notified += 1;
});
BackgroundPool.reload();
check("subscribe：reload 会通知订阅者", notified === 1, notified);

// ── 删光夜间池：回落到旧版手填值 ──
new BackgroundRepository().clear("night");
BackgroundPool.reload("night");
check(
  "resolve：夜间池清空后回落到旧版手填值",
  BackgroundPool.resolve("night", configs) === LEGACY_NIGHT,
  BackgroundPool.resolve("night", configs),
);
check("reload：缓存随库更新（夜间池已空）", BackgroundPool.getImages("night").length === 0);
configs.setSettings("defaultNightBackground", "none");
BackgroundPool.resetPicked();
check(
  "拆分：夜池空且旧值 none → 夜间不显示背景（不回落主池）",
  BackgroundPool.resolve("night", configs) === null,
  BackgroundPool.resolve("night", configs),
);
configs.setSettings("defaultNightBackground", LEGACY_NIGHT);

// ── 两个槽都空 → 页面不应有背景 ──
new BackgroundRepository().clear("day");
const emptyConfigs = makeConfigs({ backgroundPoolEnabled: true });
BackgroundPool.reload();
check(
  "anyAvailable：两个槽都空且无旧值 → false",
  BackgroundPool.anyAvailable(emptyConfigs) === false,
);
check("resolve：两槽都空时返回 null", BackgroundPool.resolve("day", emptyConfigs) === null);

// ── 五种轮换模式回归（直接测真实 BackgroundPool.pick） ──
const ROTATION_KEYS = [
  "mcmodderBackgroundCursor_day",
  "mcmodderBackgroundLastId_day",
  "mcmodderBackgroundBag_day",
  "mcmodderBackgroundDailyDate_day",
  "mcmodderBackgroundDailyId_day",
];

function seedDayPool(n: number, weights?: number[], resetState = true) {
  if (resetState) {
    for (const key of ROTATION_KEYS) GM_deleteValue(key);
  }
  const rows = Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    slot: "day" as const,
    name: `img${i + 1}`,
    type: "local" as const,
    dataUrl: `data:image/jpeg;base64,IMG_${i + 1}`,
    order: i,
    addedAt: 0,
    weight: weights ? weights[i] : 1,
  }));
  GM_setValue(STORAGE_KEY, JSON.stringify({ day: rows, night: [] }));
  BackgroundPool.reload("day");
  return rows;
}

function pickNext(mode: BackgroundRotateMode): string {
  BackgroundPool.resetPicked();
  const url = BackgroundPool.pick("day", mode);
  if (url === null) throw new Error(`mode=${mode} 在非空池上返回了 null`);
  return url;
}

// 模式 0：随机避重
{
  seedDayPool(3);
  let prev = "";
  let repeated = false;
  for (let i = 0; i < 300; i += 1) {
    const picked = pickNext(0);
    if (picked === prev) {
      repeated = true;
      break;
    }
    prev = picked;
  }
  check("模式 0（随机避重）：连续 300 次不会相邻重复", !repeated);

  const single = seedDayPool(1);
  check("模式 0（随机避重）：单图池稳定返回唯一图", pickNext(0) === single[0].dataUrl);
}

// 模式 1：完全随机（加权，允许连续重复）
{
  seedDayPool(2);
  let prev = "";
  let repeated = false;
  for (let i = 0; i < 300; i += 1) {
    const picked = pickNext(1);
    if (picked === prev) repeated = true;
    prev = picked;
  }
  check("模式 1（完全随机）：允许连续重复（300 次至少重复一次）", repeated);

  const rows = seedDayPool(6, [10, 1, 1, 1, 1, 1]);
  const topUrl = rows[0].dataUrl;
  let topCount = 0;
  const N = 20000;
  for (let i = 0; i < N; i += 1) {
    if (pickNext(1) === topUrl) topCount += 1;
  }
  const ratio = topCount / N;
  // 理论值 10/15 ≈ 0.667，允许 ±0.06
  check("模式 1（完全随机）：权重 10 的图占比符合理论分布", ratio > 0.6 && ratio < 0.73, {
    ratio: Number(ratio.toFixed(4)),
  });
}

// 模式 2：顺序循环
{
  const rows = seedDayPool(3);
  const seq = Array.from({ length: 9 }, () => pickNext(2));
  const expected = [0, 1, 2, 0, 1, 2, 0, 1, 2].map((i) => rows[i].dataUrl);
  check(
    "模式 2（顺序循环）：严格按 0,1,2,0,1,2... 轮转",
    JSON.stringify(seq) === JSON.stringify(expected),
  );

  // 同页缓存不推进游标
  BackgroundPool.resetPicked();
  const firstInPage = BackgroundPool.pick("day", 2);
  const secondInPage = BackgroundPool.pick("day", 2);
  check("同页缓存：未 resetPicked 时多次 pick 返回同一张", firstInPage === secondInPage);

  // 池缩小后游标取模不越界
  seedDayPool(10);
  for (let i = 0; i < 9; i += 1) pickNext(2);
  const shrunk = seedDayPool(3, undefined, false);
  const afterShrink = pickNext(2);
  check(
    "模式 2（顺序循环）：池缩小后游标取模仍在有效范围内",
    shrunk.some((r) => r.dataUrl === afterShrink),
    afterShrink,
  );
}

// 模式 3：洗牌袋
{
  const rows = seedDayPool(5);
  let allRoundsUnique = true;
  for (let round = 0; round < 20; round += 1) {
    const seen = new Set<string>();
    for (let i = 0; i < rows.length; i += 1) seen.add(pickNext(3));
    if (seen.size !== rows.length) {
      allRoundsUnique = false;
      break;
    }
  }
  check("模式 3（洗牌袋）：连续 20 轮每轮 N 张恰好各出现一次", allRoundsUnique);

  // 跨轮边界不重复：上一轮末张绝不能与下一轮首张相同（3 图池 + 2 图池双验，连续 50 轮）
  let boundaryOk = true;
  let boundaryDetail: unknown;
  for (const poolSize of [3, 2]) {
    seedDayPool(poolSize);
    let prevRoundLast: string | null = null;
    for (let round = 0; round < 50; round += 1) {
      const roundPicks: string[] = [];
      for (let i = 0; i < poolSize; i += 1) roundPicks.push(pickNext(3));
      if (new Set(roundPicks).size !== poolSize) {
        boundaryOk = false;
        boundaryDetail = { poolSize, round, reason: "轮内重复", roundPicks };
        break;
      }
      if (prevRoundLast !== null && roundPicks[0] === prevRoundLast) {
        boundaryOk = false;
        boundaryDetail = { poolSize, round, reason: "跨轮首尾重复", prevRoundLast, roundPicks };
        break;
      }
      prevRoundLast = roundPicks[roundPicks.length - 1];
    }
    if (!boundaryOk) break;
  }
  check("模式 3（洗牌袋）：跨轮首张永不与上轮末张重复且每轮无重复", boundaryOk, boundaryDetail);

  // 删图后旧 bag 里的失效 id 不会卡住（含缩小场景 + 显式脏 bag id）
  seedDayPool(4);
  pickNext(3);
  pickNext(3);
  const shrunk = seedDayPool(2, undefined, false);
  const covered = new Set<string>([pickNext(3), pickNext(3)]);
  check(
    "模式 3（洗牌袋）：池缩小后仍能覆盖全部剩余图",
    covered.size === shrunk.length && shrunk.every((r) => covered.has(r.dataUrl)),
    [...covered],
  );

  const fresh = seedDayPool(2);
  GM_setValue("mcmodderBackgroundBag_day", JSON.stringify([99, 100]));
  const coveredAfterStale = new Set<string>([pickNext(3), pickNext(3)]);
  check(
    "模式 3（洗牌袋）：bag 仅含已删 id 时自动剔除并正常轮完",
    coveredAfterStale.size === fresh.length && fresh.every((r) => coveredAfterStale.has(r.dataUrl)),
    [...coveredAfterStale],
  );
}

// 模式 4：每天固定
{
  seedDayPool(5);
  const first = pickNext(4);
  let stableSameDay = true;
  for (let i = 0; i < 20; i += 1) {
    if (pickNext(4) !== first) {
      stableSameDay = false;
      break;
    }
  }
  check("模式 4（每天固定）：同一天多次重新加载返回同一张", stableSameDay);

  const pair = seedDayPool(2);
  GM_setValue("mcmodderBackgroundDailyDate_day", "2000-01-01");
  GM_setValue("mcmodderBackgroundDailyId_day", pair[0].id);
  const nextDayPick = pickNext(4);
  check(
    "模式 4（每天固定）：跨天会换图且避开前一天那张",
    nextDayPick === pair[1].dataUrl,
    nextDayPick,
  );

  // 当天已存 id 被删后，应优雅重抽池内有效图
  const remaining = seedDayPool(2);
  pickNext(4); // 写入当天日期
  GM_setValue("mcmodderBackgroundDailyId_day", 999);
  const recovered = pickNext(4);
  check(
    "模式 4（每天固定）：当天记录的图被删后自动重选有效图",
    remaining.some((r) => r.dataUrl === recovered),
    recovered,
  );
}

console.log(`\n${passed}/${passed + failed} 通过`);
process.exitCode = failed > 0 ? 1 : 0;
