/**
 * ScheduleRequestUtils 调度器逻辑测试（审计 F1 修复的行为探针，2026-12-06）。
 *
 * 被测对象 = src/schedulerequest/ScheduleRequestUtils.ts 的 check()/scheduleNext()：
 * - 本账号到期待办：执行；run 内自续期的新待办在清理后存活（@warning 的重读语义）；
 * - 他账号（含登出 currentUID = 0）到期待办：到期即清、不执行——旧病灶 = 既不执行也
 *   不移除，scheduleNext 按已到点把延迟夹到 0，setTimeout(0) 死循环空转（审计 F1，
 *   登出/换账号即触发）；
 * - 空转断路：清完后列表为空时不再挂任何定时器；
 * - 未到期待办：任何归属下都不动，定时器按正延迟重挂；
 * - 不限定用户（userID 缺省 / 0）的到期待办：登出态也执行。
 *
 * 计时：调度器把「下一轮 check」挂在 window.setTimeout 上，Node 下以记录式桩替换
 * （只登记、不自动触发——任何执行都由测试显式调 check()），延迟断言直接读登记值。
 * 运行 `npx tsx --tsconfig tsconfig.test.json scripts/logic-tests/schedulerequest.ts`。
 */

import type { ConfigRepository } from "../../src/config/ConfigRepository.ts";
import type { Mcmodder } from "../../src/Mcmodder.ts";
import { ScheduleRequestType } from "../../src/schedulerequest/ScheduleRequestType.ts";
import { ScheduleRequestUtils } from "../../src/schedulerequest/ScheduleRequestUtils.ts";

// window 桩：scheduleNext 在运行期触碰 window.setTimeout/clearTimeout（src 浏览器纯性
// 约定：模块作用域不触碰），Node 下先立桩再跑；只登记不触发。
const timers: { at: number; fn: () => void }[] = [];
(globalThis as { window?: unknown }).window = {
  setTimeout: (fn: () => void, ms: number) => {
    timers.push({ at: Date.now() + ms, fn });
    return timers.length;
  },
  clearTimeout: () => {},
};

let passed = 0;
function ok(cond: unknown, name: string, detail = ""): asserts cond {
  if (!cond) throw new Error(`FAIL ${name}${detail ? " —— " + detail : ""}`);
  passed++;
  console.log(`  PASS ${name}`);
}

const USER_A = 111;
const USER_B = 222;

/** 假上下文：配置仓只用 getAll/setAll 两个口存取待办列表，直连内存 Map */
function makeHarness(currentUID: number, onRun?: (list: ScheduleRequestUtils) => void) {
  const store = new Map<string, unknown>();
  const configs = {
    getAll: (item: string) => store.get(item),
    setAll: (item: string, value: unknown) => void store.set(item, value),
  } as unknown as ConfigRepository;
  const parent = { currentUID, configRepository: configs } as unknown as Mcmodder;
  const utils = new ScheduleRequestUtils(parent);
  const task = new (class extends ScheduleRequestType {
    ran = 0;
    override readonly priority = 10;
    override run(list: ScheduleRequestUtils) {
      this.ran++;
      onRun?.(list);
    }
  })(parent);
  // 直接装配被测任务表，绕开 addRequestType 的 CONFIG/ALWAYS init 副作用（本卷不测注册触发）
  (utils as unknown as { requestData: Record<string, ScheduleRequestType> }).requestData[
    "autoCheckin"
  ] = task;
  const seed = (entry: Partial<ScheduleRequest>) => {
    store.set("scheduleRequestList", [
      {
        time: Date.now() - 1000,
        todo: "autoCheckin",
        userID: undefined,
        priority: 10,
        id: "seed0",
        ...entry,
      },
    ]);
  };
  const list = (): ScheduleRequest[] =>
    (store.get("scheduleRequestList") as ScheduleRequest[]) ?? [];
  return { utils, task, seed, list };
}

// ── 1. 他账号到期待办：到期即清、不执行、不再挂定时器（F1 空转断路）─────────────
{
  const { utils, task, seed, list } = makeHarness(USER_B);
  seed({ userID: USER_A, id: "aaa" });
  utils.check();
  ok(task.ran === 0, "他账号到期任务不执行");
  ok(
    list().length === 0,
    "他账号到期待办到期即清（旧病灶：既不执行也不移除）",
    JSON.stringify(list()),
  );
  ok(
    timers.length === 0,
    "清空后不再挂任何定时器（setTimeout(0) 空转断路）",
    JSON.stringify(timers),
  );
}

// ── 2. 登出态（currentUID = 0）：属主到期待办同样到期即清 ──────────────────────
{
  const { utils, task, seed, list } = makeHarness(0);
  seed({ userID: USER_A, id: "aaa" });
  utils.check();
  ok(task.ran === 0, "登出态不执行属主任务");
  ok(list().length === 0, "登出态属主到期待办到期即清");
  ok(timers.length === 0, "登出态清空后同样零定时器");
}

// ── 3. 本账号到期待办：执行；run 内自续期的新待办在清理后存活 ──────────────────
{
  const { utils, task, seed, list } = makeHarness(USER_A, (l) =>
    l.create(Date.now() + 60_000, "autoCheckin", USER_A),
  );
  timers.length = 0;
  seed({ userID: USER_A, id: "aaa" });
  utils.check();
  ok(task.ran === 1, "本账号到期任务执行");
  const after = list();
  ok(
    after.length === 1 && after[0].id !== "aaa",
    "run 内自续期的新待办在清理后存活（@warning 重读语义）",
    JSON.stringify(after),
  );
  ok(
    timers.length > 0 && Math.max(...timers.map((t) => t.at)) > Date.now() + 30_000,
    "重排定时器指向续期时刻（正延迟）",
  );
}

// ── 4. 未到期的他账号待办：不动，定时器按正延迟重挂 ────────────────────────────
{
  const { utils, task, seed, list } = makeHarness(USER_B);
  timers.length = 0;
  seed({ userID: USER_A, id: "future", time: Date.now() + 3_600_000 });
  utils.check();
  ok(list().length === 1 && list()[0].id === "future", "未到期的他账号待办不动");
  ok(task.ran === 0, "未到期不执行");
  ok(timers.length > 0, "按未到期时刻重挂定时器（非 0 延迟）");
}

// ── 5. 不限定用户的到期待办（userID 缺省 / 0）：登出态也执行 ───────────────────
{
  const { utils, task, seed, list } = makeHarness(0);
  timers.length = 0;
  seed({ userID: undefined, id: "any" });
  utils.check();
  ok(task.ran === 1, "userID 缺省 = 不限定用户，登出态也执行");
  ok(list().length === 0, "执行后无续期即移除");
}
{
  const { utils, task, seed, list } = makeHarness(0);
  timers.length = 0;
  seed({ userID: 0, id: "any0" });
  utils.check();
  ok(task.ran === 1, "userID = 0 同样视为不限定用户");
  ok(list().length === 0, "执行后移除");
}

// ── 6. 老用户残留的已裁撤未知任务键：不崩溃、自动清理、不阻断后续正常任务 ───────
{
  const { utils, task, list } = makeHarness(USER_A, (l) =>
    l.create(Date.now() + 60_000, "autoCheckin", USER_A),
  );
  timers.length = 0;
  (utils as unknown as { configs: { setAll: (k: string, v: unknown) => void } }).configs.setAll(
    "scheduleRequestList",
    [
      {
        time: Date.now() - 2000,
        todo: "legacyRemovedTask",
        userID: USER_A,
        priority: 0,
        id: "legacy1",
      },
      {
        time: Date.now() - 1000,
        todo: "autoCheckin",
        userID: USER_A,
        priority: 10,
        id: "checkin1",
      },
    ],
  );
  utils.run("legacyRemovedTask" as keyof ScheduleRequestTypes);
  utils.check();
  ok(task.ran === 1, "未知任务在前不阻断后续 autoCheckin 执行");
  const after = list();
  ok(
    after.length === 1 && after[0].todo === "autoCheckin",
    "未知到期任务被自动清掉，仅保留 autoCheckin 新排期",
    JSON.stringify(after),
  );
}

// ── 7. 未到期的已裁撤未知任务键：一并清理且不挂多余定时器 ───────────────────────
{
  const { utils, task, seed, list } = makeHarness(USER_A);
  timers.length = 0;
  seed({
    todo: "legacyFutureTask" as keyof ScheduleRequestTypes,
    userID: USER_A,
    time: Date.now() + 3_600_000,
    id: "legacyFuture",
  });
  utils.check();
  ok(task.ran === 0, "未注册的未来任务不执行");
  ok(list().length === 0, "未到期的未知任务键也被一并清理", JSON.stringify(list()));
  ok(timers.length === 0, "清理未知任务后列表为空，不再挂定时器");
}

console.log(`schedulerequest：${passed} 断言全过`);
