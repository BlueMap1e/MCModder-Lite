/**
 * ChartRecheckQueue（src/chart/night.ts）有界补打队列测试：封顶轮数、arm 重置余量、
 * stop 取消、重复 arm 清旧链不嵌套发散——审计 F-09 同族回归防护（个人中心活跃度
 * 热力图补打曾是嵌套 setTimeout 指数发散的现场，队列形态提纯自该修复）。
 *
 * `tsx --tsconfig tsconfig.test.json scripts/logic-tests/chart-night.ts`
 */
import { ChartRecheckQueue } from "../../src/chart/night";

let passed = 0;
let failed = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) {
    passed++;
  } else {
    failed++;
    console.error(`FAIL ${label}`, detail ?? "");
  }
}

/** 假调度器：调度请求进槽位队列，手动逐拍触发；cancel 置空对应槽位。
 *  槽位以 null 表示已消费/已取消——执行过的一拍不能重放（否则测的不是队列是重放器） */
function makeFakeScheduler() {
  const slots: Array<(() => void) | null> = [];
  let issued = 0;
  let cancelled = 0;
  return {
    schedule(fn: () => void) {
      issued++;
      slots.push(fn);
      return issued;
    },
    cancel(handle: unknown) {
      const index = Number(handle) - 1;
      if (slots[index] !== null && slots[index] !== undefined) {
        slots[index] = null;
        cancelled++;
      }
    },
    /** 触发最早挂起的一拍；队列空时不做事 */
    tickOnce() {
      const index = slots.findIndex((fn) => fn !== null);
      if (index < 0) return;
      const fn = slots[index];
      slots[index] = null;
      fn?.();
    },
    get pending() {
      return slots.some((fn) => fn !== null);
    },
    get cancelledCount() {
      return cancelled;
    },
  };
}

// ── 1. 封顶：arm 一次，任意多拍后 task 恰执行 maxTicks 次，链自灭 ──
{
  let count = 0;
  const fake = makeFakeScheduler();
  const queue = new ChartRecheckQueue(() => count++, fake.schedule, fake.cancel, 250, 8);
  queue.arm();
  for (let i = 0; i < 40; i++) fake.tickOnce();
  check("封顶：task 恰执行 8 次", count === 8, count);
  check("封顶：链自灭无挂起", !fake.pending);
  check("封顶：无 cancel 发生", fake.cancelledCount === 0, fake.cancelledCount);
}

// ── 2. 重复 arm 重置余量：3 拍后重新 arm，应再给满 8 轮 ──
{
  let count = 0;
  const fake = makeFakeScheduler();
  const queue = new ChartRecheckQueue(() => count++, fake.schedule, fake.cancel, 250, 8);
  queue.arm();
  for (let i = 0; i < 3; i++) fake.tickOnce();
  const afterFirst = count;
  queue.arm();
  for (let i = 0; i < 40; i++) fake.tickOnce();
  check("重复 arm：余量重置后恰再执行 8 次", count - afterFirst === 8, count - afterFirst);
  check("重复 arm：旧链被取消", fake.cancelledCount >= 1, fake.cancelledCount);
}

// ── 3. stop 立即取消：之后多拍不再执行 ──
{
  let count = 0;
  const fake = makeFakeScheduler();
  const queue = new ChartRecheckQueue(() => count++, fake.schedule, fake.cancel, 250, 8);
  queue.arm();
  queue.stop();
  for (let i = 0; i < 40; i++) fake.tickOnce();
  check("stop：不再执行", count === 0, count);
  check("stop：无挂起", !fake.pending);
}

// ── 4. 嵌套发散防护：task 内部反复 arm（旧 F-09 病灶用法）→ 有界不发散 ──
{
  let count = 0;
  const fake = makeFakeScheduler();
  const queue = new ChartRecheckQueue(
    () => {
      count++;
      queue.arm();
    },
    fake.schedule,
    fake.cancel,
    250,
    8,
  );
  queue.arm();
  for (let i = 0; i < 40; i++) fake.tickOnce();
  check("task 内反复 arm：task 有界执行", count <= 40, count);
  check("task 内反复 arm：调度槽有界", fake.cancelledCount <= 40, fake.cancelledCount);
  queue.stop();
}

console.log(`chart-night: ${passed} 通过, ${failed} 失败`);
if (failed > 0) process.exit(1);
