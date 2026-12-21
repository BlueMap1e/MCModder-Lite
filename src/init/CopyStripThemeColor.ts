/**
 * 复制文本不携带主题背景色。
 *
 * Chromium（Blink）在用户按 Ctrl+C 生成剪贴板 `text/html` 时，会把节点当前的计算样式
 * （含深色模式下的 `background-color` / `color`）内联写入 `<span style="...">`，
 * 导致深色模式下复制网页正文、再在浅色模式或富文本编辑器中粘贴时出现黑底白字。
 * Firefox（Gecko）本身不内联计算样式，但走同一路径同样安全无副作用。
 *
 * 本模块在捕获阶段拦截非编辑态的 `copy` 事件，改用 `Range.cloneContents()` 克隆
 * 原始 DOM 片段（绕过浏览器的计算样式内联序列化），剥离残留的内联背景色后写入
 * `text/html` 与 `text/plain`。
 *
 * 同时用于主站（`Mcmodder.ts`）与社群（`main.ts` bbs 分支），因此保持为无宿主依赖
 * 的叶子模块。
 */

let installed = false;
let featureEnabled = false;

/** 判断事件目标或焦点节点是否属于应交由原生/编辑器处理复制的控件 */
export function shouldBypassCopyTarget(
  tagName: string | null | undefined,
  isContentEditable: boolean,
  inCodeEditor: boolean,
): boolean {
  if (isContentEditable || inCodeEditor) {
    return true;
  }
  const tag = (tagName ?? "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function isEditableOrCodeContext(target: EventTarget | null): boolean {
  const el =
    target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  const active = document.activeElement;
  const checkEl = el ?? (active instanceof Element ? active : null);
  if (!checkEl) {
    return false;
  }
  const isContentEditable = checkEl instanceof HTMLElement ? checkEl.isContentEditable : false;
  const inCodeEditor = checkEl.closest(".CodeMirror, .ace_editor") !== null;
  return shouldBypassCopyTarget(checkEl.tagName, isContentEditable, inCodeEditor);
}

/** 从克隆片段中剥离残留的内联背景色（保留字体、粗体、链接等语义结构） */
export function stripInlineBackgrounds(root: Element): void {
  const targets: Element[] = [root, ...root.querySelectorAll("[style]")];
  for (const node of targets) {
    if (!(node instanceof HTMLElement)) {
      continue;
    }
    const style = node.style;
    if (style.backgroundColor || style.background) {
      style.removeProperty("background-color");
      style.removeProperty("background");
      if ((node.getAttribute("style") ?? "").trim() === "") {
        node.removeAttribute("style");
      }
    }
  }
}

function handleCopy(event: ClipboardEvent): void {
  if (!featureEnabled || !event.clipboardData) {
    return;
  }
  if (isEditableOrCodeContext(event.target)) {
    return;
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return;
  }
  const plainText = selection.toString();
  if (!plainText) {
    return;
  }

  const container = document.createElement("div");
  for (let i = 0; i < selection.rangeCount; i++) {
    container.appendChild(selection.getRangeAt(i).cloneContents());
  }
  stripInlineBackgrounds(container);
  const html = container.innerHTML;
  if (!html) {
    return;
  }

  event.clipboardData.setData("text/plain", plainText);
  event.clipboardData.setData("text/html", `<!--StartFragment-->${html}<!--EndFragment-->`);
  event.preventDefault();
}

export const installCopyStripThemeColor = (enabled: boolean): void => {
  featureEnabled = enabled;
  if (installed) {
    return;
  }
  installed = true;
  document.addEventListener("copy", handleCopy);
};
