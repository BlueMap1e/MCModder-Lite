/**
 * 限流信号分类遥测（Lite 增补，上游无——2026-11-30 标定方案 §六.6 A 段）。
 *
 * 背景：爬取间隔的默认值（上游 750ms）是经验值而非实验结论，Lite 用「真实导出梯度标定」
 * 找限流膝盖——本模块把每一次爬取响应分类成「是否携带限流信号」，聚合计数后在任务结束
 * 打一条汇总，B 段标定据此读数。只作用于队列流量（爬取本身），不触碰全局网络面。
 *
 * 信号优先级从强到弱，一次响应只记一条：
 * - `rate429`：HTTP 429（限流的标准形态，上游按 30 倍退避重试）；
 * - `reloadGate`：响应正文携带 Discuz 洪控页标题「页面重载开启」（bbs 实证过的站点侧
 *   软门；WAF 层若启用同款拦截，主站响应同样会命中）；
 * - `emptyDoc`：200 但无 responseXML——队列解析全靠它，缺席即解析面异常（偏离⑭：
 *   301 不计——真实站点失效资料 = 301 重定向（redirect: manual 下队列直接见 301、
 *   无文档体），是推断/详查的既定「已失效」语义而非限流/异常；原 2xx/301 口径会把
 *   每次正常落空误记成限流信号，B 段标定读数被污染）；
 * - `stall`：派发到响应超过 15s——慢到不像正常 RTT，视为疑似被排队/压制。
 */

import type { GmResponseEvent } from "$";

export type ThrottleSignalKind = "rate429" | "reloadGate" | "emptyDoc" | "stall";

export interface ThrottleSignal {
  kind: ThrottleSignalKind;
  detail: string;
}

/** 慢响应判定的门槛（ms）。放宽取值，只抓「明显被压」的形态，避免把正常 RTT 计入 */
export const STALL_THRESHOLD_MS = 15_000;

const SIGNAL_LABELS: Record<ThrottleSignalKind, string> = {
  rate429: "HTTP 429",
  reloadGate: "重载门页",
  emptyDoc: "无 responseXML",
  stall: "慢响应",
};

export function classifyThrottleSignal(
  resp: GmResponseEvent<"text", unknown>,
  elapsedMs: number,
): ThrottleSignal | null {
  if (resp.status === 429) {
    return { kind: "rate429", detail: `HTTP 429，耗时 ${elapsedMs}ms` };
  }
  if (typeof resp.responseText === "string" && resp.responseText.includes("页面重载开启")) {
    return { kind: "reloadGate", detail: `正文命中 Discuz 洪控页标记，耗时 ${elapsedMs}ms` };
  }
  if (resp.status === 200 && !resp.responseXML) {
    return { kind: "emptyDoc", detail: `status 200 但 responseXML 缺席` };
  }
  if (elapsedMs > STALL_THRESHOLD_MS) {
    return { kind: "stall", detail: `派发到响应 ${elapsedMs}ms` };
  }
  return null;
}

export function formatThrottleSignal(signal: ThrottleSignal): string {
  return `${SIGNAL_LABELS[signal.kind]}（${signal.detail}）`;
}

export function formatThrottleSummary(counts: Record<ThrottleSignalKind, number>): string | null {
  const parts = (Object.keys(counts) as ThrottleSignalKind[])
    .filter((kind) => counts[kind] > 0)
    .map((kind) => `${SIGNAL_LABELS[kind]}×${counts[kind]}`);
  if (!parts.length) return null;
  return `限流信号汇总：${parts.join("、")}`;
}
