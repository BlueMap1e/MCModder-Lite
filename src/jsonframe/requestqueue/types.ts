/**
 * RequestQueue 族的宿主解耦面（Lite 改造——上游各类直接挂 `parent: Mcmodder` 组合根，
 * 这里收窄成最小上下文 + 可注入计时原语）。算法本体逐行忠实上游
 * （Charcoal-Black/Mcmodder @ `81d9885`，取证见 Repos\CRAWL-DESIGN-DRAFT.md §一）；
 * 解耦的目的：队列调度是纯决策，必须能进 logic tests（scripts/logic-tests/requestqueue.ts
 * 用手动时钟驱动）——仓库 GM 垫片是抛错桩，不容真实 GM / setTimeout 依赖。
 */

import type { GmResponseEvent, GmXmlhttpRequestOption } from "$";

/** 进度与错误信息的输出目标（上游 widget/logger/Logger 的方法面；5b 起面板 sink 同型实现） */
export interface Logger {
  log(message: string): void;
  warn(message: string): void;
  success(message: string): void;
  error(message: string): void;
  fatal(message: string): void;
  key(message: string): void;
  scrollToBottom(): void;
}

/** 控制台 sink（上游 McmodderConsole 同款；生产端缺省输出目标） */
export class ConsoleLogger implements Logger {
  log(message: string) {
    console.log(message);
  }

  warn(message: string) {
    console.warn("[WARN] " + message);
  }

  success(message: string) {
    console.log("%c[SUCCESS] " + message, "color: green;");
  }

  error(message: string) {
    console.error("[ERROR] " + message);
  }

  fatal(message: string) {
    console.error("[FATAL] " + message);
  }

  key(message: string) {
    console.log("%c" + message, "color: orchid;");
  }

  scrollToBottom(): void {}
}

/**
 * 备份读写面。生产实现（见 BackupManager.ts 的 `configBackupStore`）读写 ConfigRepository
 * 的 `mcmodderBackup` 键；逻辑测试注入内存 Map。
 */
export interface BackupStore {
  get(id: string): unknown;
  set(id: string, value: unknown): void;
}

/**
 * 队列的宿主上下文：
 * - `createRequest` = Lite 网络层 `Mcmodder.web.createRequest`（全局限速游标 / 日志 /
 *   yxd_token 自动重试自带，不裸 `GM_xmlhttpRequest`）；
 * - `parseItemResponse` = 资料页/编辑页 → Item 的解析钩子（上游内联
 *   `$(resp.responseXML)` + `Utils.parseItem*Document`；Lite 把 jQuery 侧留在这个
 *   生产钩子里，5b 接真实解析器时落位，队列本体保持 DOM 无关）；
 * - `sleep` / `schedule` = 计时原语（生产 = `Utils.sleep` / `setTimeout`）。
 */
export interface RequestQueueContext {
  hostname: string;
  createRequest(
    config: GmXmlhttpRequestOption<"text", unknown>,
  ): Promise<GmResponseEvent<"text", unknown>>;
  parseItemResponse(
    resp: GmResponseEvent<"text", unknown>,
    wantDetail: boolean,
  ): Partial<Item> | null | undefined;
  sleep(ms: number): Promise<void>;
  /** 时钟读取（生产 = `Date.now`；逻辑测试 = 手动时钟——遥测的耗时口径随之可测） */
  now(): number;
  schedule(callback: () => void, ms: number): void;
  backupStore: BackupStore;
}
