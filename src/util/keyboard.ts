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
      if ((e.keyCode >= 65 && e.keyCode <= 90) || (e.keyCode >= 98 && e.keyCode <= 123))
        c = String.fromCharCode(e.keyCode).toUpperCase();
      else if (e.keyCode >= 48 && e.keyCode <= 57) c = String.fromCharCode(e.keyCode);
      else c = e.key;
    } else c = e.key;
    k.push(c);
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
    return `<kbd>${data}</kbd>`;
  });
  return HTMLList.join("");
}

/** 判断按键 `b` 是否与 `a` 匹配（修饰键必须全满足，keyCode 忽略大小写差异） */
export function isKeyMatch(a: Key, b: Key) {
  // b需要匹配a
  if (!Object.keys(a).length) return false;
  if (a.ctrlKey && !b.ctrlKey) return false;
  if (a.shiftKey && !b.shiftKey) return false;
  if (a.altKey && !b.altKey) return false;
  if (a.metaKey && !b.metaKey) return false;
  if (a.keyCode && b.keyCode) {
    let keyCodeA = a.keyCode;
    let keyCodeB = b.keyCode;
    if (keyCodeA >= 98 && keyCodeA <= 123) keyCodeA -= 32;
    if (keyCodeB >= 98 && keyCodeB <= 123) keyCodeB -= 32;
    if (keyCodeA !== keyCodeB) return false;
  }
  return true;
}
