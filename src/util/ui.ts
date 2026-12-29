import { Values } from "../Values";

/** 打开 QQ 互联的 OAuth 登录窗口 */
export function toQzoneLogin() {
  window.open(
    `${Values.hostname}/plugs/loginConnect/qqConnect/oauth/index.php`,
    "TencentLogin",
    "width=755,height=515,menubar=0,scrollbars=0,resizable=0,status=1,titlebar=0,toolbar=0,location=1",
  );
}

/** 弹出统一样式的消息提示（优先使用百科的 `common_msg`，否则回退到 `swal`） */
export function commonMsg(message: string, isok: boolean = true, title: string = "") {
  const defaultTitle = isok ? "提示" : "错误";
  if (typeof common_msg === "function") {
    common_msg(title || defaultTitle, message, isok ? "ok" : "err");
  } else if (typeof swal === "function") {
    // 使用了 v3 的特殊 swal
    // eslint-disable-next-line
    (swal as any)({
      type: isok ? "success" : "error",
      title: defaultTitle,
      text: message,
      button: false,
      timer: 3e3,
    });
  }
}

/**
 * 基于 SweetAlert2 创建模态框，并支持事件拦截：
 * 当捕获阶段的事件发生在模态框内部时，阻止其继续向外冒泡并交由对应的回调处理。
 */
export function createModal(
  option: SweetAlertOption,
  interceptEvents: Record<string, (ev: Event) => unknown> = {},
) {
  void swal.fire(option).finally(() => {
    Object.entries(events).forEach(([eventName, callback]) => {
      window.removeEventListener(eventName, callback, true);
    });
  });
  const modal = $(".swal2-modal").get(0);
  const events: Record<string, (this: Window, ev: Event) => unknown> = {};
  Object.entries(interceptEvents).forEach(([eventName, callback]) => {
    events[eventName] = (ev: Event) => {
      // Escape 留给 SweetAlert2 关闭弹窗，不在捕获阶段阻断冒泡
      if (ev instanceof KeyboardEvent && ev.key === "Escape") {
        return;
      }
      const target = ev.target;
      if (
        modal &&
        target instanceof Node &&
        !(target instanceof Document) &&
        modal.contains(target)
      ) {
        ev.stopPropagation();
        callback(ev);
      }
    };
  });
  Object.entries(events).forEach(([eventName, callback]) => {
    window.addEventListener(eventName, callback, true);
  });
}

/**
 * 事件目标是否位于输入控件 / 可编辑区。
 *
 * 全局级快捷键（尤其是会 `preventDefault` 的）必须先放行这类目标，把 `Ctrl+A` / `Ctrl+C` /
 * `Ctrl+Z` 交还给浏览器和站点原生输入框；否则一旦绑在 `document.body` / `html` 上，
 * 全站所有普通输入框的编辑操作都会被吞掉。
 */
export function isEditableTarget(e: { target?: EventTarget | null } | null | undefined) {
  const target = e?.target;
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || !!target.closest("input, textarea, select"))
  );
}

/** 当前用户组是否可以进入通用后台 */
export function hasAdminAccess(permission: Permission) {
  return permission === "editor" || permission === "manager" || permission === "admin";
}

/** 当前用户组是否可以进入模组区审核，且可以通过/退回编辑（即并非只是审核助理） */
export function hasVerifyOperateAccess(permission: Permission) {
  return permission === "manager" || permission === "admin";
}

/** 当前用户组是否可以进入模组区审核（包括审核助理） */
export function hasVerifyAccess(permission: Permission) {
  return hasAdminAccess(permission);
}

/**
 * 高亮指定 jQuery 节点：添加 `mcmodder-mark-<color>` 类，可滚动到视口并在超时后移除高亮。
 *
 * @param jQueryNode 要高亮的目标节点。
 * @param color 高亮颜色，限 `gold`/`pink`/`aqua`/`greenyellow` 之一。
 * @param timeout 高亮持续毫秒数；`0`（默认）表示不自动移除。
 * @param scrollIntoView 是否先将节点平滑滚动到视口中央。
 */
export function highlight(jQueryNode: JQuery, color = "gold", timeout = 0, scrollIntoView = false) {
  const validColor = ["gold", "pink", "aqua", "greenyellow"];
  if (!validColor.includes(color)) {
    console.error(`Highlight color parameter must be within: [${validColor.join(", ")}]`);
    return;
  }
  const className = `mcmodder-mark-${color}`;
  jQueryNode.addClass(className);
  if (scrollIntoView)
    jQueryNode.get(0).scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  if (timeout > 0) setTimeout(() => jQueryNode.removeClass(className), timeout);
}

/** 获取元素相对文档的绝对坐标（含滚动偏移） */
export function getAbsolutePos(node: Element) {
  const rect = node.getBoundingClientRect();
  return {
    x: window.scrollX + rect.left,
    y: window.scrollY + rect.top,
  };
}

/**
 * 向指定文档的 head 注入 `<style>`，可用 `id` 去重。
 *
 * @param value 要注入的 CSS 文本。
 * @param id 样式标签的 id；若该 id 已存在则跳过注入。
 * @param doc 目标文档（默认当前 document，如编辑器 iframe 可传其 `document`）。
 */
export function addStyle(value: string, id = "", doc = document) {
  if (id && doc.getElementById(id)) return;
  const style = $('<style type="text/css">').appendTo($("head", doc)).html(value);
  if (id) style.attr("id", id);
}

/**
 * 撤遮罩淡入：向遮罩元素写入 body 的 0.3s 淡入动画，动画结束后移除节点。
 * 启动期三份同字面量片段（主站 StyleLoader 收尾 / 主站无 jQuery 早退路径 /
 * bbs clearScreenCover）的合并（审计 B14）。首帧时序属 harness 盲区，改动
 * 须真机冷加载对照：淡入平滑 / 遮罩无残留 / 无白闪。
 */
export function fadeOutSplash(splash: HTMLElement | undefined | null) {
  if (!splash) return;
  splash.textContent = `body { animation: mcmodder-fadein .3s ease forwards; } @keyframes mcmodder-fadein { from { opacity: 0; } to { opacity: 1; } }`;
  setTimeout(() => splash.remove(), 300);
}

/**
 * 向指定位置注入 `<script>`（内联 `content` 或外部 `src`），不等待加载结果。
 *
 * @param loc 挂载 `<script>` 的宿主元素。
 * @param content 内联脚本内容（与 `src` 二选一）。
 * @param src 外部脚本地址（与 `content` 二选一，以 async 方式加载）。
 * @param type 脚本类型（默认 `"text/JavaScript"`）。
 */
export function addScript(loc: HTMLElement, content: string | null, src?: string, type?: string) {
  const script = document.createElement("script");
  script.type = type ? type : "text/JavaScript";
  if (content) script.innerHTML = content;
  else if (src) {
    script.src = src;
    script.async = true;
  }
  loc.appendChild(script);
}

/** 判断元素是否通过 `display: none` 隐藏 */
export function isNodeHidden(node: Element | JQuery) {
  if ($(node).css("display") === "none") return true;
  return false;
}

/**
 * 为节点绑定点击复制到剪贴板的事件，复制成功后弹出提示。
 *
 * @param node 要绑定复制事件的节点（同时会加上 `mcmodder-copyable` 类）。
 * @param typeName 被复制内容的类型名，用于提示文案（如「物品名称」）。
 * @param copyData 要复制的内容；若不传则复制节点的 `textContent`。可传函数以在点击时惰性取值。
 */
export function addClickCopyEvent(
  node: JQuery,
  typeName: string,
  copyData?: string | number | (() => string | number),
) {
  node.addClass("mcmodder-copyable").click((e) => {
    const text =
      typeof copyData === "function" ? copyData() : copyData || e.currentTarget.textContent;
    void navigator.clipboard.writeText(text.toString());
    commonMsg(`${typeName}已成功复制到剪贴板~ (${text})`);
  });
}

/**
 * 刷新 `data-toggle="tooltip"` 元素的 tooltip。
 *
 * `root` 限定扫描范围：表格滚动重渲染时只处理表格内元素，而不是整页所有 tooltip
 * （JSON 表全量渲染时，整页重扫是渲染区间每次变化的主线程开销）。
 * 已初始化的元素跳过（Bootstrap 3 以 jQuery data `bs.tooltip` 记录实例），
 * 避免同一元素在每次滚动里反复走插件初始化。
 */
export function updateAllTooltip(root: Element | Document = document) {
  if (!$().tooltip) return null;
  const $elements = $('[data-toggle="tooltip"]', root);
  $elements.each((_, element) => {
    if (!$(element).data("bs.tooltip")) $(element).tooltip({});
  });
  return $elements;
}
