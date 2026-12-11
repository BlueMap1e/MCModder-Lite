/**
 * 背景图池仓储（BackgroundRepository）逻辑测试：直接 import 本体跑断言，
 * `tsx --tsconfig tsconfig.test.json scripts/logic-tests/background-repository.ts`。
 *
 * 重点守四类面：① 外链校验（只收 https、规范化、同名判定）；② 旧库兼容
 * （缺 `type` 的行按前缀推断且读不写库）；③ 本地/外链两条写入路径与插入位置；
 * ④ 外链转本地（保留 id / 名称 / 权重 / 顺序）。压缩本身依赖 canvas，只测尺寸守卫。
 */
import { GM_deleteValue, GM_getValue, GM_setValue } from "$";
import { BackgroundRepository } from "../../src/background/BackgroundRepository";

const STORAGE_KEY = "mcmodderBackgroundPool";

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

const repo = new BackgroundRepository();
const reset = () => GM_deleteValue(STORAGE_KEY);

/** 直接写一条裸记录（绕过 add，用于构造旧库形态） */
function seed(rows: { day?: unknown[]; night?: unknown[] }) {
  GM_setValue(STORAGE_KEY, JSON.stringify({ day: rows.day ?? [], night: rows.night ?? [] }));
}

// ── ① 外链校验 ──
check(
  "normalizeLink：https 原样接受",
  BackgroundRepository.normalizeLink("https://example.com/a.jpg") === "https://example.com/a.jpg",
);
check(
  "normalizeLink：首尾空白被去掉",
  BackgroundRepository.normalizeLink("  https://example.com/a.jpg \n") ===
    "https://example.com/a.jpg",
);
check(
  "normalizeLink：http 拒收（站点全站 https，混合内容会被浏览器拦掉）",
  BackgroundRepository.normalizeLink("http://example.com/a.jpg") === null,
);
check(
  "normalizeLink：协议相对地址拒收",
  BackgroundRepository.normalizeLink("//example.com/a.jpg") === null,
);
check("normalizeLink：相对路径拒收", BackgroundRepository.normalizeLink("/image/a.jpg") === null);
check(
  "normalizeLink：javascript: 与 data: 拒收",
  BackgroundRepository.normalizeLink("javascript:alert(1)") === null &&
    BackgroundRepository.normalizeLink("data:image/png;base64,AA") === null,
);
check("normalizeLink：空串拒收", BackgroundRepository.normalizeLink("   ") === null);
check(
  "normalizeLink：含查询串与括号的地址原样保留",
  BackgroundRepository.normalizeLink("https://example.com/a(1).jpg?x=1&y=2") ===
    "https://example.com/a(1).jpg?x=1&y=2",
);

check(
  "sameUrl：同串相等",
  BackgroundRepository.sameUrl("data:image/jpeg;base64,AA", "data:image/jpeg;base64,AA") === true,
);
check(
  "sameUrl：data URL 不同即不同",
  BackgroundRepository.sameUrl("data:image/jpeg;base64,AA", "data:image/jpeg;base64,AB") === false,
);
check(
  "sameUrl：外链按规范化比较（主机大小写）",
  BackgroundRepository.sameUrl("https://EXAMPLE.com/a.jpg", "https://example.com/a.jpg") === true,
);
check(
  "sameUrl：data 与外链永不相等",
  BackgroundRepository.sameUrl("data:image/jpeg;base64,AA", "https://example.com/a.jpg") === false,
);

check(
  "linkName：取路径末段",
  BackgroundRepository.linkName("https://example.com/pic/背景 图.jpg") === "背景 图.jpg",
);
check(
  "linkName：无路径时回落主机名",
  BackgroundRepository.linkName("https://example.com/") === "example.com",
);
check(
  "linkName：非法地址原样返回（不抛错）",
  BackgroundRepository.linkName("not a url") === "not a url",
);

// ── ② 旧库兼容 ──
reset();
seed({
  day: [
    { id: 1, slot: "day", name: "old", dataUrl: "data:image/jpeg;base64,AA", order: 0, addedAt: 1 },
  ],
  night: [
    {
      id: 2,
      slot: "night",
      name: "legacy-link",
      dataUrl: "https://example.com/b.jpg",
      order: 0,
      addedAt: 1,
    },
  ],
});
const legacyRows = repo.list("day");
const legacyNight = repo.list("night");
check(
  "normalizeRow：缺 type 的本地行按 data: 前缀补 local",
  legacyRows.length === 1 && legacyRows[0].type === "local",
  legacyRows,
);
check(
  "normalizeRow：缺 type 的外链行补 link",
  legacyNight.length === 1 && legacyNight[0].type === "link",
  legacyNight,
);
check(
  "normalizeRow：读取不重写库（旧版本可回退）",
  (GM_getValue(STORAGE_KEY) as string).includes('"name":"old"') &&
    !(GM_getValue(STORAGE_KEY) as string).includes('"type"'),
);

// ── ③ 两条写入路径 ──
/** 断言某次调用同步抛出且信息含指定片段 */
function expectThrow(fn: () => unknown, needle: string): boolean {
  try {
    fn();
    return false;
  } catch (error) {
    return error instanceof Error && error.message.includes(needle);
  }
}

reset();
check(
  "add：合法本地 data URL 落库并补 id",
  (() => {
    const row = repo.add("day", "本地.png", "local", "data:image/png;base64,AA");
    return row.type === "local" && row.id === 1 && row.order === 0 && row.name === "本地.png";
  })(),
);

check(
  "add：本地数据不是 data URL 时拒收",
  expectThrow(() => repo.add("day", "x", "local", "https://example.com/a.jpg"), "本地图片数据无效"),
);

check(
  "add：外链落库，空名称回落到 URL 文件名",
  (() => {
    const row = repo.add("day", "  ", "link", "https://example.com/pic/b.jpg");
    return (
      row.type === "link" && row.name === "b.jpg" && row.dataUrl === "https://example.com/pic/b.jpg"
    );
  })(),
);

check(
  "add：http 外链拒收",
  expectThrow(() => repo.add("day", "x", "link", "http://example.com/a.jpg"), "https://"),
);

reset();
repo.add("day", "a", "local", "data:image/png;base64,AA");
repo.add("day", "c", "local", "data:image/png;base64,CC");
repo.add("day", "b", "local", "data:image/png;base64,BB", 1);
check(
  "add：插入位置生效且 order 连续重排",
  repo
    .list("day")
    .map((row) => row.name)
    .join(",") === "a,b,c" && repo.list("day").every((row, index) => row.order === index),
  repo.list("day").map((row) => [row.name, row.order]),
);
check(
  "add：id 按全局最大自增（插入位置不影响 id 顺序）",
  repo
    .list("day")
    .map((row) => row.id)
    .join(",") === "1,3,2",
  repo.list("day").map((row) => [row.name, row.id]),
);

reset();
for (let index = 0; index < BackgroundRepository.MAX_COUNT; index += 1) {
  repo.add("day", `img${index}`, "local", `data:image/png;base64,${index}`);
}
check(
  `add：超过 ${BackgroundRepository.MAX_COUNT} 张时拒收`,
  expectThrow(
    () => repo.add("day", "overflow", "local", "data:image/png;base64,ZZ"),
    "最多只能添加",
  ),
);

// ── ④ 外链转本地 ──
reset();
const linkRow = repo.add("day", "外链", "link", "https://example.com/x.jpg");
repo.setWeight(linkRow.id as number, 7);
const replaced = repo.replaceWithLocal([
  { id: linkRow.id as number, dataUrl: "data:image/jpeg;base64,LOCAL" },
]);
const afterConvert = repo.list("day")[0];
check(
  "replaceWithLocal：type/dataUrl 就地替换",
  replaced === 1 &&
    afterConvert.type === "local" &&
    afterConvert.dataUrl === "data:image/jpeg;base64,LOCAL",
  afterConvert,
);
check(
  "replaceWithLocal：名称 / 权重 / 顺序 / 添加时间保留",
  afterConvert.name === "外链" && afterConvert.weight === 7 && afterConvert.order === 0,
  afterConvert,
);
check(
  "replaceWithLocal：非 data URL 的替换数据被忽略",
  repo.replaceWithLocal([{ id: linkRow.id as number, dataUrl: "https://example.com/y.jpg" }]) === 0,
);
check(
  "replaceWithLocal：未知 id 不计数",
  repo.replaceWithLocal([{ id: 999, dataUrl: "data:image/jpeg;base64,AA" }]) === 0,
);

// ── 删除 / 统计 ──
reset();
const day1 = repo.add("day", "d1", "local", "data:image/png;base64,111");
repo.add("day", "d2", "local", "data:image/png;base64,222");
const night1 = repo.add("night", "n1", "local", "data:image/png;base64,333");
const oneDataUrlLength = "data:image/png;base64,111".length;
check("totalBytes：两槽字节数求和", repo.totalBytes() === oneDataUrlLength * 3, repo.totalBytes());
check(
  "slotBytes：只算指定槽，不混入另一槽",
  repo.slotBytes("day") === oneDataUrlLength * 2 && repo.slotBytes("night") === oneDataUrlLength,
  { day: repo.slotBytes("day"), night: repo.slotBytes("night") },
);
repo.remove([day1.id as number, night1.id as number]);
check(
  "remove：一次删多张且跨槽",
  repo
    .list("day")
    .map((row) => row.name)
    .join(",") === "d2" && repo.list("night").length === 0,
);
repo.clear("day");
check("clear：只清指定槽", repo.list("day").length === 0 && repo.count("night") === 0);

// ── ⑤ 旧版手填 URL 迁移 ──
/** 最小 ConfigRepository 假体：只需要 getSettings / setSettings 两个面 */
function makeConfigs(initial: Record<string, unknown>) {
  const values = new Map(Object.entries(initial));
  return {
    getSettings: (key: string) => values.get(key),
    setSettings: (key: string, value: unknown) => {
      values.set(key, value);
    },
    peek: (key: string) => values.get(key),
  };
}
type FakeConfigs = ReturnType<typeof makeConfigs>;
const asConfigs = (configs: FakeConfigs) =>
  configs as unknown as Parameters<BackgroundRepository["migrateLegacy"]>[0];

reset();
const migrateConfigs = makeConfigs({
  defaultBackground: "https://example.com/legacy.jpg",
  defaultNightBackground: "none",
});
const freshRepo = new BackgroundRepository();
const movedCount = freshRepo.migrateLegacy(asConfigs(migrateConfigs));
const migratedRows = freshRepo.list("day");
check(
  "migrateLegacy：合法 https 迁入白天池并成为外链条目",
  movedCount === 1 &&
    migratedRows.length === 1 &&
    migratedRows[0].type === "link" &&
    migratedRows[0].dataUrl === "https://example.com/legacy.jpg" &&
    migratedRows[0].name === "默认背景",
  migratedRows,
);
check(
  "migrateLegacy：迁完清键（值置 undefined，不残留旧值）",
  migrateConfigs.peek("defaultBackground") === undefined &&
    migrateConfigs.peek("defaultNightBackground") === "none",
  {
    day: migrateConfigs.peek("defaultBackground"),
    night: migrateConfigs.peek("defaultNightBackground"),
  },
);

reset();
const dedupeConfigs = makeConfigs({ defaultBackground: "https://example.com/same.jpg" });
const dedupeRepo = new BackgroundRepository();
dedupeRepo.add("day", "已有", "link", "https://example.com/same.jpg");
const dedupeMoved = dedupeRepo.migrateLegacy(asConfigs(dedupeConfigs));
check(
  "migrateLegacy：同 URL 已在池内时不重复添加，但仍然清键",
  dedupeMoved === 1 && dedupeRepo.list("day").length === 1,
  dedupeRepo.list("day"),
);

reset();
const invalidConfigs = makeConfigs({ defaultBackground: "http://example.com/legacy.jpg" });
const invalidMoved = new BackgroundRepository().migrateLegacy(asConfigs(invalidConfigs));
check(
  "migrateLegacy：非法值不迁移、也不清键（留给 fallback 兜底）",
  invalidMoved === 0 &&
    invalidConfigs.peek("defaultBackground") === "http://example.com/legacy.jpg",
  invalidConfigs.peek("defaultBackground"),
);

reset();
const repeatedConfigs = makeConfigs({ defaultBackground: "https://example.com/once.jpg" });
const repeatedRepo = new BackgroundRepository();
repeatedRepo.migrateLegacy(asConfigs(repeatedConfigs));
repeatedRepo.migrateLegacy(asConfigs(repeatedConfigs));
check("migrateLegacy：同实例重入零副作用", repeatedRepo.list("day").length === 1);

// ── 压缩守卫（canvas 依赖不可在 Node 下运行，只测前置校验） ──
check(
  "compress：超过解码上限的文件在解码前就被拒",
  await BackgroundRepository.compress(
    { size: BackgroundRepository.MAX_FILE_BYTES + 1 } as unknown as File,
    "#fff",
    0.85,
  )
    .then(() => false)
    .catch((error: Error) => error.message.includes("解码上限")),
);

reset();
console.log(`\n${passed}/${passed + failed} 通过`);
process.exitCode = failed > 0 ? 1 : 0;
