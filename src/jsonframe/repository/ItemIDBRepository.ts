import { type EntityTable } from "dexie";
import { IDBRepository } from "./IDBRepository";
import { Utils } from "../../Utils";
import type { ItemRepository } from "./ItemRepository";

/**
 * `ItemRepository` 的 IndexedDB 形态。
 *
 * # 痛点与拆表设计
 * 物品数据最重的部分是 `smallIcon`/`largeIcon`（Base64 图标），而检索、编辑列表等场景
 * 往往只需要文字字段。IndexedDB 又无法只读取某几列、必须整行取回，图标混在主表会让每次
 * 查询都拖回大量无用字节。因此把图标**拆到独立的 `mcmodderIconStorage` 表**：
 *
 * - 主表 `mcmodderJsonStorage`：存物品的文字字段（不含图标）；
 * - 图标表 `mcmodderIconStorage`：以自增主键为行 id，`itemPrimaryKey` 指向主表行，
 *   图标以 Blob 形式保存；
 * - 主表行与图标行之间通过主表行的 `_primaryKey` 一一对应（写入时用同一索引生成）。
 *
 * # 写入路径（write）
 * 图标转换（Base64 → Blob）在事务**之外**完成：`prepareIconRows` 逐条浅拷贝主表行、
 * 剥掉 `smallIcon`/`largeIcon`（不改动调用方正在编辑的对象），并把图标转成 Blob 后按
 * `index` 与行对齐。事务里只做 IDB 操作：分片删除该文件旧的图标行 → 删除旧主表行 →
 * 分片 `bulkPut(..., { allKeys: true })` 写主表行，并用回传的主键立即配对 `bulkAdd`
 * 图标行。`allKeys` 直接给出主键，省掉了「写完再整表读回一次」的全量克隆与第二次写入。
 * 所有分片共用同一事务，任一分片失败（例如配额不足）时整个文件的写入都会回滚，不会
 * 残留「主表写了、图标没写」的半成品。
 *
 * # 删除路径（deleteFile）
 * 主表行与对应图标行在同一事务里一起删除，避免图标行变成永远读不到的孤儿（父类只删主表）。
 *
 * # 读取路径（read / readByPrimaryKeys / readByItems）
 * 分别「按文件 / 按主键 / 按已带主键的条目」取主表行，再分片批量取对应图标，最后把
 * Base64 图标合并回条目再返回。主表 + 图标的多次分片读取在同一读事务快照内完成；
 * Blob → Base64 的转换限并发（见 `maxBatchSize`），避免一次性起上万个 `FileReader`。
 *
 * # 来源
 * 以上分片 / 预转换 / 配对写法移植自上游 `9abc30d`（2026-12-02 对账轮次）。上游用的是它
 * 新拆出的通用 `RequestQueue.runTasks` 做并发器；Lite 的队列已分叉（偏离⑩⑮⑯⑰），不跟
 * 那笔重命名重构，改用本类自带的 `mapConcurrent`（十余行，语义等价）。
 */
export class ItemIDBRepository extends IDBRepository<Item> implements ItemRepository<number> {
  private static readonly tableName = "mcmodderJsonStorage";
  private static readonly indexedKeys = /* ["id", "registerName", "metadata", "name",
    "englishName", "creativeTabName", "branch", "OredictList"] */ [];

  private static readonly iconTableName = "mcmodderIconStorage";

  /**
   * 图标 Blob → Base64（以及写入前的 Base64 → Blob）的并发上限。
   * `FileReader` 本身并不并行，限的是「同时在飞的 reader + 各自的中间字符串」数量：
   * 一次起上万个 reader 会把峰值内存推到 OOM。
   */
  private static readonly maxBatchSize = 16;

  /** 图标表句柄：`_primaryKey` 自增，`itemPrimaryKey` 索引指向主表行 */
  protected iconTable?: EntityTable<IndexedType<ItemIcon>, "_primaryKey", ItemIcon>;

  constructor() {
    super(ItemIDBRepository.tableName, ItemIDBRepository.indexedKeys);
  }

  /** 覆写 schema：在父类主表之外，额外登记图标表 `++_primaryKey, itemPrimaryKey` */
  protected override getSchema() {
    return {
      [ItemIDBRepository.iconTableName]: "++_primaryKey, itemPrimaryKey",
      ...super.getSchema(),
    };
  }

  /**
   * 初始化：完成父类建表 + v1 坏库清退后，再取得图标表句柄。
   * 父类 init 的清退段是真异步（原生 IDB 读库判定），必须 await——清退未完成时
   * 开写会把坏库残骸卷进首个事务。
   */

  override async init() {
    await super.init();
    this.iconTable = this.db.table(ItemIDBRepository.iconTableName);
  }

  /**
   * 覆写文件的全部条目（拆表写入，见类注释「写入路径」）。
   *
   * 图标转换在事务外完成（见 `prepareIconRows`），事务里只做 IDB 读写；主表与图标表的
   * 删除/写入都在同一个事务里，且各自按 `chunkSize` 分片，任一分片失败都会抛出并让整个
   * 事务回滚。
   *
   * @param filename 目标文件名。
   * @param data 待写入的 `Item[]`（含 `smallIcon`/`largeIcon` Base64）。
   * @param onProgress 可选的写入进度回调（`0` ~ `1`）：图标转换占前半段，事务内
   *                   删除旧行 + 写入新行占后半段（按行数折算）。
   */
  override async write(filename: string, data: Item[], onProgress?: (progress: number) => void) {
    // 事务外预转换：`base642Blob` 目前是同步的，但它随时可能换成 FileReader 之类的异步
    // 实现，而 Dexie 事务里 await 非 Dexie 的 Promise 会让事务提前提交、后续写入落到
    // 事务之外。
    const { rows, iconBlobs, fail } = await this.prepareIconRows(filename, data, (progress) =>
      onProgress?.(progress * 0.5),
    );

    try {
      await this.writeTransaction([this.table!, this.iconTable!], async () => {
        const itemPrimaryKeys = await this.table!.where("_filename").equals(filename).primaryKeys();
        // 后半段进度：删除旧图标行与写入新行都按行数计入，删除阶段停在整体进度的一半
        const dbTotal = itemPrimaryKeys.length + rows.length;
        let dbCompleted = 0;
        const reportDbProgress = () => {
          if (dbTotal > 0) onProgress?.(0.5 + (dbCompleted / dbTotal) * 0.5);
        };

        await this.runInChunks(itemPrimaryKeys, async (keys) => {
          await this.iconTable!.where("itemPrimaryKey").anyOf(keys).delete();
          dbCompleted += keys.length;
          reportDbProgress();
        });
        await this.table!.where("_filename").equals(filename).delete();

        await this.writeRowsWithIcons(rows, iconBlobs, (count) => {
          dbCompleted += count;
          reportDbProgress();
        });
      });
    } catch (error) {
      // 任一分片失败都会走到这里；重新抛出才能让 Dexie 回滚整个事务（含此前已成功写入的分片）
      if (ItemIDBRepository.isQuotaError(error)) {
        Utils.commonMsg("磁盘空间或浏览器存储配额不足，无法导入物品资料...", false);
      } else {
        Utils.commonMsg("将物品资料写入数据库时遇到了未知错误...", false);
      }
      throw new Error(String(error), {
        // 全部回滚
        cause: error,
      });
    }

    // 事务成功：把进度补满（转换阶段与分片写入的折算可能有舍入误差）
    onProgress?.(1);

    // 图标解析失败不影响落盘（坏图标按缺失处理），因此等事务成功后再提示
    if (fail.size > 0) {
      let list = [...fail]
        .slice(0, 5)
        .map((e) => e + 1)
        .join(", ");
      if (fail.size > 5) list += ", ...";
      Utils.commonMsg(
        `有 ${fail.size.toLocaleString()} 个物品资料的图标导入失败了，` +
          `请检查这些图标的 Base64 编码是否规范... (出现问题的资料序号: ${list})`,
        false,
      );
    }
  }

  /**
   * 写入前的图标预转换（纯内存，不碰数据库）。
   *
   * 逐条**浅拷贝**主表行并剥掉 `smallIcon`/`largeIcon`（不能直接改调用方的对象，否则表格里
   * 正在编辑的数据会丢图标），同时把两个 Base64 图标转成 Blob，结果与行按同一 `index` 对齐。
   * 单个图标解析失败只记入 `fail`，不影响其它图标，也不影响该行落盘。
   *
   * # 为什么分片 + 让出主线程
   * `base642Blob` 是同步的 CPU 操作，上万条数据整段跑完会冻住主线程：加载遮罩画不出来，
   * 进度条也不会有任何变化。因此按 `chunkSize` 切片后限并发执行，每片跑完
   * `await Utils.sleep(0)` 让出一次主线程（绘制机会）。转换全程都在事务之外，
   * 让出主线程不会影响 Dexie 事务的提交时机。
   *
   * @param filename 目标文件名，写入拷贝出来的 `_filename` 字段。
   * @param data 待写入的条目。
   * @param onProgress 可选的转换进度回调（`0` ~ `1`），按已落地的分片数汇报。
   * @returns `rows` 不含图标的纯文字行；`iconBlobs` 与 `rows` 下标对齐的图标 Blob；
   *          `fail` 图标解析失败的条目下标。
   */
  private async prepareIconRows(
    filename: string,
    data: Item[],
    onProgress?: (progress: number) => void,
  ) {
    const rows = new Array<IDBInsertType<Item>>(data.length);
    const iconBlobs = new Array<Pick<ItemIcon, "smallIcon" | "largeIcon">>(data.length);
    const fail = new Set<number>();

    const convert = (base64: string) => {
      try {
        return Utils.base642Blob(base64, "image/png");
      } catch (error) {
        console.warn("[Mcmodder] 物品图标解析失败: ", error);
        return undefined;
      }
    };

    /** 转换一片（同步完成），随后让出主线程，让遮罩与进度条有机会重绘 */
    const convertChunk = async (indices: number[]) => {
      for (const index of indices) {
        const item = data[index];
        const row = IDBRepository.toStorageRow(item, filename);
        delete row.smallIcon;
        delete row.largeIcon;
        rows[index] = row;

        const blobs: Pick<ItemIcon, "smallIcon" | "largeIcon"> = {};
        if (item.smallIcon) {
          const smallIcon = convert(item.smallIcon);
          if (smallIcon) blobs.smallIcon = smallIcon;
          else fail.add(index);
        }
        if (item.largeIcon) {
          const largeIcon = convert(item.largeIcon);
          if (largeIcon) blobs.largeIcon = largeIcon;
          else fail.add(index);
        }
        iconBlobs[index] = blobs;
      }
      await Utils.sleep(0);
      return null as unknown;
    };

    const chunks = ItemIDBRepository.splitIntoChunks(
      data.map((_, index) => index),
      this.chunkSize,
    );
    let completed = 0;
    await ItemIDBRepository.mapConcurrent(
      chunks,
      ItemIDBRepository.maxBatchSize,
      async (indices) => {
        await convertChunk(indices);
        completed += indices.length;
        onProgress?.(data.length ? completed / data.length : 1);
      },
    );
    onProgress?.(1);
    return { rows, iconBlobs, fail };
  }

  /**
   * 事务内：分片写主表行，并用 `bulkPut(..., { allKeys: true })` 回传的主键立即配对写入
   * 对应分片的图标行。两表按 `index` 一一对应，因此始终同步落盘（失败即整体回滚）。
   *
   * @param rows 不含图标的文字行（已带 `_filename`）。
   * @param iconBlobs 与 `rows` 下标对齐的图标 Blob。
   * @param onWritten 可选的进度回调：每片落盘后汇报本片写入的行数。
   */
  private async writeRowsWithIcons(
    rows: IDBInsertType<Item>[],
    iconBlobs: Pick<ItemIcon, "smallIcon" | "largeIcon">[],
    onWritten?: (count: number) => void,
  ) {
    for (let offset = 0; offset < rows.length; offset += this.chunkSize) {
      const rowChunk = rows.slice(offset, offset + this.chunkSize);
      const iconChunk = iconBlobs.slice(offset, offset + this.chunkSize);
      // `allKeys` 按入参顺序回传主键，省掉「写完再整表读回」那一次全量克隆
      const primaryKeys = await this.table!.bulkPut(rowChunk, { allKeys: true });
      await this.iconTable!.bulkAdd(
        iconChunk.map((blobs, index) => ({
          itemPrimaryKey: primaryKeys[index],
          ...blobs,
        })),
      );
      onWritten?.(rowChunk.length);
    }
  }

  /**
   * 覆写删除：主表行与对应图标行必须一起删。
   *
   * 父类只删主表行，图标行会变成永远读不到、也再没人删的孤儿（每次「删除文件」都会把整份
   * 图标 Blob 永久留在库里）。重命名流程是「读 → 删旧名 → 写新名」，孤儿图标还会与重新
   * 写入的图标同键重复，读回时把同一批 Blob 拉两遍。
   *
   * @param filename 目标文件名。
   */
  override async deleteFile(filename: string) {
    await this.writeTransaction([this.table!, this.iconTable!], async () => {
      const itemPrimaryKeys = await this.table!.where("_filename").equals(filename).primaryKeys();
      await this.runInChunks(itemPrimaryKeys, (keys) =>
        this.iconTable!.where("itemPrimaryKey").anyOf(keys).delete(),
      );
      await super.deleteFile(filename);
    });
  }

  /**
   * 读回某文件的全部条目，并把图标从图标表合并回每条数据后返回。
   *
   * @param filename 目标文件名。
   * @param onProgress 可选的读取进度回调（`0` ~ `1`），目前只覆盖图标回填阶段；
   *                   文字字段的分页读取发生在图标之前，此时进度停在 0。
   */
  override async read(filename: string, onProgress?: (progress: number) => void) {
    const { items, icons } = await this.readTransaction(
      [this.table!, this.iconTable!],
      async () => {
        const items = await super.readRaw(filename);
        const icons = await this.getItemIconsByItems(items);
        return { items, icons };
      },
    );
    return await this.combineItemAndIcons(items, icons, onProgress);
  }

  /** 读取某文件的「检索面」：仅返回主表文字字段（不带图标、不含仓储内部字段），供搜索/列表快速读取 */
  async readSearchText(filename: string) {
    return await super.read(filename);
  }

  /** 读取某文件的「检索面」及其仓储主键，主键与物品数据分开返回 */
  async readSearchEntries(filename: string) {
    const rows = await this.readRaw(filename);
    return rows.map((row) => ({
      primaryKey: row._primaryKey,
      item: IDBRepository.toPublicData(row),
    }));
  }

  /**
   * 按主键批量读取并补回图标。
   *
   * @param itemPrimaryKeys 主表行 `_primaryKey` 数组；不存在的行对应位置返回 undefined。
   */
  async readByPrimaryKeys(itemPrimaryKeys: number[]) {
    const { items, icons } = await this.getItemIconsByPrimaryKeys(itemPrimaryKeys);
    return await this.combineItemAndIcons(items, icons);
  }

  /**
   * 按主键批量取「主表行 + 对应图标」（分片读取，主表与图标在同一读事务快照内）。
   * 用 `rawKeys` 逐个标记哪些主键在库中不存在（置 null），以便结果与入参对齐。
   */
  async getItemIconsByPrimaryKeys(itemPrimaryKeys: number[]) {
    return await this.readTransaction([this.table!, this.iconTable!], async () => {
      const rawItems = await this.mapInChunks(itemPrimaryKeys, (keys) => this.table!.bulkGet(keys));
      const rawKeys = [...itemPrimaryKeys] as (number | null)[];
      rawItems.forEach((item, index) => {
        if (item === undefined) {
          rawKeys[index] = null;
        }
      });
      const items = rawItems.filter((item) => item !== undefined);
      const keys = rawKeys.filter((key) => key !== null);
      const icons = await this.readIcons(keys);
      return { items, icons };
    });
  }

  /**
   * 按已带主键的条目批量补回图标。
   *
   * @param items 形如 `IndexedType<Item>[]` 的条目数组（须带 `_primaryKey`）。
   */
  async readByItems<T extends IndexedType<Item>[]>(items: T) {
    const icons = await this.readTransaction([this.iconTable!], () =>
      this.getItemIconsByItems(items),
    );
    return await this.combineItemAndIcons(items, icons);
  }

  /** 按条目列表的主键，从图标表分片批量取出对应图标 */
  async getItemIconsByItems<T extends IndexedType<Item>[]>(items: T) {
    const keys = items.map((item) => item._primaryKey);
    return await this.readIcons(keys);
  }

  /** 底层：按主键数组分片批量读图标行（每片一次 `anyOf`） */
  private async readIcons(itemPrimaryKeys: number[]) {
    return await this.mapInChunks(itemPrimaryKeys, (keys) =>
      this.iconTable!.where("itemPrimaryKey").anyOf(keys).toArray(),
    );
  }

  /**
   * 把图标合并回条目：按 `itemPrimaryKey` 建图标映射，与条目逐一对齐，
   * 将 Blob 图标批量转回 Base64 后写回各条目（不会覆盖条目上已有的图标字段）。
   *
   * 两轮转换（小图标 / 大图标）各占进度的一半：第一轮 `0` ~ `0.5`，第二轮 `0.5` ~ `1`。
   * 进度按**任务落地数**推进，因此不会出现「派发完就 100%」的假象。
   *
   * @param items 主表条目数组。
   * @param icons 对应的图标行数组。
   * @param onProgress 可选的进度回调（`0` ~ `1`）。
   */
  private async combineItemAndIcons<T extends IndexedType<Item>[]>(
    items: T,
    icons: IndexedType<ItemIcon>[],
    onProgress?: (progress: number) => void,
  ): Promise<Item[]> {
    const iconMap = new Map<number, ItemIcon>();
    icons.forEach((icon) => {
      iconMap.set(icon.itemPrimaryKey, icon);
    });
    const alignedIcons = items.map((item) => iconMap.get(item._primaryKey));
    const length = items.length;
    const total = length * 2;

    const convertAll = async (field: "smallIcon" | "largeIcon", offset: number) => {
      let completed = 0;
      return await ItemIDBRepository.mapConcurrent(
        alignedIcons,
        ItemIDBRepository.maxBatchSize,
        async (icon) => {
          let value: string | undefined;
          try {
            value = icon?.[field] ? await Utils.blob2Base64(icon[field]) : undefined;
          } catch (error) {
            console.warn("[Mcmodder] 试图从数据库解析图标时遇到错误...", error);
          }
          completed++;
          if (total > 0) onProgress?.((offset + completed) / total);
          return value;
        },
      );
    };

    const smallIcons = await convertAll("smallIcon", 0);
    const largeIcons = await convertAll("largeIcon", length);
    return items.map((item, i) => {
      const publicItem = IDBRepository.toPublicData(item) as Item;
      publicItem.smallIcon ??= smallIcons[i];
      publicItem.largeIcon ??= largeIcons[i];
      return publicItem;
    });
  }

  /**
   * 限并发的按序映射：最多 `limit` 个任务同时在飞，`items` 按入参顺序分配，结果按下标对齐。
   *
   * 上游 `9abc30d` 用的是它新拆出的通用 `RequestQueue.runTasks`；Lite 不跟那笔重构
   * （见类注释「来源」），这里给出等价实现。异常不被吞掉：任一任务抛出即整体拒绝，
   * 与「分片失败 = 整个事务回滚」的语义一致。
   */
  private static async mapConcurrent<I, O>(
    items: readonly I[],
    limit: number,
    worker: (item: I, index: number) => Promise<O>,
  ): Promise<O[]> {
    const results = new Array<O>(items.length);
    let next = 0;
    const run = async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await worker(items[index], index);
      }
    };
    const workers = Math.max(1, Math.min(limit, items.length));
    await Promise.all(Array.from({ length: workers }, run));
    return results;
  }

  /** 分片写入失败是否属于「配额/磁盘空间不足」（Dexie 把各分片的失败挂在 `failures` 上） */
  private static isQuotaError(error: unknown) {
    return (
      error instanceof Error &&
      "failures" in error &&
      Array.isArray(error.failures) &&
      error.failures.some(
        (failure) => failure instanceof DOMException && failure.name === "QuotaExceededError",
      )
    );
  }
}
