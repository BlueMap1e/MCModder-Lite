import { clamp } from "./runtime";

/** 将形如 `rgb(r,g,b)` 的字符串转换为 `#rrggbb` */
export function rgbToHex(s: string) {
  return (
    "#" +
    s
      .replace(/(?:\(|\)|RGB|rgb)*/g, "")
      .split(",")
      .map((e) => parseInt(e))
      .reduce((p, q) => (p << 8) + q)
      .toString(16)
      .padStart(6, "0")
  );
}

/** 将 `#rrggbb`/`#rrggbbaa`/`#rgb`/`#rgba` 颜色字符串解析为 RGB/RGBA 对象，格式错误抛出异常 */
export function colorToRGB(color: string): RGB | RGBA {
  const colorFormatError = new Error("颜色代码的格式不正确。");
  const colorParseError = new Error("颜色代码解析失败。");
  if (color.charAt(0) != "#") {
    throw colorFormatError;
  }
  const dec = parseInt(color.slice(1), 16);
  if (isNaN(dec) || dec < 0) {
    throw colorParseError;
  }
  switch (color.length) {
    case 7:
      return {
        r: dec >> 16,
        g: (dec & 0x00ff00) >> 8,
        b: dec & 0x0000ff,
      };
    case 9:
      return {
        r: dec >>> 24,
        g: (dec & 0x00ff0000) >> 16,
        b: (dec & 0x0000ff00) >> 8,
        a: dec & (0x000000ff / 0xff),
      };
    case 4:
    case 5: {
      const t = ["#"];
      for (let i = 1; i < color.length; i++) {
        t.push(color.charAt(i).repeat(2));
      }
      return colorToRGB(t.join(""));
    }
    default:
      throw colorFormatError;
  }
}

/** 解析 `rgb(...)`/`rgba(...)` 字符串为 RGB/RGBA 对象，无法匹配时返回 null */
export function parseRGB(str: string): RGB | RGBA | null {
  if (/rgb\([0-9]{1,3},\s[0-9]{1,3},\s[0-9]{1,3}\)/.test(str)) {
    const numList = str.match(/[0-9]{1,3}/g)!.map(Number);
    return {
      r: numList[0],
      g: numList[1],
      b: numList[2],
    };
  } else if (/rgba\([0-9]{1,3},\s[0-9]{1,3},\s[0-9]{1,3},\s[0-9]{1,3}\)/.test(str)) {
    const numList = str.match(/[0-9]{1,3}/g)!.map(Number);
    return {
      r: numList[0],
      g: numList[1],
      b: numList[2],
      a: numList[3],
    };
  } else {
    return null;
  }
}

/** 将 RGB/RGBA 对象转为 `#rrggbb`/`#rrggbbaa` 字符串 */
export function RGBToColor(rgb: RGB) {
  const a = (rgb as RGBA).a;
  let dec = (rgb.r << 16) + (rgb.g << 8) + rgb.b;
  if (a != undefined) dec = dec * 256 + Math.round(a * 0xff);
  return "#" + dec.toString(16).padStart(a != undefined ? 8 : 6, "0");
}

/** 将 RGB/RGBA 对象转为 HSL/HSLA 对象（h 为 0-360 度，s/l 为 0-100） */
export function RGBToHSL(rgb: RGB): HSL | HSLA {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h: number,
    s: number,
    l = (max + min) / 2;

  if (delta === 0) {
    h = s = 0;
  } else {
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / delta) % 6;
        break;
      case g:
        h = (b - r) / delta + 2;
        break;
      case b:
        h = (r - g) / delta + 4;
        break;
      default:
        h = -1;
    }
    h = Math.round(h * 60);
    if (h < 0) h += 360;
    s = Math.round(s * 100);
  }

  l = Math.round(l * 100);
  const a = (rgb as RGBA).a;
  if (a != undefined) {
    return { h, s, l, a };
  }
  return { h, s, l };
}

/** 将 HSL/HSLA 对象转为 RGB/RGBA 对象 */
export function HSLToRGB(hsl: HSL): RGB | RGBA {
  const h = hsl.h;
  const s = hsl.s / 100;
  const l = hsl.l / 100;
  const a = (hsl as HSLA).a;

  const c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = l - c / 2;
  let r = 0,
    g = 0,
    b = 0;

  if (0 <= h && h < 60) {
    r = c;
    g = x;
    b = 0;
  } else if (60 <= h && h < 120) {
    r = x;
    g = c;
    b = 0;
  } else if (120 <= h && h < 180) {
    r = 0;
    g = c;
    b = x;
  } else if (180 <= h && h < 240) {
    r = 0;
    g = x;
    b = c;
  } else if (240 <= h && h < 300) {
    r = x;
    g = 0;
    b = c;
  } else if (300 <= h && h < 360) {
    r = c;
    g = 0;
    b = x;
  }

  r = Math.round((r + m) * 255);
  g = Math.round((g + m) * 255);
  b = Math.round((b + m) * 255);

  if (a != undefined) {
    return { r: r, g: g, b: b, a: a };
  }
  return { r: r, g: g, b: b };
}

/** 将颜色字符串或 RGB 对象转为 HSL 对象 */
export function colorToHSL(color: string | RGB) {
  const rgb = typeof color === "string" ? colorToRGB(color) : color;
  return RGBToHSL(rgb);
}

/** 将 HSL 对象转为 `#rrggbb` 字符串 */
export function HSLToColor(hsl: HSL) {
  return RGBToColor(HSLToRGB(hsl));
}

/** 按比例调整颜色明度：`ratio<1` 变暗，`ratio>1` 向纯色方向提亮 */
export function adjustColorBrightness(color: string | RGB, ratio: number) {
  const hsl = colorToHSL(color);
  let lightness = hsl.l;
  if (ratio < 1) lightness *= ratio;
  else lightness += (100 - lightness) * (ratio - 1);
  return HSLToColor({
    h: hsl.h,
    s: hsl.s,
    l: clamp(lightness, 0, 100),
  });
}

/** 反转颜色明度（lightness 取 100-l） */
export function reverseColorBrightness(color: string | RGB) {
  const hsl = colorToHSL(color);
  return HSLToColor({
    h: hsl.h,
    s: hsl.s,
    l: 100 - hsl.l,
  });
}

/** 设置颜色的明度为指定 lightness 值（自动限制在 0-100） */
export function setColorBrightness(color: string | RGB, lightness: number) {
  const hsl = colorToHSL(color);
  return HSLToColor({
    h: hsl.h,
    s: hsl.s,
    l: clamp(lightness, 0, 100),
  });
}

/** 设置颜色的透明度（alpha 自动限制在 0-1），返回 `#rrggbbaa` */
export function setColorAlpha(color: string, alpha: number) {
  const rgb = colorToRGB(color);
  return RGBToColor({
    r: rgb.r,
    g: rgb.g,
    b: rgb.b,
    a: clamp(alpha),
  } as RGBA);
}
