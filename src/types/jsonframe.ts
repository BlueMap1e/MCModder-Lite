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
