import { Values } from "../Values";

/** 获取指定小数位精度的数字格式化器（`Intl.NumberFormat`） */
export function getPrecisionFormatter(minDigit = 0, maxDigit = 2) {
  return Intl.NumberFormat("en-US", {
    minimumFractionDigits: minDigit,
    maximumFractionDigits: maxDigit,
  });
}

/** 将毫秒时长格式化为易读字符串（如 `1m 23s`），负值返回 `-` */
export function getFormattedTime(t: number) {
  if (t < 0) return `-`;
  if (t < 1e3) return `${t}ms`;
  if (t < 5e3) return `${Math.floor(t / 1e3)}s ${t % 1e3}ms`;
  if (t < 6e4) return `${Math.floor(t / 1e3)}s`;
  if (t < 3.6e6) return `${Math.floor(t / 6e4)}m ${Math.floor((t % 6e4) / 1e3)}s`;
  if (t < 8.64e7) return `${Math.floor(t / 3.6e6)}h ${Math.floor((t % 3.6e6) / 6e4)}m`;
  return `${Math.floor(t / 8.64e7)}d`;
}

/** 将时长格式化为中文相对时间（如 `3天前`/`5分钟后`），差值小于 1s 返回 `刚刚` */
export function getFormattedChineseTime(t: number) {
  let a;
  const b = t < 0 ? "前" : "后";
  t = t < 0 ? -t : t;
  if (t < 1e3) return `刚刚`;
  else if (t < 6e4) a = `${Math.floor(t / 1e3)}秒`;
  else if (t < 3.6e6) a = `${Math.floor(t / 6e4)}分`;
  else if (t < 8.64e7) a = `${Math.floor(t / 3.6e6)}时`;
  else if (t < 2.592e9) a = `${Math.floor(t / 8.64e7)}天`;
  else if (t < 3.1536e10) a = `${Math.floor(t / 2.592e9)}月`;
  else a = `${Math.floor(t / 3.1536e10)}年`;
  return a + b;
}

/** 将数字缩写为带 k/M/G/T 单位的字符串 */
export function getFormattedNumber(n: number) {
  if (n >= 1e12) return (n / 1e12).toFixed(Number(n % 1e12 !== 0)) + "T";
  if (n >= 1e9) return (n / 1e9).toFixed(Number(n % 1e9 !== 0)) + "G";
  if (n >= 1e6) return (n / 1e6).toFixed(Number(n % 1e6 !== 0)) + "M";
  if (n >= 1e4) return (n / 1e3).toFixed(Number(n % 1e3 !== 0)) + "k";
  return n.toString();
}

/** 将字节数格式化为 B/KiB/MiB/GiB，保留两位小数 */
export function getFormattedSize(size: number | string) {
  size = Number(size) || 0;
  const f = (e: number) => getPrecisionFormatter().format(e);
  if (size < 1024) return f(size) + " B";
  else if (size < 1048576) return f(size / 1024) + " KiB";
  else if (size < 1073741824) return f(size / 1048576) + " MiB";
  else return f(size / 1073741824) + " GiB";
}

/** 将含 Minecraft 格式化代码（`§`）的字符串渲染为带样式的 HTML，并把 `%s` 占位符标为 `<code>` */
export function getFormattedCodeDecoratedHTML(str: string) {
  const res = $("<span>");
  if (str.indexOf("\u00a7") >= 0) {
    let i = 0,
      color = -1,
      bold = false,
      italic = false,
      obfuscated = false,
      underline = false,
      strikethrough = false;
    const length = str.length;
    while (i < length) {
      const span = $("<span>");
      while (str.charAt(i) === "\u00a7") {
        const char2 = str.charAt(i + 1);
        const char2Code = str.charCodeAt(i + 1);
        let isCodeValid = false;
        if ((char2Code >= 48 && char2Code <= 57) || (char2Code >= 97 && char2Code <= 102)) {
          color = char2Code <= 57 ? char2Code - 48 : char2Code - 87;
          bold = italic = obfuscated = underline = strikethrough = false;
          isCodeValid = true;
        } else if (char2 === "k") isCodeValid = obfuscated = true;
        else if (char2 === "l") isCodeValid = bold = true;
        else if (char2 === "m") isCodeValid = strikethrough = true;
        else if (char2 === "n") isCodeValid = underline = true;
        else if (char2 === "o") isCodeValid = italic = true;
        else if (char2 === "r") {
          isCodeValid = true;
          color = -1;
          bold = italic = obfuscated = underline = strikethrough = false;
        }

        span.removeAttr("class");
        if (color >= 0)
          span.addClass(`mcmodder-format-color`).addClass(`mcmodder-format-color-${color}`);
        if (obfuscated) span.addClass(`mcmodder-format-obfuscated`);
        if (bold) span.addClass(`mcmodder-format-bold`);
        if (strikethrough) span.addClass(`mcmodder-format-strikethrough`);
        if (underline) span.addClass(`mcmodder-format-underline`);
        if (italic) span.addClass(`mcmodder-format-italic`);

        if (isCodeValid) {
          $(`<span>`)
            .attr("class", span.attr("class"))
            .addClass("mcmodder-format-formatter")
            .text(str.slice(i, i + 2))
            .appendTo(res);
          i += 2;
        } else {
          break;
        }
      }

      let substr = "";
      do {
        substr += str.charAt(i++);
      } while (str.charAt(i) != "\u00a7" && i < length);
      span.text(substr).appendTo(res);
    }
  } else $("<span>").text(str).appendTo(res);

  res.find("span").each((_, c) => {
    const content = c.innerHTML;
    const matched = content.match(/%\d*\.{0,1}\d*s/g);
    let result = content;
    if (matched) {
      matched.forEach((e) => (result = result.replaceAll(e, `<code>${e}</code>`)));
      c.innerHTML = result;
    }
  });

  return res.prop("outerHTML");
}

/** 获取 UTC+8（北京时间）0 点的毫秒时间戳，`num` 为相对天数偏移（正数向后，负数向前） */
export function getStartTime(d: number | Date, num = 1) {
  const time = typeof d === "number" ? d : d.getTime();
  // UTC+8 为固定偏移（无夏令时），先将时间平移到 UTC+8 的本地坐标再按整天取整
  const offset = 8 * 60 * 60 * 1000;
  const day = 24 * 60 * 60 * 1000;
  return Math.floor((time + offset) / day) * day - offset + day * num;
}

/** 格式化为 `YYYY-M-D` 日期字符串 */
export function getFormattedDate(date = new Date()) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** 格式化为 `YYYY年M月D日` 中文日期字符串 */
export function getFormattedChineseDate(date = new Date()) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

/** 格式化为 `HH:MM:SS` 24 小时制时间字符串 */
export function getFormatted24hTime(date = new Date()) {
  return `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}:${date.getSeconds().toString().padStart(2, "0")}`;
}

/** 格式化为 `YYYY-M-D HH:MM:SS` 日期时间字符串 */
export function getFormattedDateTime(date = new Date()) {
  return `${getFormattedDate(date)} ${getFormatted24hTime(date)}`;
}

/** 站点显示的时间不带时区，固定按 UTC+8 解析，避免脚本在其它时区运行时倒计时整体偏移 */
export function parseUTC8Time(text: string | null) {
  const match = text?.matchAll(/\d+/g);
  if (!match) return Date.parse(text ?? "");
  const [year, month, day, hour, minute, second] = match;
  return Date.UTC(+year, +month - 1, +day, +hour, +minute, +second) - 8 * 60 * 60 * 1000;
}

/** 清除正文中的百科格式化占位符（如 `[h1=]`） */
export function clearContextFormatter(e: string) {
  e = " " + e;
  const r = Values.ignoredContextFormatters;
  let m = true;
  while (m) {
    m = false;
    r.forEach(function (i) {
      const p = e.indexOf("[" + i);
      if (p > -1) {
        if (e.slice(p).indexOf("]") < 0) return;
        m = true;
        const s = e
          .slice(p)
          .split("]")[0]
          .replace("[" + i, "");
        if (i.indexOf("=") > -1) e = e.replace(e.slice(p).split("]")[0] + "]", s);
        else e = e.replace(e.slice(p).split("]")[0] + "]", "");
      }
    });
  }
  return e.replace(" ", "");
}

/** 计算清除格式化占位符后正文的 UTF-8 字节长度 */
export function getContextLength(e: string) {
  const encoder = new TextEncoder();
  const r = clearContextFormatter(e);
  return encoder.encode(r).length;
}

/** 比较两个点分版本号：`v1>v2` 返回 1，`v1<v2` 返回 -1，相等返回 0 */
export function versionCompare(v1: string, v2: string) {
  const p1 = v1.split(".").map(Number);
  const p2 = v2.split(".").map(Number);
  for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
    const n1 = p1[i] || 0;
    const n2 = p2[i] || 0;
    if (n1 > n2) return 1;
    if (n1 < n2) return -1;
  }
  return 0;
}

/** 校验 `version` 是否受指定 `loaderID` 支持（支持列表为空视为全支持，`>=` 前缀表示最低版本） */
export function validateVersionForLoaderID(version: string, loaderID: string) {
  const list = Values.loaderSupportVersions[
    loaderID as keyof typeof Values.loaderSupportVersions
  ] as Readonly<string[]> | undefined;
  return (
    !list ||
    list.includes(version) ||
    (list[0].includes(">=") && versionCompare(version, list[0].split(">=")[1]) > -1)
  );
}

/** 将 `loaderName` 映射为 loaderID 后，校验 `version` 是否受支持 */
export function validateVersionForLoaderName(version: string, loaderName: string) {
  return validateVersionForLoaderID(
    version,
    Values.loaderID[loaderName as keyof typeof Values.loaderID],
  );
}

/** 拼接模组完整名称：`[abbr] name (ename)`；接受三个字符串参数或一个 `Class` 对象 */
export function getClassFullName(name: string, ename: string, abbr: string): string;
export function getClassFullName(data: Class): string | undefined;
export function getClassFullName(
  ...args: [name: string, ename: string, abbr: string] | [data: Class]
) {
  const name = (args.length === 1 ? args[0].name : args[0]).trim();
  const ename = (args.length === 1 ? args[0].englishName : args[1]).trim();
  const abbr = (args.length === 1 ? args[0].abbr : args[2]).trim();
  if (!name) return undefined;
  let res = "";
  if (abbr) res += `[${abbr}] `;
  res += name;
  if (ename) res += ` (${ename})`;
  return res;
}

/** 解析模组完整名称，拆分为 `{ className, classEname, classAbbr }` */
export function parseClassFullName(fullName: string): ClassName {
  let abbr = "",
    name = "",
    ename = "",
    indexOf: number;
  if (fullName) {
    fullName = fullName.trim();
    if (fullName.charAt(0) === "[") {
      indexOf = fullName.indexOf("]");
      abbr = fullName.slice(1, indexOf);
      fullName = fullName.slice(indexOf + 1).trim();
    } else {
      abbr = "";
    }
    indexOf = fullName.lastIndexOf(" (");
    if (indexOf >= 0) {
      name = fullName.slice(0, indexOf);
      ename = fullName.slice(indexOf + 2, -1);
    } else {
      name = fullName;
      ename = "";
    }
  }
  return {
    className: name.trim(),
    classEname: ename.trim(),
    classAbbr: abbr.trim(),
  };
}

/** 拼接物品完整名称：`name (ename)`，无英文名时仅返回名称 */
export function getItemFullName(name: string, ename?: string | null) {
  let res = name.trim();
  const trimedEname = ename?.trim();
  if (trimedEname) res += ` (${trimedEname})`;
  return res;
}

/** 解析物品完整名称，拆分为 `{ name, englishName }` */
export function parseItemFullName(fullName: string) {
  const pos = fullName.lastIndexOf(" (");
  const name = pos >= 0 ? fullName.slice(0, pos) : fullName;
  const englishName = pos >= 0 ? fullName.slice(pos + 2, -1) : "";
  return { name, englishName };
}
