import { AnimationFrameScheduler } from "../AnimationFrameScheduler";

/** 简易深拷贝（JSON 序列化实现，不保留函数/原型等） */
export function simpleDeepCopy<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

/** 就地删除对象中值为 `undefined`/`null`/`NaN` 的属性 */
export function deleteEmptyProperties(obj: object) {
  let val;
  (Object.keys(obj) as (keyof typeof obj)[]).forEach((key) => {
    val = obj[key];
    if (val === undefined || val === null || (typeof val === "number" && isNaN(val)))
      delete obj[key];
  });
}

export function isKeyOfObject<T extends Readonly<Record<PropertyKey, unknown>>>(
  obj: T,
  key: PropertyKey,
): key is keyof T {
  return Object.hasOwn(obj, key);
}

export function getKeyValueOfObject<T extends Readonly<Record<PropertyKey, unknown>>>(
  obj: T,
  key: PropertyKey,
) {
  return obj[key] as ValueOf<T> | undefined;
}

export function isHTMLElement(node: Node): node is HTMLElement {
  return node.nodeType === Node.ELEMENT_NODE;
}

export function isTextNode(node: Node): node is Text {
  return node.nodeType === Node.TEXT_NODE;
}

/** 生成 `[l, r)` 内步长为 `step` 的整数序列（`l`/`r` 须为整数，`step` 为正整数） */
export function createRange(l: number, r: number, step = 1) {
  if (!Number.isInteger(l) || !Number.isInteger(r)) {
    throw new Error("端点必须是整数。");
  }
  if (l > r) {
    throw new Error("左端点必须不大于右端点。");
  }
  if (!Number.isInteger(step) || step < 1) {
    throw new Error("步长必须是正整数。");
  }
  return Array.from({ length: (r - l) / step }, (_, i) => i * step + l);
}

/** 将 Blob 读取为 Base64 DataURL 字符串 */
export async function blob2Base64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === "string") resolve(result);
      else resolve("");
    };
    reader.onerror = () => reject(reader.error ?? new Error("读取 Blob 失败。"));
    reader.readAsDataURL(blob);
  });
}

/** 若字符串缺少 DataURL 前缀，则补上 `data:<mime>;base64,`（默认 image/png） */
export function appendBase64ImgPrefix(v?: string, defaultMimeType?: string) {
  const mimeType = defaultMimeType ?? "image/png";
  if (v && v.slice(0, 11) !== "data:image/") return `data:${mimeType};base64,${v}`;
  return v;
}

/** 去除 DataURL 前缀，仅保留 Base64 内容 */
export function removeBase64ImgPrefix(v?: string) {
  if (v && v.slice(0, 11) === "data:image/") return v.split(";base64,")[1];
  return v;
}

/** 从 DataURL 中提取 MIME 类型，非 DataURL 返回 undefined */
function getBase64MimeType(v?: string) {
  if (v === undefined) return undefined;
  if (!v.startsWith("data:")) return undefined;
  const pos = v?.indexOf(";base64,");
  if (pos < 0) return undefined;
  return v.slice(5, pos);
}

/** 将 Base64 DataURL 转换为 Blob，优先按前缀识别 MIME 类型 */
export function base642Blob(base64: string, defaultMimeType = "application/octet-stream") {
  const mimeType = getBase64MimeType(base64) ?? defaultMimeType;
  const base64Data = removeBase64ImgPrefix(base64)!;
  const binaryString = atob(base64Data);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/** 延迟 `ms` 毫秒的异步等待 */
export function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(() => resolve(), ms));
}

/** 生成指定长度的随机字符串（字母数字+下划线） */
export function randStr(l = 32) {
  const t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_";
  const n = t.length;
  let r = "";
  for (let i = 0; i < l; i++) r += t.charAt(Math.floor(Math.random() * n));
  return r;
}

const escapeHTMLMap = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#039;",
};

/** 转义 HTML 特殊字符，防止注入 */
export function escapeHTML(str: string | number) {
  return str
    .toString()
    .replace(/[&<>"']/g, (char) => escapeHTMLMap[char as keyof typeof escapeHTMLMap]);
}

/** 净化文件名：将非法字符与空格替换为下划线，并截断到 255 字符 */
export function regulateFileName(name: string) {
  return name
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/ /g, "_")
    .substring(0, 255);
}

/** 防抖包装：`wait` 毫秒内重复调用只执行最后一次 */
export function debounce<T extends (...args: never[]) => void>(func: T, wait: number) {
  let timeout: ReturnType<typeof setTimeout>;
  return function (this: ThisParameterType<T>, ...args: Parameters<T>) {
    clearTimeout(timeout);
    timeout = setTimeout(() => {
      func.apply(this, args);
    }, wait);
  };
}

/** 节流包装：`wait` 毫秒内最多执行一次 */
export function throttle<T extends (...args: never[]) => void>(func: T, wait: number) {
  let lastTime = 0;
  return function (this: ThisParameterType<T>, ...args: Parameters<T>) {
    const now = Date.now();
    if (now - lastTime >= wait) {
      func.apply(this, args);
      lastTime = now;
    }
  };
}

/** 基于 `requestAnimationFrame` 的节流：每帧最多执行一次 */
export function animationThrottle<T extends (...args: never[]) => void>(func: T, priority = 0) {
  let isTicking = false;
  return function (this: ThisParameterType<T>, ...args: Parameters<T>) {
    if (!isTicking) {
      AnimationFrameScheduler.add(() => {
        func.apply(this, args);
        isTicking = false;
      }, priority);
      isTicking = true;
    }
  };
}

/** 触发浏览器下载，保存文本内容或 Blob 为文件 */
export function saveFile(fileName: string, content: string | Blob) {
  const blob = content instanceof Blob ? content : new Blob([content]);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  // 立刻 revoke 会让部分浏览器拿不到内容，等一拍再释放
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
}
