/**
 * 背景图池决策层（BackgroundPool）逻辑测试：图池 → 旧版手填 URL 的回落链、
 * 「是不是本脚本的图」判定、图池变化的订阅通道。
 *
 * `tsx --tsconfig tsconfig.test.json scripts/logic-tests/background-pool.ts`
 */
import { GM_setValue } from "$";
import { BackgroundPool } from "../../src/background/BackgroundPool";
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

const configs = makeConfigs({ defaultNightBackground: LEGACY_NIGHT });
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

// ── 总开关：关闭只暂停，数据与已选缓存都不动 ──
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
const emptyConfigs = makeConfigs({});
BackgroundPool.reload();
check(
  "anyAvailable：两个槽都空且无旧值 → false",
  BackgroundPool.anyAvailable(emptyConfigs) === false,
);
check("resolve：两槽都空时返回 null", BackgroundPool.resolve("day", emptyConfigs) === null);

console.log(`\n${passed}/${passed + failed} 通过`);
process.exitCode = failed > 0 ? 1 : 0;
