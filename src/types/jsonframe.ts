import type { TableAcceptable } from "./table";

export type JsonFrameToolOnClickCallback = (ev: Event) => unknown;
export type JsonFrameToolDisplayCondition = () => boolean;

export interface JsonFrameTool {
  id: string;
  text: string;
  displayCondition: import("vue").ComputedRef<boolean>;
  onClick: JsonFrameToolOnClickCallback;
  dangerMode: boolean;
  labelAttr?: object;
}

export interface ItemJsonFrameConfig {
  /** 要爬取的目标模组 ID */
  classID: number;
  /** 要爬取的资料类型 ID */
  typeID: number;
  /** 是否启用了「访问潜在资料」 */
  infer: boolean;
  /** 是否启用了「保存完整数据」 */
  getall: boolean;
  /** 是否启用了「保存物品图标」 */
  geticon: boolean;
}

export interface ItemJsonFrameApplication {
  user: string;
  pid: number;
  name: string;
  size: string;
  info: string;
  op: string;
}

/** 合成表 GUI 绑定条目：游戏配方类型 ID ↔ 百科 GUI 资料的数字 ID */
export interface RecipeJsonFrameGuiBound {
  guiID: string;
  mcmodID: number;
}

export type JsonStorage<T extends TableAcceptable> = Record<string, T[]>;
