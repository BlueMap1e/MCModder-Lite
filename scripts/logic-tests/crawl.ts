/**
 * 爬取编排纯逻辑测试（Wave 0 D-01 / D-02 回归防线）。
 *
 * 被测对象 = `src/jsonframe/crawl.ts`：
 * 1. `getImageBlobByItemList`：并发图标抓取的同步游标推进、无重复/无跳过、尊重 maxConcurrent、
 *    既有双图标跳过游标推进、以及 `shouldAbort` 中止响应；
 * 2. `mergeRepeatedItemBranch`：多分支合并去重且不留前导逗号；
 * 3. `readCrawlPacing`：读取设置 `crawlConcurrency` 并回退默认值。
 *
 * 运行 `npx tsx --tsconfig tsconfig.test.json scripts/logic-tests/crawl.ts`。
 */

import {
  getImageBlobByItemList,
  mergeRepeatedItemBranch,
  parseClassMaxNumber,
  readCrawlPacing,
} from "../../src/jsonframe/crawl.ts";
import type { ConfigRepository } from "../../src/config/ConfigRepository.ts";
import type { Logger } from "../../src/jsonframe/requestqueue/types.ts";

let passed = 0;
function ok(cond: unknown, name: string, detail = ""): asserts cond {
  if (!cond) throw new Error(`FAIL ${name}${detail ? " —— " + detail : ""}`);
  passed++;
  console.log(`  PASS ${name}`);
}

const silentLogger: Logger = {
  log: () => {},
  success: () => {},
  warn: () => {},
  error: () => {},
  fatal: () => {},
  key: () => {},
  scrollToBottom: () => {},
};

function makeItem(id: number, overrides: Partial<Item> = {}): Item {
  return {
    id,
    classID: 187,
    smallIcon: "",
    largeIcon: "",
    name: `物品${id}`,
    branch: "",
    ...overrides,
  };
}

// ── 1. D-01：图标并发抓取不重复、不跳过、严守并发上限 ──
{
  const items = Array.from({ length: 12 }, (_, idx) => makeItem(1000 + idx));
  const seenUrls: string[] = [];
  let inFlight = 0;
  let peakInFlight = 0;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    seenUrls.push(url);
    inFlight++;
    if (inFlight > peakInFlight) peakInFlight = inFlight;
    const match = /\/(\d+)\.png/.exec(url);
    const id = Number(match?.[1] ?? 0);
    // 故意错峰延迟：奇数项更慢，验证 results 按原索引落位且不窜行
    await new Promise((resolve) => setTimeout(resolve, id % 2 === 0 ? 5 : 15));
    inFlight--;
    return {
      blob: async () => new Blob([`icon:${id}`]),
    } as Response;
  }) as typeof fetch;

  try {
    const blobs = await getImageBlobByItemList(items, 32, silentLogger, 4);
    ok(seenUrls.length === 12, "D-01：12 项全部发起请求（无跳过）", `got ${seenUrls.length}`);
    ok(new Set(seenUrls).size === 12, "D-01：12 个 URL 全唯一（无并发首项连抓）");
    ok(
      peakInFlight <= 4 && peakInFlight > 1,
      "D-01：并发上限受 maxConcurrent=4 约束",
      `peak=${peakInFlight}`,
    );
    const decoded = await Promise.all(blobs.map((b) => b.text()));
    ok(
      decoded.every((text, idx) => text === `icon:${1000 + idx}`),
      "D-01：异步乱序完成仍精确写回对应索引",
      decoded.join(","),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// ── 2. D-01：既有双图标跳过分支推进游标 + shouldAbort 中止 ──
{
  const items = [
    makeItem(1, { smallIcon: "a", largeIcon: "b" }),
    makeItem(2),
    makeItem(3),
    makeItem(4),
  ];
  const seenUrls: string[] = [];
  let aborted = false;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    seenUrls.push(String(input));
    aborted = true; // 第 2 项发出后立即置终止
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { blob: async () => new Blob(["ok"]) } as Response;
  }) as typeof fetch;

  try {
    const blobs = await getImageBlobByItemList(items, 128, silentLogger, 1, () => aborted);
    ok(blobs[0] === null && seenUrls.length === 1, "D-01：双图标项跳过且中止后不再继续抓");
    ok(seenUrls[0].includes("/2.png"), "D-01：跳过首项后精确抓第 2 项", seenUrls[0]);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// ── 3. D-02：多分支合并去重、无前导逗号、STEP 1.5 去重不丢失 ──
{
  const firstFromEmpty = makeItem(2001, { branch: "" });
  mergeRepeatedItemBranch(firstFromEmpty, "默认分支");
  mergeRepeatedItemBranch(firstFromEmpty, "拓展分支");
  mergeRepeatedItemBranch(firstFromEmpty, "拓展分支");
  mergeRepeatedItemBranch(firstFromEmpty, "");
  ok(
    firstFromEmpty.branch === "默认分支,拓展分支",
    "D-02：空初值合并分支无前导逗号且自动去重",
    firstFromEmpty.branch,
  );

  // 模拟 STEP 1 遍历后走 STEP 1.5 new Map 去重（合并后 continue 不推重复条目）
  const collected: Item[] = [];
  for (const [id, branch] of [
    [3001, "主分支"],
    [3001, "分支B"],
    [3001, ""],
  ] as const) {
    const repeated = collected.find((e) => e.id === id);
    if (repeated) {
      mergeRepeatedItemBranch(repeated, branch);
      continue;
    }
    collected.push(makeItem(id, { branch }));
  }
  const deduped = [...new Map(collected.map((item) => [item.id, item])).values()];
  ok(
    deduped.length === 1 && deduped[0].branch === "主分支,分支B",
    "D-02：STEP 1.5 去重后双分支完整保留",
    deduped[0]?.branch,
  );
}

// ── 4. readCrawlPacing 读取 crawlConcurrency ──
{
  const fakeConfigs = (map: Record<string, unknown>) =>
    ({ getSettings: (k: string) => map[k] }) as unknown as ConfigRepository;

  const custom = readCrawlPacing(fakeConfigs({ crawlMinInterval: 900, crawlConcurrency: 3 }));
  ok(
    custom.minInterval === 900 && custom.maxConcurrent === 3,
    "readCrawlPacing：读取自定义并发数 3",
  );
  const fallback = readCrawlPacing(fakeConfigs({}));
  ok(
    fallback.maxConcurrent === 6 && fallback.minInterval === 750,
    "readCrawlPacing：默认回退 6 / 750",
  );
}

// ── 5. parseClassMaxNumber 按 typeID 选择 .mold.mold-${typeID} .count ──
{
  const makeMockDoc = (counts: Record<string, string>) => ({
    find: (selector: string) => ({
      text: () => counts[selector] ?? "",
    }),
  });
  const doc = makeMockDoc({
    ".mold.mold-1 .count": "物品/方块 (12 条)",
    ".mold.mold-2 .count": "实体 (42 条)",
  });
  ok(parseClassMaxNumber(doc, 1) === 12, "parseClassMaxNumber：typeID=1 读取 .mold-1");
  ok(parseClassMaxNumber(doc, 2) === 42, "parseClassMaxNumber：typeID=2 读取 .mold-2");
  ok(parseClassMaxNumber(doc, 3) === 0, "parseClassMaxNumber：缺失分类返回 0");
  const onlyType2 = makeMockDoc({ ".mold.mold-2 .count": "实体 (7 条)" });
  ok(
    parseClassMaxNumber(onlyType2, 2) === 7,
    "parseClassMaxNumber：mold-1 缺席时 typeID=2 仍可正确取到 7 条",
  );
}

console.log(`\ncrawl: ${passed} passed`);
