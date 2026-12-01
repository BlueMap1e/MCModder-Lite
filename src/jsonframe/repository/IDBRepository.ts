import Dexie from "dexie";
import type { EntityTable } from "dexie";
import type { AppRepository } from "./AppRepository";

/**
 * `AppRepository` 的 IndexedDB 形态实现（基于 Dexie）。
 *
 * # 存储结构
 * 同一数据库（`McmodderLite`）下按 `tableName` 分表。每行 = 一条数据 + 两个内部字段：
 * - `_filename`：该行所在文件的文件名（Dexie 索引，用于按文件筛选）；
 * - `_primaryKey`：Dexie 建表字符串的第一项（外层的 `primary key`，自增——写入方
 *   不供键，由 IDB 键生成器分配；v1 曾漏 `++` 致全量写入 DataError，见
 *   `purgeLegacyBrokenDatabase` 注释）。
 * 构造时传入的 `indexedKeys` 会作为额外索引加入建表 schema。
 *
 * # 文件语义（重要）
 * 文件名本身不在 IndexedDB 中登记 —— `createFile` 只把文件名记入内存数组 `tempFiles`，
 * 直到 `write` 真正写入数据后，文件名才会体现在 `listFilename` 的结果里；空文件被删除或
 * 从未写入时不会出现在列表中。`listFilename` 返回「库中出现的文件名」与 `tempFiles` 的并集。
 *
 * # 性能取舍
 * 相比 `GMStorageRepository` 的整存整取，本实现可按 `_filename` 精准删读，且借助
 * `_primaryKey` 支持逐行增删，适合数据量大、需要频繁单条读写的场景。
 */
export class IDBRepository<T extends object> implements AppRepository<T> {
  protected readonly db;
  protected readonly version;
  /** Dexie 表句柄：行类型为 `IndexedType<IDBInsertType<T>>`（叠加 `_primaryKey` 与 `_filename`） */
  protected table?: EntityTable<IndexedType<IDBInsertType<T>>, "_primaryKey", IDBInsertType<T>>;
  /** 建表用列定义串，形如 `"_primaryKey, _filename, <indexedKeys 逗号连接>"` */
  private readonly columns;
  private readonly tableName: string;
  /** 已登记但尚未落盘的文件名（`createFile` 写入；`write` 落盘后仍保留登记——空文件语义
   *  依赖它，故 `listFilename` 必须按集合去重，见该方法注释） */
  private tempFiles: string[] = [];

  /** 库名刻意与上游「Mcmodder」不同（2026-11-29）：上游与 Lite 并装时共用同名库，
   *  v1 schema 由先建库的一方定格，后建方（表集不同）的读写会以 DataError 等形式
   *  崩坏（真机实证）。Lite 用自有命名空间，互不踩踏；代价是与上游的 IDB 数据
   *  不互通（本来也不互通——表集就不同）。 */
  protected static readonly databaseName = "McmodderLite";
  private static readonly versionNumber = 2;

  /**
   * @param tableName 本仓储对应的表名。
   * @param indexedKeys 除 `_filename` 外需要建立的额外索引字段名。
   */
  constructor(tableName: string, indexedKeys: string[]) {
    this.db = new Dexie(IDBRepository.databaseName);
    // 主键 `++_primaryKey` 必须自增（2026-11-30 修 DataError，全案见 purgeLegacyBrokenDatabase
    // 注释）：写入路径从不供键（purifyData 白名单还会剥掉内部键），非自增主键下首写必
    // DataError。上游同段漏 `++`，与上游自己的注释「primary key，自增」相悖，属笔误；
    // Lite 有意偏离上游此处让实现追平其注释声明（对账时本字段建表行为与上游不同）。
    this.columns = ["++_primaryKey", "_filename", ...indexedKeys].join(", ");
    this.version = this.db.version(IDBRepository.versionNumber);
    this.tableName = tableName;
  }

  /** 子类可覆写以登记额外表（默认仅当前表），返回 `表名 → schema` 映射 */
  protected getSchema() {
    return {
      [this.tableName]: this.columns,
    };
  }

  /**
   * 初始化：按 schema 建表并取得表句柄，随后清退 v1 半成品坏库（见下）。
   */
  async init() {
    this.version.stores(this.getSchema());
    this.table = this.db.table(this.tableName);
    await this.purgeLegacyBrokenDatabase();
  }

  /**
   * v1 半成品坏库清退（2026-11-30）。
   *
   * # 坏库成因（上游同病，真机复现）
   * v1 建表串把主表主键 `_primaryKey` 声明成非自增（上游同段漏 `++`，与上游自己的
   * 注释「primary key，自增」相悖），而写入路径从不供键 → 建库以来任何写操作必然
   * DataError 且事务回滚。**坏库可证恒空**——主表/图标表从未成功落过一行，整库删除
   * 不丢任何数据。
   *
   * # 为什么删除重建
   * Dexie 不支持原地改既有表的主键（UpgradeError「Not yet support for changing
   * primary key」，双引擎实证）；又因写入恒败，不存在需要保留的迁移数据。
   *
   * # 检测手段：原生 IDB 读实际 schema
   * 主表 `autoIncrement === false` 即坏库（修复后必自增）。不用
   * `indexedDB.databases().version` 判版——Dexie 的声明版本与实际 IDB 版本是 ×10
   * 内部映射（声明 1 = 实际 10），依赖它必然测空。检测自身的 `indexedDB.open` 不声明
   * 版本（同版本重开不触发升级）；删除用静态 `Dexie.delete`——实例 `db.delete()` 后
   * 复用会报 DatabaseClosedError（双引擎实证）。
   */
  private async purgeLegacyBrokenDatabase() {
    try {
      const exists = (await indexedDB.databases()).some(
        (d) => d.name === IDBRepository.databaseName,
      );
      if (!exists) return;
      const broken = await new Promise<boolean>((resolve) => {
        const req = indexedDB.open(IDBRepository.databaseName);
        req.onsuccess = () => {
          const conn = req.result;
          let broken = false;
          try {
            if (Array.from(conn.objectStoreNames).includes(this.tableName)) {
              broken =
                conn.transaction(this.tableName, "readonly").objectStore(this.tableName)
                  .autoIncrement === false;
            }
          } catch {
            // 表不可读按非坏库处理（保守）：缺表/异形库交给 Dexie 自身升级链兜底
          }
          conn.close();
          resolve(broken);
        };
        req.onerror = () => resolve(false);
      });
      if (broken) await Dexie.delete(IDBRepository.databaseName);
    } catch {
      // 检测面不可用（如 databases() 缺席）→ 放行；坏库病征经既有错误通道暴露
    }
  }

  /**
   * 列出全部文件名：库中实际出现过的 `_filename` 与内存 `tempFiles` 的并集（按集合语义去重）。
   *
   * 同一文件名可以同时出现在两处，这不是脏数据：爬取链 STEP 4 是
   * `createFile`（登记 tempFiles，让「抓完 0 条的空文件」也能列出来）→ `write`（落盘成库行），
   * 而 `write` 有意不清 tempFiles 登记（见字段注释）。并集不去重时下拉列表会出现同名双项，
   * 又因 tempFiles 是内存态，只有刷新页面才归一——2026-12-01 真机报告「从模组导入成功后
   * 文件名一上一下、点击效果相同」即此；双引擎回归探针 e2e `probe-jf-idb-listdup.mjs`。
   */
  async listFilename() {
    const existFiles = await this.table!.orderBy("_filename").uniqueKeys();
    return [...new Set([...(existFiles as string[]), ...this.tempFiles])];
  }

  /**
   * 新建空文件：仅登记文件名到内存，不落盘（见类注释「文件语义」）。
   * 同步实现，async 仅为满足 AppRepository 的 Promise 契约，见接口头注释。
   */
  // eslint-disable-next-line @typescript-eslint/require-await
  async createFile(filename: string) {
    this.tempFiles.push(filename);
  }

  /** 删除指定文件的所有行，并从内存登记表中移除该文件名 */
  async deleteFile(filename: string) {
    await this.table!.where("_filename").equals(filename).delete();
    this.tempFiles = this.tempFiles.filter((e) => e !== filename);
  }

  /** 读回指定文件的全部行（保持插入/主键顺序） */
  async read(filename: string) {
    return await this.table!.where("_filename").equals(filename).toArray();
  }

  /**
   * 覆写指定文件的全部数据：先删除该文件旧行，再为每条数据带上 `_filename` 后批量写入。
   *
   * 注意：文件已在 `listFilename` 登记过（无论来自库中行还是 `tempFiles`）时不重复
   * 登记——重复 push 会让下拉列表出现同名双项（上游同款瑕疵，2026-11-29 修）。
   */
  async write(filename: string, data: T[]) {
    const dataWithFile = data.map((e) => Object.assign(e, { _filename: filename }));
    await this.table!.where("_filename").equals(filename).delete();
    await this.table!.bulkPut(dataWithFile);
  }
}
