import type { Permission } from "./config";

export interface Item {
  /**
   * 该物品的百科资料 ID，
   * 未绑定百科资料时为 `0`
   */
  id: number;
  /**
   * 该物品的在百科中的资料类型编号，
   * 留空视为 `1` = 物品/方块
   */
  itemType?: number;
  /**
   * 该物品在百科中所属模组 ID
   */
  classID: number;
  /** 模组缩写 */
  classAbbr?: string;
  /** 该物品在百科中的所属模组主要名称 */
  className?: string;
  /** 模组次要名称 */
  classEname?: string;
  /** 注册名 */
  registerName?: string;
  /**
   * Meta ID
   * 仅用于 Minecraft 1.13-
   */
  metadata?: number;
  /** 小图标的 Base64 码 */
  smallIcon?: string;
  /** 大图标的 Base64 码 */
  largeIcon?: string;
  /** 物品的主要名称 */
  name: string;
  /** 物品的次要名称 */
  englishName?: string;
  /**
   * 具体意义视 JSON 来源/用途决定
   * - 百科内资料导出 -> 在百科中的资料分类
   * - 游戏内物品导出 -> 创造模式物品栏名称
   */
  creativeTabName?: string;
  /** 物品在百科中所属的版本分支 */
  branch?: string;
  /**
   * 若属于物品，则：若是 `BlockItem` 则为 `Block`，否则为 `Item`；
   * 若属于实体，则为 `Entity`
   */
  type?: "Block" | "Item" | "Entity";
  /**
   * 如果是合并子资料，则代表合并至的父资料百科内 ID
   * 否则此项留空
   */
  jumpTo?: number;
  /** 是否是合并父资料 */
  jumpParent?: boolean;
  /**
   * 如果是综合子资料，则代表综合至的父资料百科内 ID
   * 否则此项留空
   */
  generalTo?: number;
  /** 是否是综合父资料 */
  generalParent?: boolean;
  /** 若是综合父资料，则统计其子资料的数量 */
  generalNum?: number;
  /**
   * 矿物词典 / 物品标签列表的序列化
   *
   * 以单个逗号 `,` 不带空格分隔
   *
   * 每项无引号 `""` 包裹，无前缀 `#`；
   * 最外层*有*方括号 `[]`
   *
   * 合法的例子: `[minecraft:piglin_loved,forge:ingots/gold]`
   */
  OredictList?: string;
  /**
   * 可用挖掘工具的序列化
   *
   * 每一项都是一个物品的百科资料 ID 而非注册名
   * 以单个逗号 `,` 不带空格分隔
   *
   * 每项无引号 `""` 包裹，无前缀 `#`；
   * 最外层*有*方括号 `[]`
   *
   * 合法的例子: `[1,2]`
   */
  harvestTools?: string;
  /**
   * 最大堆叠（百科旧版也称“最大叠加”，今已更正）
   * 一些环境下使用别名 `maxStacksSize`，脚本统一使用 `maxStackSize`
   */
  maxStackSize?: number;
  /** 最大耐久 */
  maxDurability?: number;
  /** 正文内容 */
  content?: string;
}
export type ItemList = Item[];

/** 合成表配方的槽位内容：单物品 ID 字符串，或同一槽位可接受多物品时的 ID 数组 */
export type RecipeIngredient = string | string[];
/** 合成表配方的一行数据（槽位映射 + GUI 绑定）；序列化形态与上游 jsonframe 逐字节一致 */
export interface Recipe {
  in_id?: Record<string, RecipeIngredient>;
  out_id?: Record<string, RecipeIngredient>;
  in_num?: Record<string, number>;
  out_num?: Record<string, number>;
  in_chance?: Record<string, number>;
  out_chance?: Record<string, number>;
  power_num?: Record<string, string>;
  /** 配方所属 GUI 的数字 ID（站点服务器模板标识） */
  gui_id: string;
}
/** 拆解后的简单配方：输入/输出槽位只允许单物品（多物品槽拆成多条简单配方后上传） */
export interface SimpleRecipe extends Recipe {
  in_id?: Record<string, string>;
  out_id?: Record<string, string>;
}
export type RecipeList = Recipe[];

/** 各导出器导出的物品数据，需经 `normalizeExportedItem` 归一化后才能作为 `Item` 使用 */
export interface UnpurifiedItem extends Omit<Item, "maxStackSize" | "maxDurability"> {
  /** 对应原 maxStackSize（IRR、IconR 的 Forge 移植、LMS、MAEx） */
  maxStacksSize?: number;
  /** 对应原 creativeTabName（Darknight 的移植不输出该字段） */
  CreativeTabName?: string;
  /** 对应原 englishName（IRR、MAEx 的实体导出行使用该大小写） */
  Englishname?: string;
  /** IconR v2 会把堆叠数与耐久序列化成字符串 */
  maxStackSize?: number | string;
  /** 同上，IconR v2 为字符串 */
  maxDurability?: number | string;
  /** IconR v2 的物品标签，以数组形式输出，需转换为 {@link Item.OredictList} */
  TagList?: string[] | string;
  /** MAEx 的合并文件（`<ns>_all.json`）用该字段区分物品/实体/效果/流体 */
  kind?: string;
  /** 实体/效果/流体的主图标（裸 Base64 或 Data URL），需转换为 {@link Item.largeIcon} */
  Icon?: string;
  /** MAEx 实体/效果/流体的 32×32 小图标；实体图标没有小图标，归一化时忽略 */
  IconSmall?: string;
}

export interface ItemIcon {
  itemPrimaryKey: number;
  smallIcon?: Blob;
  largeIcon?: Blob;
}

export interface Class {
  id: number;
  name: string;
  englishName: string;
  abbr: string;
  cover?: string;
}

export interface Author {
  id: number;
  name: string;
  alias: string;
  isTeam: boolean;
}

export interface Oredict {
  id: string;
}

export interface AutoLinkSearchTag {
  /** 匹配总分值 */
  matchScore: number;
  /** 是否完全匹配 ID */
  isAbsoluteMatches?: boolean;
  /** 所属模组是否匹配 */
  isModMatches?: boolean;
  /** 是否是原版系物品 */
  isModVanilla?: boolean;
  /** 附属模组是否匹配 */
  isModExpansionMatches?: boolean;
  /** 前置模组是否匹配 */
  isModDependenceMatches?: boolean;
  /** 成功匹配的字段与匹配范围 */
  ranges?: Partial<Record<keyof Item, [number, number][]>>;
}
export type AutoLinkEntryType = "item" | "class" | "modpack" | "author" | "oredict";
export interface AutoLinkBaseEntry {
  searchTag: AutoLinkSearchTag;
  type: AutoLinkEntryType;
}
export interface AutoLinkItemEntry extends AutoLinkBaseEntry {
  data: Item;
  type: "item";
}
export interface AutoLinkClassEntry extends AutoLinkBaseEntry {
  data: Class;
  type: "class" | "modpack";
}
export interface AutoLinkAuthorEntry extends AutoLinkBaseEntry {
  data: Author;
  type: "author";
}
export interface AutoLinkOredictEntry extends AutoLinkBaseEntry {
  data: Oredict;
  type: "oredict";
}
export type AutoLinkEntry =
  AutoLinkItemEntry | AutoLinkClassEntry | AutoLinkAuthorEntry | AutoLinkOredictEntry;
export type AutoLinkEntries = AutoLinkEntry[];

export interface ChangedStorage {
  id: string;
  timestamp: number;
  item: string;
  key: string;
}

/** 一个表达自定义资料类型的数据 */
export interface ItemType {
  /** 所属模组 ID */
  classID: number;
  /** 资料类型的数字 ID */
  typeID: number;
  /** 资料类型 FontAwesome 图标代码，不要忽略前缀 `fa-` 或 `fas-` 等，若是百科原生类型（`classID` = 0）则为单字符 */
  icon: string;
  /** 资料类型名称 */
  text: string;
  /** 资料类型的十六进制格式颜色，带有前缀 `#` */
  color: string;
}
export type ItemCustomTypeList = ItemType[];

export interface Profile {
  /** 用户头像的图片 URL */
  avatar: string;

  /**
   * 用户*当前使用*的昵称，可以在百科个人主页设置里修改
   *
   * 注意不要和 `username` 混淆，默认二者相同
   */
  nickname: string;

  /**
   * 用户*注册使用*的昵称，已被使用的昵称无法重复使用，
   * 一经设置无法更改，QQ 登录则为 “QQ酱<百科用户ID>”
   *
   * 注意不要和 `nickname` 混淆，默认二者相同
   */
  username: string;

  /** 用户的注册时间戳 (毫秒单位)，用于科龄计算和周年提醒 */
  regTime: number;
  /** 主站用户等级，注意不要和社群用户等级混淆 */
  lv: number;

  /**
   * 主站用户组，通常表示为下列字符串之一：
   * - 百科用户
   * - 百科编辑员
   * - 资深编辑员
   * - 禁止发言
   * - 禁止编辑
   * - 禁止访问
   */
  userGroup: string;

  /** 总编辑字节数 */
  editByte: number;
  /** 总编辑次数 */
  editNum: number;
  /** 平均字节数，只计正文有字节数增加的编辑 */
  editAvg: number;
  /** 编辑员区域的模组 ID 列表，以单个逗号 `,` 分隔 */
  editorModList?: string;
  /** 管理员区域的模组 ID 列表，以单个逗号 `,` 分隔 */
  adminModList?: string;
  /** 开发者区域的模组 ID 列表，以单个逗号 `,` 分隔 */
  devModList?: string;
  /** 权限等级 */
  permission: Permission;
  /** 该数据上次更新的时间戳 */
  lastUpdated?: number;

  /**
   * 关注模组列表
   */
  subscribeModlist?: number[];
}

export interface VerifyContent {
  row: JQuery;
  title: string;
  currentCell: JQuery;
  previousCell: JQuery;
  currentText: JQuery;
  previousText: JQuery;
  current: JQuery;
  previous: JQuery;
}

export interface VerifyCheckResult {
  error: string[];
  warning: string[];
  info: string[];
}

export interface ClassName {
  className: string;
  classEname: string;
  classAbbr: string;
}

export interface GameVersion {
  date: Date;
  name: string;
  mcver: string[];
  logid: number;
  /** 时间栏是否为有效日期（「未知时间」为 false） */
  dateKnown?: boolean;
  /** 该条日志的编辑页地址（列表 DOM 的编辑按钮，如 /class/version/edit/753/） */
  editLink?: string;
}

export interface CFGameVersion {
  id: number;
  releaseType: number;
  fileName: string;
  gameVersions: string[];
  dateCreated: number;
}

export interface MRGameVersion {
  id: string | number;
  version_type: string;
  version_number: string;
  game_versions: string[];
  loaders?: string[];
  date_published: number;
}

export interface GHRelease {
  id: number;
  tag_name: string;
  name?: string | null;
  html_url?: string;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  created_at: string;
  body?: string | null;
}

export interface GameVersionCompareEntry {
  platform: 1 | 2 | 3;
  cfid?: string;
  mrid?: string;
  /** GitHub 仓库（owner/repo），platform 3 时随补全日志链接回传 */
  ghrepo?: string;
  fileID: number | string;
  /** 平台文件 / 版本详情页链接（供文件 ID 列点击直达） */
  fileUrl?: string;
  releaseType: string;
  displayName: string;
  gameVersions: string;
  /** 平台标注的加载器列表（多加载器项目下供文件名列附加轻量后缀） */
  loaders?: string[];
  /** 同 MC 版本存在多个加载器时为 true，控制文件名列是否附加加载器后缀 */
  showLoaderHint?: boolean;
  releaseTime: Date;
  /** 匹配到的百科日志 DOM 序号（对应 `#mcmodder-log-<logid>` 锚点） */
  logid?: number;
  mcmodVer?: string;
  mcmodMcver?: string;
  mcmodDate?: Date;
  /** 匹配到的百科日志编辑链接；操作列给出编辑入口（是否「已匹配」以 `mcmodVer` 为准） */
  editLink?: string;
  /** 平台发布日期与百科收录日期的差（天，绝对值；仅两侧日期都有效时计算） */
  dateDiffDays?: number;
  options: string;
}

export interface RecentlyVisited {
  id: number;
  time: number;
}

/**
 * 动态纹理可以使纹理随着时间的变化而自动变化。在实际运行过程中，动态纹理的每帧都在重复上传到同一个纹理的位置，
 * 使得渲染时纹理产生变化。
 *
 * @see https://zh.minecraft.wiki/w/%E7%BA%B9%E7%90%86#%E5%8A%A8%E6%80%81%E7%BA%B9%E7%90%86
 */
export interface AnimatedTexture {
  /**
   * （大于 0）帧纹理的高度，以像素为单位。如果指定高度的同时不指定宽度，则帧纹理的宽度为整个纹理的宽度。
   * 如果宽度和高度都不指定，则帧纹理的大小为正方形，边长为高度和宽度的较小值。
   * 如果指定的高度大于纹理的高度，则这个纹理会被作为静态纹理渲染。
   * 设置为 -1 则与不设置此值无差别。
   *
   * @warning 此值很少被设置和使用，脚本目前忽略该值，若使用时遇到非预期现象，请报告。
   */
  height?: number;

  /**
   * （大于 0）帧纹理的宽度，以像素为单位。如果指定宽度的同时不指定高度，则帧纹理的高度为整个纹理的高度。
   * 如果宽度和高度都不指定，则帧纹理的大小为正方形，边长为高度和宽度的较小值。
   * 如果指定的宽度大于纹理的宽度，则这个纹理会被作为静态纹理渲染。
   * 设置为 -1 则与不设置此值无差别。
   *
   * @warning 此值很少被设置和使用，脚本目前忽略该值，若使用时遇到非预期现象，请报告。
   */
  width?: number;

  /**
   * 一个帧列表，列表内的帧按照顺序依次播放，当播放到最后一帧完毕时从头开始继续播放。
   * 如果此列表不存在或为空，则按照帧纹理的顺序作为播放顺序。
   */
  frames?: (
    | {
        /**
         * （不小于 0）指定这一帧显示帧纹理的编号。如果帧纹理的编号小于0或大于帧纹理数量，则这一帧不会被播放。
         */
        index: number;

        /**
         * （大于 0）这一帧的持续时间，覆盖整型 {@link frametime} 的值。如果此值不大于 0，则这一帧不会被播放。
         */
        time?: number;
      }
    | number
  )[];

  /**
   * （大于 0）设置每一帧渲染持续多少游戏刻。
   * @default 1
   */
  frametime?: number;

  /**
   * 表示是否在帧之间进行插值渲染。如果为 true，游戏将根据当前渲染帧的时间混合前后两帧的纹理进行渲染。
   * @default false
   */
  interpolate?: boolean;
}

export interface ClassRelation {
  id: number;
  children: number[];
}

export interface FileDisplay {
  fileName: string;
  size: number;
}
