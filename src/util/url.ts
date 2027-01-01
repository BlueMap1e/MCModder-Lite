import { Values } from "../Values";
import { escapeHTML } from "./data";

/** 从 URL 中提取指定类型路径下的标识（字符串，如 `item/123.html` → `123`） */
export function abstractLastFromURL(url: string, typeList: string | string[]) {
  if (!url || !typeList) return "";
  if (!(typeList instanceof Array)) typeList = [typeList];
  let res;
  for (const type of typeList) {
    if (url.includes(type)) {
      res = url.split(`/${type}/`)?.[1]?.split(".html")?.[0]?.split("/")?.[0];
      break;
    }
  }
  return res ?? "";
}

/** 从 URL 中提取指定类型路径下的数字 ID（如 `item/123.html` → 123） */
export function abstractIDFromURL(url: string, typeList: string | string[]) {
  return Number(abstractLastFromURL(url, typeList));
}

/** 按物品 ID 生成图标 URL（宽度限 32/36/128/144，`ver` 用于缓存版本号） */
export function getImageURLByItemID(id: number, width = 32, ver = 0) {
  const validSize = [32, 36, 128, 144];
  if (!validSize.includes(width)) {
    console.error(`Image size parameter must be within: [${validSize.join(", ")}]`);
    return "";
  }
  if (!id) return `https://i.mcmod.cn/item/icon/${width}x${width}/0.png?v=${ver}`;
  return `https://i.mcmod.cn/item/icon/${width}x${width}/${Math.floor(id / 1e4)}/${id}.png?v=${ver}`;
}

/** 生成物品资料页 URL */
export function getItemURL(id: number) {
  return `${Values.hostname}/item/${id}.html`;
}

/** 生成物品类型列表页 URL */
export function getItemTypeURL(classID: number, typeID: number) {
  return `${Values.hostname}/item/list/${classID}-${typeID}.html`;
}

/** 生成模组页 URL */
export function getClassURL(id: number) {
  return `${Values.hostname}/class/${id}.html`;
}

/** 生成矿物词典/物品标签页 URL */
export function getOredictURL(oredict: string) {
  return `${Values.hostname}/oredict/${oredict}-1.html`;
}

/**
 * 生成矿词徽标 HTML。
 *
 * `entry` 可能来自导入的 JSON（`OredictList`），是不可信数据：href 与文本都必须转义，
 * 否则引号能逃出 `href` 属性、注入事件处理器（2026-12-03 实证：注入成立）。
 * URL 只做 HTML 属性转义、不做百分号编码——矿词名里的 `:` / `/` 是站点路由的一部分。
 */
export function oredictBadgeHTML(entry: string) {
  const href = escapeHTML(getOredictURL(entry));
  return `<a class="mcmodder-jf-oredict mcmodder-monospace" target="_blank" href="${href}">${escapeHTML(entry)}</a>`;
}

/** 生成用户个人中心页 URL */
export function getCenterURL(id: number) {
  return `https://center.mcmod.cn/${id}/`;
}

/**
 * 校验外部数据里的 URL，返回可安全写入 `href` / `src` 的值。
 *
 * 只放行 http(s) 与站内相对路径；`javascript:`、`data:`、`vbscript:` 等协议一律返回空串。
 * 调用方拿到空串时应退化为纯文本，而不是把原始值写进属性。
 */
export function safeURL(url: string | null | undefined): string {
  const raw = String(url ?? "").trim();
  if (!raw) return "";
  // 去掉控制字符，避免 `java\nscript:` 之类的绕过（字符级过滤，避免正则控制字符告警）
  const cleaned = Array.from(raw)
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code > 31 && code !== 127;
    })
    .join("");
  if (!cleaned) return "";
  // 站内相对路径：单个 `/`、锚点、查询串，以及 `./`、`../`
  if (/^\/(?!\/)/.test(cleaned) || /^[?#]/.test(cleaned) || /^\.\.?\//.test(cleaned)) {
    return cleaned;
  }
  try {
    const parsed = new URL(cleaned, window.location.href);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.href;
  } catch {
    // 非法 URL，按不安全处理
  }
  return "";
}

/** 生成新窗口打开的目标 `<a>` 元素，文本缺省为 URL 本身；URL 过白名单，不合规格返回空集 */
export function URLToAnchor(url: string, text?: string) {
  const safe = safeURL(url);
  if (!safe) return $();
  return $("<a>")
    .attr({
      target: "_blank",
      href: safe,
    })
    .text(text ?? url);
}

/**
 * 将文本节点**替换**为 `<a>` 元素，同时根据原始的内容来设置该元素的内嵌文本与 `href`。
 * 如果原始内容不符合链接格式，则直接跳过以避免 XSS。
 *
 * @param data 如果额外传入该参数，则原始内容将以该参数为准
 */
export function textToAnchor(text: Text, data?: string) {
  const raw = data ?? text.data;
  // 文本来自审核附言等用户内容：只放行 http(s) 与站内相对路径，
  // 否则 `javascript:` 之类的协议会被写进 href 并在点击时执行
  const link = safeURL(raw);
  if (!link) return;
  const anchor = document.createElement("a");
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.href = link;
  anchor.innerText = raw;
  text.replaceWith(anchor);
  return anchor;
}
