import { escapeHTML } from "./data";
import { isMac } from "./runtime";

/** 生成跨平台 Ctrl 组合键：macOS 用 metaKey，其余用 ctrlKey */
export function getXplatCtrlCombinationKey(keyCode: number | string | Key): Key {
  if (typeof keyCode === "string") {
    keyCode = keyCode.toUpperCase().charCodeAt(0);
  }
  if (typeof keyCode === "number") {
    keyCode = { keyCode };
  }
  if (isMac()) {
    keyCode.metaKey = true;
  } else {
    keyCode.ctrlKey = true;
  }
  return keyCode;
}

/** 将 Key 对象拆解为修饰键+主键的字符串序列（如 `["Ctrl","Shift","C"]`） */
export function keyToRawList(e: Key) {
  if (!e.key && !e.keyCode) return [];
  const k = [];
  let c;
  if (e.ctrlKey) k.push(isMac() ? "Control" : "Ctrl");
  if (e.shiftKey) k.push("Shift");
  if (e.altKey) k.push(isMac() ? "Option" : "Alt");
  if (e.metaKey) k.push(isMac() ? "Command" : "Meta");
  if (!e.key || !["Control", "Shift", "Alt", "Meta"].includes(e.key)) {
    if (e.keyCode) {
      if (e.keyCode >= 65 && e.keyCode <= 90) c = String.fromCharCode(e.keyCode).toUpperCase();
      else if (e.keyCode >= 48 && e.keyCode <= 57) c = String.fromCharCode(e.keyCode);
      else c = e.key === " " ? "Space" : e.key;
    } else {
      c = e.key === " " ? "Space" : e.key;
    }
    if (c) k.push(c);
  }
  return k;
}

/** 将 Key 对象渲染为 `Ctrl + C` 形式的文本，空键返回「未指定」 */
export function keyToString(e: Key) {
  const list = keyToRawList(e);
  if (!list.length) return "未指定";
  return list.join(" + ");
}

/**
 * 在 Vue 组件中，请优先使用 `KeyDisplay` 子组件
 */
export function keyToHTML(e: Key) {
  const list = keyToRawList(e);
  const mac = isMac();
  const HTMLList = list.map((data) => {
    if (mac) {
      switch (data) {
        case "Ctrl":
        case "Control":
          data = "⌃‌";
          break;
        case "Shift":
          data = "⇧";
          break;
        case "Alt":
        case "Option":
          data = "⌥";
          break;
        case "Meta":
        case "Command":
          data = "⌘";
      }
    }
    return `<kbd>${escapeHTML(data)}</kbd>`;
  });
  return HTMLList.join("");
}

/** 判断按键 `b` 是否与 `a` 匹配（四修饰键严格相等；优先比对 keyCode，缺席时回落 key.toLowerCase()） */
export function isKeyMatch(a: Key, b: Key) {
  // b需要匹配a
  if (!a || (!a.key && !a.keyCode)) return false;
  if (Boolean(a.ctrlKey) !== Boolean(b.ctrlKey)) return false;
  if (Boolean(a.shiftKey) !== Boolean(b.shiftKey)) return false;
  if (Boolean(a.altKey) !== Boolean(b.altKey)) return false;
  if (Boolean(a.metaKey) !== Boolean(b.metaKey)) return false;
  if (a.keyCode && b.keyCode) {
    return a.keyCode === b.keyCode;
  }
  if (a.key && b.key) {
    return a.key.toLowerCase() === b.key.toLowerCase();
  }
  return false;
}
