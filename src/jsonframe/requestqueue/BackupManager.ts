/**
 * 队列现场备份的门面（上游 src/BackupManager.ts 忠实移植，宿主解耦改造：上游直接读
 * `ConfigRepository`，Lite 注入 {@link BackupStore}）。数据落 GM 存储 `mcmodderBackup`
 * 键下以 `${id}_backup` 为子键的条目——脚本间存储互不可见（IDB 案已证），与上游同名无冲突。
 */

import type { ConfigRepository } from "../../config/ConfigRepository";
import type { BackupStore } from "./types";

export class BackupManager<BackupData> {
  /** 上游同款：备份子键 = `${id}_backup` */
  readonly subKey: string;

  constructor(
    private store: BackupStore,
    id: string,
  ) {
    this.subKey = `${id}_backup`;
  }

  backup(data: BackupData) {
    this.store.set(this.subKey, data);
  }

  hasBackup() {
    return this.restore() != null;
  }

  restore(): BackupData | null {
    return (this.store.get(this.subKey) as BackupData | undefined) ?? null;
  }

  clear() {
    this.store.set(this.subKey, null);
  }
}

/** 生产实现：读写 ConfigRepository 的 `mcmodderBackup` 键（AppStorage 内部键，见 types.d.ts） */
export function configBackupStore(configs: ConfigRepository): BackupStore {
  return {
    get: (id) => configs.get("mcmodderBackup", id),
    set: (id, value) => configs.set("mcmodderBackup", id, value),
  };
}
