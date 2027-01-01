import { Init } from "./Init";

/**
 * 合成表添加/编辑页（/item/tab/）紧凑布局（tabCompactLayout，默认关）。
 *
 * 需求（2026-11-22 用户构图裁定）：单屏完成工作——隐藏说明性文字墙，数量框
 * 并入 GUI 右侧死区，记忆栏超行内部滚动。实现纪律（见 PROJECT-HISTORY §一/§四
 * 两轮尸检）：纯 CSS 重排 + 加法打标，不移动/销毁/重建任何节点，表单序列化
 * 契约（data-multi-name / slot-text-N）零接触；CSS 全部挂在 html 的
 * mcmodder-tab-compact marker 下（规则本体在 base-features.css / base-lite.css），GUI 服务器模板整块
 * 替换后样式按选择器自动重新命中，无需重建。
 *
 * 文字墙隐藏策略：p.tips 用内容指纹匹配后打 mcmodder-wall 类（快照实证部分
 * 模板会把「删除选中/清空所有」功能链接渲染进 tips——凡含链接的 tips 一律
 * 不隐藏，宁可留墙不可伤功能）。页首横幅由 marker 作用域 CSS 直接隐藏。
 *
 * GUI 注意事项 DIV（无类名）承载「摆放要求默认有序 / JEI 交叉箭头要改无序 /
 * 数量 -1 不消耗」等会改变提交正确性的规则（2026-12-03 用户裁定不能整块丢）。
 * 但它留在表单网格里像异物、也不该由 Lite 自绘控件承载站点提示——紧凑态把原 DIV
 * 隐藏，全文收进左栏「编辑帮助」成一行可展开的链接（addGuiTip()），排版沿用站点
 * 帮助文字，不新造卡片；GUI 模板整块替换后由 MutationObserver 刷新文案。
 *
 * 记忆/搜索面板由 AJAX 渲染（POST /frame/edit/table/ItemUsed/），tips 可能
 * 晚于 InitLoader 到场——按 300ms × 20 轮询补打（同 callEditor/pollCompacted
 * 先例），打标幂等。
 */
export class TabCompactInit extends Init {
  /** 已知说明性文字墙指纹；含功能链接的 tips 永不匹配隐藏 */
  private static readonly WALL_TEXT =
    /记忆120个|搜索参与此合成表|如果合成表使用了百科中尚未记录|请选择此合成表所使用的GUI|该合成的摆放要求|如有要求，请在此添加|该合成开始出现|该合成被移除|特别需要注意/;

  /**
   * 左栏「编辑帮助」文字墙（2026-11-22 用户指认「重复阅读的文字」）：欢迎语、
   * 编审部提醒打油诗、快捷键清单、小技巧。锚点护栏天然保住链接行与 QQ 群
   * 按钮（它们都含 <a>）；完成添加/改动附言/验证码等功能件不在此列。
   */
  private static readonly SIDEBAR_WALL =
    /欢迎加入MC百科|编审部提醒|玩法千万条|编辑不规范|Alt \+ [XQWZ]|Ctrl \+ Enter :|小技巧：选中|请填写改动附言/;

  /** GUI 模板替换后刷新左栏须知文案；只挂一次 */
  private guiObserver?: MutationObserver;
  private guiTimer = 0;

  canRun() {
    return /\/\/www\.mcmod\.cn\/item\/tab\/(add|edit)\//.test(this.parent.href);
  }

  run() {
    // 默认关：显式 opt-in（=== true），与默认开门禁的「!== false」语义相反
    if (this.configs.getSettings("tabCompactLayout") !== true) return;
    document.documentElement.classList.add("mcmodder-tab-compact");
    this.tagWalls();
    this.addGuiTip();
    this.watchGuiFrame();
    let round = 0;
    const timer = window.setInterval(() => {
      this.tagWalls();
      this.addGuiTip();
      this.watchGuiFrame();
      if (++round >= 20) window.clearInterval(timer);
    }, 300);
  }

  /** GUI 切换会整块替换 #item-table-gui-frame（AJAX），左栏须知文案要跟着换 */
  private watchGuiFrame() {
    if (this.guiObserver) return;
    const form = document.getElementById("edit-form");
    if (!form) return;
    this.guiObserver = new MutationObserver(() => {
      window.clearTimeout(this.guiTimer);
      this.guiTimer = window.setTimeout(() => this.addGuiTip(), 120);
    });
    this.guiObserver.observe(form, { childList: true, subtree: true });
  }

  /**
   * 把站点「使用此GUI时注意事项」收进左栏「编辑帮助」：一行链接 + 展开全文。
   *
   * 语义与位置：站点提示放在站点帮助栏里读起来才是帮助文字；Lite 不新造卡片、
   * 不加边框，链接沿用帮助文字排版。原文按纯文本读取（<br> → 换行），不经 HTML
   * 解析，遵守注入安全。无须知（部分 GUI 模板没有）时移除本行。
   */
  private addGuiTip() {
    const leftText = document.querySelector<HTMLElement>("div.left .common-rowlist-block .text");
    if (!leftText) return;
    const note = document.querySelector<HTMLElement>("#item-table-gui-frame > div:not(.gui)");
    const text = note ? TabCompactInit.readNoteText(note) : "";
    const existing = leftText.querySelector<HTMLElement>(".mcmodder-tab-gui-tip");
    if (text === "") {
      existing?.remove();
      return;
    }
    let tip = existing;
    if (!tip) {
      tip = document.createElement("p");
      tip.className = "mcmodder-tab-gui-tip";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "mcmodder-tab-gui-tip-toggle";
      toggle.textContent = "此 GUI 的注意事项";
      toggle.setAttribute("aria-expanded", "false");
      const body = document.createElement("span");
      body.className = "mcmodder-tab-gui-tip-body";
      body.hidden = true;
      const tipEl = tip;
      toggle.addEventListener("click", () => {
        body.hidden = !body.hidden;
        toggle.setAttribute("aria-expanded", String(!body.hidden));
        tipEl.classList.toggle("mcmodder-tab-gui-tip-open", !body.hidden);
      });
      tip.append(toggle, body);
      leftText.append(tip);
    }
    const body = tip.querySelector<HTMLElement>(".mcmodder-tab-gui-tip-body");
    if (body && body.textContent !== text) body.textContent = text;
  }

  /** 取站点须知的纯文本（<br> 换成换行；不解析、不复制站点 HTML） */
  private static readNoteText(note: HTMLElement): string {
    const parts: string[] = [];
    note.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) parts.push(child.textContent ?? "");
      else if ((child as HTMLElement).tagName === "BR") parts.push("\n");
      else parts.push(child.textContent ?? "");
    });
    return (
      parts
        .join("")
        .replace(/\n{2,}/g, "\n")
        // 链接标题已说明「此 GUI 的注意事项」，正文去掉站点自己的同名小标题，避免重复
        .replace(/^使用此GUI时注意事项[：:]\s*/, "")
        .trim()
    );
  }

  /** 给已知文字墙打标（纯加法：只加类；幂等；含链接的功能块跳过） */
  private tagWalls() {
    document.querySelectorAll("#edit-form p.tips").forEach((p) => {
      if (p.classList.contains("mcmodder-wall")) return;
      if (p.querySelector("a")) return;
      if (!TabCompactInit.WALL_TEXT.test(p.textContent ?? "")) return;
      p.classList.add("mcmodder-wall");
    });
    document.querySelectorAll(".left .text p").forEach((p) => {
      if (p.classList.contains("mcmodder-wall")) return;
      if (p.querySelector("a")) return;
      if (!TabCompactInit.SIDEBAR_WALL.test(p.textContent ?? "")) return;
      p.classList.add("mcmodder-wall");
    });
  }
}
