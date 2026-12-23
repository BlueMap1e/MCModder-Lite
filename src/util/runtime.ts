let m_isMac: boolean | undefined;
let m_isMobileClient: boolean | undefined;

/** 判断当前是否为 macOS（结果缓存，避免重复读取 UA） */
export function isMac() {
  return (m_isMac ??= navigator.userAgent.includes("Macintosh"));
}

/** 判断当前是否为移动端客户端（匹配 Mobi/Android/iPhone，结果缓存） */
export function isMobileClient() {
  return (m_isMobileClient ??= !!(
    navigator.userAgent.match(/Mobi/i) ||
    navigator.userAgent.match(/Android/i) ||
    navigator.userAgent.match(/iPhone/i)
  ));
}

/** 将 `value` 限制在 `[min, max]` 区间内 */
export function clamp(value: number, min = 0, max = 1) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** 判断 `value` 是否落在 `[min, max]` 区间内 */
export function isClamp(value: number, min = 0, max = 1) {
  return value >= min && value <= max;
}
