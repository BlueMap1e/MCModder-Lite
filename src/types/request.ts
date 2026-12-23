export interface AppRequest {
  config: import("$").GmXmlhttpRequestOption<"text", unknown>;
}
export type RequestList = AppRequest[];

export interface RequestResult {
  index?: number;
  success?: boolean;
  // 网络通信牛逼
  // eslint-disable-next-line
  value?: any;
}

/** RequestQueue 族的一次运行现场（上游 src/types 同款）：子类可经索引签名挂附加字段 */
export interface RequestQueueExecution {
  // eslint-disable-next-line
  [key: string]: any;
  runningIndex: Set<number>;
  queue: RequestList;
  results: RequestResult[];
  progress: number;
}

export type RequestQueuePreExecution = Partial<RequestQueueExecution>;

/** 备份形态 = 现场去掉内存态 `runningIndex`（Set 序列化为数组，恢复时还原） */
export type RequestQueueBackup = Omit<RequestQueueExecution, "runningIndex"> & {
  runningIndex: number[];
};
