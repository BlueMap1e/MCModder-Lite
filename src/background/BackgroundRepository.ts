import { GM_getValue, GM_setValue } from "$";
import type { ConfigRepository } from "../config/ConfigRepository";
import { Utils } from "../Utils";

/** 一张背景图的来源：本地图片（data URL）或外链（https URL） */
export type BackgroundImageType = "link" | "local";

/** 一条背景图记录 */
export interface BackgroundImageRow {
  id?: number;
  /** 归属：白天或夜间 */
  slot: "day" | "night";
  /** 展示用名称；外链未命名时从 URL 里取 */
  name: string;
  /** 外链还是本地图片 */
  type: BackgroundImageType;
  /** 图片地址：本地图片为 data URL，外链为绝对 https URL */
  dataUrl: string;
  /** 排序序号，越小越靠前 */
  order: number;
  /** 添加时间戳（毫秒） */
  addedAt: number;
  /** 出现权重（默认 1；越大越容易被抽中，仅「随机」模式生效） */
  weight?: number;
}

/** GM 存储键 */
const STORAGE_KEY = "mcmodderBackgroundPool";

/**
 * 背景图池的仓储。
 *
 * # 为什么用 GM storage 而不是 IndexedDB
 * 设置面板在 `center.mcmod.cn`，而模组页 / 消息中心在 `www.mcmod.cn` ——
 * IndexedDB 按 origin 隔离，在设置页添加的图片主站读不到。GM storage 是
 * 脚本级的全局存储，所有域名共享，因此图片必须存在这里。
 *
 * # 本地图片与体积控制
 * 外链只保存 URL 引用，不占图片存储空间；本地图片在导入面板里由用户选择压缩
 * 质量，最长边压到 {@link MAX_EDGE} 像素，每个 slot 最多 {@link MAX_COUNT} 张。
 * {@link MAX_FILE_BYTES} 只挡解码开销过大的原图（与「压缩后能不能存下」无关）。
 */
export class BackgroundRepository {
  /**
   * 单张原图（用户选中的文件）的体积上限。
   *
   * 只用来挡掉 `createImageBitmap` 解码开销过大的文件；存储占用由用户选择的
   * 压缩质量决定，不在这里设第二个上限。
   */
  static readonly MAX_FILE_BYTES = 8 * 1024 * 1024;
  /** 每个 slot 的图片数量上限 */
  static readonly MAX_COUNT = 20;
  /** 压缩目标最长边（像素） */
  static readonly MAX_EDGE = 1920;
  /** 默认 JPEG 质量（与旧版固定值一致，老用户重传同图观感不变） */
  static readonly DEFAULT_QUALITY = 0.85;
  /** 可调质量下限（再低画质肉眼可辨地崩） */
  static readonly MIN_QUALITY = 0.5;
  /** 可调质量上限 */
  static readonly MAX_QUALITY = 1;

  /** 旧版配置只迁移一次（同一个实例内；清键后重入也是零副作用） */
  private migrated = false;

  /** 某个 slot 的透明填充色：PNG/GIF 转 JPEG 会变黑底，按昼夜铺底 */
  static fillColor(slot: "day" | "night"): string {
    return slot === "night" ? "#111" : "#fff";
  }

  /** 读全部（同步，不做迁移） */
  private readRaw(): Record<"day" | "night", BackgroundImageRow[]> {
    try {
      const raw = GM_getValue(STORAGE_KEY);
      if (!raw) return { day: [], night: [] };
      const parsed = JSON.parse(raw) as Partial<Record<"day" | "night", BackgroundImageRow[]>>;
      return {
        day: (parsed.day ?? []).map((row) => BackgroundRepository.normalizeRow(row)),
        night: (parsed.night ?? []).map((row) => BackgroundRepository.normalizeRow(row)),
      };
    } catch {
      return { day: [], night: [] };
    }
  }

  /** 写全部（同步） */
  private writeAll(data: Record<"day" | "night", BackgroundImageRow[]>): void {
    GM_setValue(STORAGE_KEY, JSON.stringify(data));
  }

  /** 下一个可用的自增 id（全局唯一，白天 / 夜间共用） */
  private static nextId(data: Record<"day" | "night", BackgroundImageRow[]>): number {
    return [...data.day, ...data.night].reduce((max, row) => Math.max(max, row.id ?? 0), 0) + 1;
  }

  /**
   * 把旧版「默认背景 / 默认夜间背景」两个手填 URL 迁入对应图池。
   *
   * 迁移规则：
   * - 未设置 / 空串 / `none`（用户主动禁用）→ 不动，也不清键；
   * - 合法绝对 https → 追加一条 `type: "link"` 记录（同 URL 已在池里则只清键）；
   * - 非法值（相对路径、http、脏串）→ 跳过且**不清键**，由 `BackgroundPool.fallback`
   *   继续兜底——迁移绝不因为「格式不合规」而让用户丢背景。
   *
   * **先写池、后清键**：写库失败（GM 配额等）时键还在，下次启动重试；反过来会
   * 出现「键已清、池没写成」的永久丢失。
   *
   * 由 `BackgroundPool.init` 调用；同一实例内只跑一次，清键后重入自然零副作用。
   *
   * @returns 实际迁移（含去重命中）的条目数。
   */
  migrateLegacy(configs: ConfigRepository): number {
    if (this.migrated) return 0;
    this.migrated = true;

    const entries = [
      { slot: "day", key: "defaultBackground", name: "默认背景" },
      { slot: "night", key: "defaultNightBackground", name: "默认夜间背景" },
    ] as const;

    const data = this.readRaw();
    let changed = false;
    const cleared: (typeof entries)[number]["key"][] = [];
    for (const { slot, key, name } of entries) {
      const legacy = configs.getSettings(key)?.trim();
      if (legacy === undefined || legacy === "" || legacy === "none") continue;
      const url = BackgroundRepository.normalizeLink(legacy);
      if (url === null) continue;
      if (!data[slot].some((row) => BackgroundRepository.sameUrl(row.dataUrl, url))) {
        data[slot].push({
          id: BackgroundRepository.nextId(data),
          slot,
          name,
          type: "link",
          dataUrl: url,
          order: data[slot].reduce((max, row) => Math.max(max, row.order + 1), 0),
          addedAt: Date.now(),
          weight: 1,
        });
        changed = true;
      }
      cleared.push(key);
    }

    // 先写池
    if (changed) this.writeAll(data);
    // 写成功后才清键（用 setSettings(undefined) 而不是删除 GM 值：前者同时让
    // 内存里的 mcmodderSettings 缓存失效，同页回退逻辑才不会继续读旧值）
    for (const key of cleared) configs.setSettings(key, undefined);
    return cleared.length;
  }

  /**
   * 补全旧记录的 `type` 字段。
   *
   * 早期版本只有本地图片、没有 `type`；按 data URL 前缀推断，避免界面拿到
   * `undefined` 后既不是 link 也不是 local。只补内存中的对象，不重写库——
   * 旧库在下一次增删改时才顺带落盘，回退到旧版本也不会坏。
   */
  private static normalizeRow(row: BackgroundImageRow): BackgroundImageRow {
    return {
      ...row,
      type: row.type ?? (row.dataUrl.startsWith("data:") ? "local" : "link"),
    };
  }

  /** 某个 slot 下的全部图片，按 order 升序 */
  list(slot: "day" | "night"): BackgroundImageRow[] {
    return this.readRaw()[slot].sort((a, b) => a.order - b.order);
  }

  /** 某个 slot 下的图片数量 */
  count(slot: "day" | "night"): number {
    return this.readRaw()[slot].length;
  }

  /** 全部图片地址的总字符数（含 base64 膨胀，用于展示占用） */
  totalBytes(): number {
    const data = this.readRaw();
    return [...data.day, ...data.night].reduce((sum, row) => sum + row.dataUrl.length, 0);
  }

  /** 单个槽的图片地址总字符数（设置面板按池展示占用；与 {@link totalBytes} 同口径） */
  slotBytes(slot: "day" | "night"): number {
    return this.readRaw()[slot].reduce((sum, row) => sum + row.dataUrl.length, 0);
  }

  /**
   * 添加一张图片。
   *
   * 本地图片的压缩由调用方完成（用户可选质量），这里只负责校验与落库。
   *
   * @param type 外链或本地图片。
   * @param source 本地图片为压缩后的 data URL，外链为绝对 https URL。
   * @param index 插入位置（0 起）；缺省时追加到末尾。
   * @returns 写库后的完整记录（含自增 id）。
   * @throws 当该 slot 已达 {@link MAX_COUNT}、数据不是合法 data URL、外链不是
   * 合法地址时抛出。
   */
  add(
    slot: "day" | "night",
    name: string,
    type: BackgroundImageType,
    source: string,
    index?: number,
  ): BackgroundImageRow {
    let dataUrl: string;
    if (type === "local") {
      if (!source.startsWith("data:image/")) {
        throw new Error("本地图片数据无效，请重新选择图片");
      }
      dataUrl = source;
    } else {
      const normalized = BackgroundRepository.normalizeLink(source);
      if (normalized === null) {
        throw new Error("外链必须是 https:// 开头的完整图片地址");
      }
      dataUrl = normalized;
    }

    const data = this.readRaw();
    if (data[slot].length >= BackgroundRepository.MAX_COUNT) {
      throw new Error(
        `最多只能添加 ${BackgroundRepository.MAX_COUNT.toLocaleString()} 张${slot === "day" ? "白天" : "夜间"}背景...`,
      );
    }
    const existing = data[slot].sort((a, b) => a.order - b.order);
    const insertAt = index === undefined ? existing.length : Utils.clamp(index, 0, existing.length);
    const nextId =
      [...data.day, ...data.night].reduce((max, row) => Math.max(max, row.id ?? 0), 0) + 1;
    const row: BackgroundImageRow = {
      id: nextId,
      slot,
      name:
        name.trim() || (type === "link" ? BackgroundRepository.linkName(dataUrl) : "未命名背景"),
      type,
      dataUrl,
      order: insertAt,
      addedAt: Date.now(),
      weight: 1,
    };
    existing.splice(insertAt, 0, row);
    data[slot] = existing.map((item, order) => ({ ...item, order }));
    this.writeAll(data);
    return data[slot][insertAt];
  }

  /**
   * 把若干张外链图片原地替换为本地图片。
   *
   * 只更新 `type` 与 `dataUrl`，名称、权重、顺序和添加时间全部保留，
   * 因此转换后图片在列表中的位置不会变化。
   *
   * @param replacements 目标记录 id 与压缩后的 data URL。
   * @returns 实际替换的记录数。
   */
  replaceWithLocal(replacements: { id: number; dataUrl: string }[]): number {
    if (replacements.length === 0) return 0;
    const data = this.readRaw();
    const targets = new Map(replacements.map((item) => [item.id, item.dataUrl]));
    let replaced = 0;
    for (const slot of ["day", "night"] as const) {
      for (const row of data[slot]) {
        if (row.id === undefined) continue;
        const dataUrl = targets.get(row.id);
        if (dataUrl === undefined || !dataUrl.startsWith("data:image/")) continue;
        row.type = "local";
        row.dataUrl = dataUrl;
        replaced += 1;
      }
    }
    if (replaced > 0) this.writeAll(data);
    return replaced;
  }

  /**
   * 重命名一张图片（只按 id 找，白天 / 夜间都会查）。
   *
   * 首尾空白会被去掉；去掉后为空的名字视为无效。`name` 只用于展示，
   * 不影响轮换结果，因此调用方改完名后按需 `BackgroundPool.reload` 刷新缓存即可。
   *
   * @returns 更新后的记录；找不到该 id 或名字为空时返回 `null`
   * （名字没有变化时不写库，但仍返回记录）。
   */
  rename(id: number, name: string): BackgroundImageRow | null {
    const trimmed = Utils.regulateFileName(name.trim());
    if (trimmed.length === 0) return null;
    const data = this.readRaw();
    for (const slot of ["day", "night"] as const) {
      const row = data[slot].find((item) => item.id === id);
      if (row === undefined) continue;
      if (row.name !== trimmed) {
        row.name = trimmed;
        this.writeAll(data);
      }
      return row;
    }
    return null;
  }

  /** 按 id 删除；可以一次删多张，只写一次库 */
  remove(ids: number | number[]): void {
    const doomed = new Set(Array.isArray(ids) ? ids : [ids]);
    const data = this.readRaw();
    data.day = data.day.filter((row) => row.id === undefined || !doomed.has(row.id));
    data.night = data.night.filter((row) => row.id === undefined || !doomed.has(row.id));
    this.writeAll(data);
  }

  /** 设置若干张图的权重（1-10，超范围自动夹取）；一次只写一次库 */
  setWeight(ids: number | number[], weight: number): void {
    const targets = new Set(Array.isArray(ids) ? ids : [ids]);
    const data = this.readRaw();
    const clamped = Utils.clamp(Math.round(weight), 1, 10);
    let changed = false;
    for (const slot of ["day", "night"] as const) {
      for (const row of data[slot]) {
        if (row.id !== undefined && targets.has(row.id)) {
          row.weight = clamped;
          changed = true;
        }
      }
    }
    if (changed) this.writeAll(data);
  }

  /** 清空某个 slot */
  clear(slot: "day" | "night"): void {
    const data = this.readRaw();
    data[slot] = [];
    this.writeAll(data);
  }

  /** 调整顺序：把 `id` 移动到 `targetIndex`（0 起） */
  move(slot: "day" | "night", id: number, targetIndex: number): void {
    const data = this.readRaw();
    const rows = data[slot].sort((a, b) => a.order - b.order);
    const from = rows.findIndex((row) => row.id === id);
    if (from < 0) return;
    const clamped = Utils.clamp(targetIndex, 0, rows.length - 1);
    if (from === clamped) return;
    const [moved] = rows.splice(from, 1);
    rows.splice(clamped, 0, moved);
    data[slot] = rows.map((row, index) => ({ ...row, order: index }));
    this.writeAll(data);
  }

  /**
   * 校验并规范化一个外链地址。
   *
   * 只接受绝对 https 地址：相对地址会随页面域名变化，存下来后换页就失效；
   * http 图片在站点（全站 https）会被浏览器按混合内容拦掉，只会表现为
   * 「设了没生效」，因此直接拒收。
   *
   * @returns 规范化后的 `href`；不是合法地址时返回 `null`。
   */
  static normalizeLink(value: string): string | null {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    try {
      const url = new URL(trimmed);
      return url.protocol === "https:" ? url.href : null;
    } catch {
      return null;
    }
  }

  /** 判断两个地址是否指向同一张图（外链按规范化后的 href 比较） */
  static sameUrl(a: string, b: string): boolean {
    if (a === b) return true;
    const normalizedA = BackgroundRepository.normalizeLink(a);
    const normalizedB = BackgroundRepository.normalizeLink(b);
    return normalizedA !== null && normalizedB !== null && normalizedA === normalizedB;
  }

  /** 从 URL 里取一个可读的默认名称 */
  static linkName(value: string): string {
    try {
      const url = new URL(value);
      const name = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "");
      return name || url.hostname;
    } catch {
      return value;
    }
  }

  /**
   * 把本地图片按给定质量压缩成 data URL。
   *
   * 先在 {@link MAX_EDGE} 内等比缩放，再按 `quality` 编码为 JPEG。质量由用户在
   * 导入面板里选择，这里不再自动降质（旧实现有「超 1.2 MB 逐级降到 0.6」的循环，
   * 会把用户选的质量悄悄改掉）。
   *
   * @param file 用户选择的本地图片。
   * @param fillColor 透明区域填充色（JPEG 不支持透明），见 {@link fillColor}。
   * @param quality JPEG 质量，0-1。
   */
  static async compress(file: File | Blob, fillColor: string, quality: number): Promise<string> {
    if (file.size > BackgroundRepository.MAX_FILE_BYTES) {
      throw new Error(
        `原图有 ${Utils.getFormattedSize(file.size)}，超过 ${Utils.getFormattedSize(BackgroundRepository.MAX_FILE_BYTES)} 解码上限，请先自行压缩...`,
      );
    }
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      BackgroundRepository.MAX_EDGE / Math.max(bitmap.width, bitmap.height),
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      bitmap.close();
      throw new Error("无法创建画布上下文");
    }
    // 透明图（PNG/GIF）转 JPEG 会变黑底：先铺一层与昼夜匹配的底色
    ctx.fillStyle = fillColor;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const clamped = Utils.clamp(
      quality,
      BackgroundRepository.MIN_QUALITY,
      BackgroundRepository.MAX_QUALITY,
    );
    return canvas.toDataURL("image/jpeg", clamped);
  }
}
