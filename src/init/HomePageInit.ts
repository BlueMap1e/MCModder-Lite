import { Utils } from "../Utils";
import { Init } from "./Init";
import { homeFocusOrder, normalizeHomeFocus } from "./homeFocus";
import { isPinned, parsePinnedIds, togglePinnedId } from "./pinnedMods";

export class HomePageInit extends Init {
  /** 置顶面板（v3 专用）；null = 未建 */
  private pinnedContentNode: JQuery | null = null;
  /** 最近浏览首屏是否已渲染（点击/自动聚焦共用，避免重复渲染） */
  private recentsRendered = false;

  canRun() {
    return this.parent.href.split(/[?#]/)[0] === `${this.parent.hostname}/`;
  }
  run() {
    // 函数覆写以兼容夜间模式
    if (typeof SearchOn != "undefined")
      SearchOn = () => {
        // 沿用原生点击清空默认提示词的逻辑，并将输入文字色切为当前主题文本色
        // eslint-disable-next-line @typescript-eslint/no-unused-expressions
        ("搜索MOD/资料/教程.." == $(".search_box #key").val().trim() &&
          ($(".search_box #key").val(""),
          $(".search_box #key").css("color", "var(--mcmodder-color-text)")),
          "搜索MOD/资料/教程.." == $(".m_center ._search .text").val().trim() &&
            ($(".m_center ._search .text").val(""),
            $(".m_center ._search .text").css("color", "var(--mcmodder-color-text)")));
      };

    if (this.configs.getSettings("rememberVisitedMods")) {
      this.initRecentlyVisitedMods();
    }
    // 置顶模组工作台
    if (this.configs.getSettings("pinnedMods")) {
      $("html").addClass("mcmodder-pinned");
      this.initPinnedMods();
      // 一个委托 handler 同时覆盖最近浏览卡片与置顶面板里的图钉
      $(".news_block .left").on("click.mcmodder-pinned", ".mcmodder-pin-toggle", (e) => {
        this.handlePinToggle($(e.currentTarget));
      });
    }
    // 主页默认标签页：按偏好顺序取第一个可用标签（最近浏览 / 置顶），
    // 都不可用则保持站点默认。
    this.applyHomeFocus();
  }

  private initRecentlyVisitedMods() {
    const recentlyVisitedMods = this.getRecentList();
    const maxPage = Math.ceil(recentlyVisitedMods.length / 10);
    if (maxPage === 0) return;
    let page = 0;
    this.recentsRendered = false;
    const container = $(".news_block .left");
    const textContainer = container.find(".text");
    const hoverNode = container.find("> .hover");
    const titleNode = $(`<li title="最近浏览的MOD" i="recent">最近浏览</li>`).insertAfter(
      textContainer.children("[i=edit]"),
    );
    const moreNode = $(`<a id="recent_more" title="查看更多最近浏览的MOD">更多 &gt;</a>`)
      .hide()
      .insertAfter(textContainer.children("#edit_more"));
    const contentNode = $(`<div id="indexNew_recent" class="blcok_frame">`)
      .hide()
      .appendTo(container);
    titleNode.click((e) => {
      const target = $(e.currentTarget);
      if (!target.hasClass("on")) {
        textContainer.find("li").removeClass("on");
        target.addClass("on");
        setTimeout(() => {
          container.children(".blcok_frame").hide();
          contentNode.fadeIn(100);
          hoverNode.stop().animate({ left: 222 }); // 0 -> 73 -> 148 -> 222
          textContainer.children("a").hide();
          if (maxPage > 1) {
            moreNode.show();
          }
          if (!this.recentsRendered) {
            this.renderRecentlyVisitedMods(contentNode, recentlyVisitedMods, 0);
            this.recentsRendered = true;
          }
        }, 250);
      }
    });
    moreNode.click(() => {
      page++;
      if (page >= maxPage) page = 0;
      this.renderRecentlyVisitedMods(contentNode, recentlyVisitedMods, page);
    });
  }

  private renderRecentlyVisitedMods(
    content: JQuery,
    list: RecentlyVisited[],
    page: number,
    mode: "recents" | "pinned" = "recents",
  ) {
    content.empty();
    const length = list.length;
    const maxItem = mode === "pinned" ? length : Math.min(length, (page + 1) * 10);
    const start = mode === "pinned" ? 0 : page * 10;
    // 置顶面板一律显示图钉（供取消），最近浏览面板在功能开启时显示（供置顶）
    const showPin = mode === "pinned" || this.configs.getSettings("pinnedMods");
    // 最近浏览路径不读置顶列表：置顶数据损坏/形态异常时不能拖垮 recents
    const pinnedIds = showPin ? new Set(this.getPinnedIds()) : new Set<number>();
    for (let i = start; i < maxItem; i++) {
      const { id, time } = list[i];
      // 快照可能缺失（设置编辑器按 ID 添加的未访问模组）：名称/封面回退默认值
      const data = this.configs.getAllClass(id) ?? {};
      const link = Utils.getClassURL(id);
      const block = $('<div class="block">').appendTo(content);
      const cover = $(`<a href=${link} target="_blank">`).appendTo(block);
      const now = Date.now();
      // 资料名与封面都来自站点数据，按不可信文本处理：名称转义、封面先过 safeURL
      const coverSrc = Utils.safeURL(
        data.cover ?? "https://www.mcmod.cn/pages/class/images/none.jpg",
      );
      $(
        `<img class="img" src="${Utils.escapeHTML(coverSrc)}" onerror="this.src='https://www.mcmod.cn/pages/class/images/none.jpg'">`,
      ).appendTo(cover);
      // 置顶卡片无时间语义：时间行仅在最近浏览模式渲染
      const timeBlock =
        mode === "pinned"
          ? ""
          : `
          <div class="info">
            <div title="最近浏览时间: ${Utils.getFormattedDateTime(new Date(time))}" class="time">
              <i></i>
              ${Utils.getFormattedChineseTime(time - now)}
            </div>
          </div>`;
      $(`
        <div class="info">
          <div class="name">
            <a target="_blank" href="${link}">${Utils.escapeHTML(data.name ?? `模组 ${id}`)}</a>
          </div>${timeBlock}
        </div>
      `).appendTo(block);
      if (showPin) {
        // 图钉盖在卡片右上角：卡片本体是链接，钮必须是卡的子元素而非锚内元素。
        // 图标用内联 SVG（currentColor）——v3 主页不加载 FontAwesome，fa-* 类在真页是空白。
        const pinnedNow = pinnedIds.has(id);
        $(
          `<button type="button" class="mcmodder-pin-toggle${pinnedNow ? " mcmodder-pin-active" : ""}" data-mcmodder-pin-id="${id}" title="${pinnedNow ? "取消置顶" : "置顶"}" aria-pressed="${pinnedNow}"><svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 2a2 2 0 0 1 2 2v2.5l2 2.5v1H8.6v3.2l-.6 1.3-.6-1.3V10H4V9l2-2.5V4a2 2 0 0 1 2-2z"/></svg></button>`,
        ).appendTo(block);
      }
    }
  }

  /** 在 v3 主页「最近浏览」后面插一个「置顶模组」tab + 面板（空集也建，常驻） */
  private initPinnedMods() {
    if (this.pinnedContentNode) return;
    const container = $(".news_block .left");
    if (container.length === 0) return;
    const textContainer = container.children(".text");
    const hoverNode = container.children(".hover");
    const recentsTitle = textContainer.children('li[i="recent"]');
    const titleNode = $('<li title="置顶模组" i="mcmodder-pinned">置顶模组</li>');
    if (recentsTitle.length > 0) {
      recentsTitle.after(titleNode);
    } else {
      titleNode.insertAfter(textContainer.children('li[i="edit"]'));
    }
    const contentNode = $('<div id="mcmodder-pinned-list" class="blcok_frame">')
      .hide()
      .appendTo(container);
    this.pinnedContentNode = contentNode;

    titleNode.on("click.mcmodder-pinned", () => {
      if (titleNode.hasClass("on")) return;
      // v3 站点只认三个原生 tab，自有 tab 自己补同一套三动作（照抄最近浏览）
      textContainer.children("li").removeClass("on");
      titleNode.addClass("on");
      setTimeout(() => {
        container.children(".blcok_frame").hide();
        contentNode.fadeIn(100);
        hoverNode.stop().animate({ left: titleNode.position().left });
        textContainer.children("a").hide();
        this.renderPinnedMods();
      }, 250);
    });

    this.renderPinnedMods();
  }

  /** 主页自动聚焦回落到置顶：无最近浏览 tab 且置顶集非空时，直接落位置顶面板 */
  private focusPinnedTab() {
    const container = $(".news_block .left");
    const textContainer = container.children(".text");
    const titleNode = textContainer.children('li[i="mcmodder-pinned"]');
    const contentNode = this.pinnedContentNode;
    if (!titleNode.length || !contentNode) return;
    textContainer.children("li").removeClass("on");
    titleNode.addClass("on");
    container.children(".blcok_frame").hide();
    contentNode.show();
    textContainer.children("a").hide();
    container.children(".hover").stop().css({ left: titleNode.position().left });
    this.renderPinnedMods();
  }

  /** 按偏好顺序取第一个可用的 Lite 标签；都不可用则保持站点默认 */
  private applyHomeFocus() {
    const pref = normalizeHomeFocus(this.configs.getSettings("homeFocusTarget"));
    for (const target of homeFocusOrder(pref)) {
      if (target === "recents" && this.canFocusRecents()) {
        this.focusRecentsTab();
        return;
      }
      if (target === "pinned" && this.canFocusPinned()) {
        this.focusPinnedTab();
        return;
      }
    }
  }

  private canFocusRecents(): boolean {
    if (this.getRecentList().length === 0) return false;
    return $('.news_block .left .text li[i="recent"]').length > 0;
  }

  private canFocusPinned(): boolean {
    return this.pinnedContentNode !== null && this.getPinnedIds().length > 0;
  }

  /** 直接落位「最近浏览」（跳过 250ms 点击动画；首屏未渲染时补渲染） */
  private focusRecentsTab() {
    const container = $(".news_block .left");
    const textContainer = container.find(".text");
    const titleNode = textContainer.children('li[i="recent"]');
    const contentNode = $("#indexNew_recent");
    if (!titleNode.length || !contentNode.length) return;
    textContainer.find("li").removeClass("on");
    titleNode.addClass("on");
    container.children(".blcok_frame").hide();
    const list = this.getRecentList();
    if (!this.recentsRendered || !contentNode.children().length) {
      this.renderRecentlyVisitedMods(contentNode, list, 0);
      this.recentsRendered = true;
    }
    contentNode.show();
    textContainer.children("a").hide();
    if (list.length > 10) {
      $("#recent_more").show();
    }
    container.find("> .hover").stop().css({ left: 222 }); // 与点击动画同终点
  }

  private getRecentList(): RecentlyVisited[] {
    // 反转必须在副本上进行：getSettings 返回的是 StorageBuffer 缓存的活数组，
    // 原地 reverse() 会污染同页后续读取
    return [...(this.configs.getSettings("recentlyVisitedMods") ?? [])].reverse();
  }

  /** 重画置顶面板：空集显示引导，不拆 tab */
  private renderPinnedMods() {
    const content = this.pinnedContentNode;
    if (!content) return;
    const ids = this.getPinnedIds();
    if (ids.length === 0) {
      const hint = $('.news_block .left .text li[i="recent"]').length
        ? "还没有置顶模组。在「最近浏览」卡片右上角点图钉，或在设置 →「置顶模组列表」里添加模组 ID。"
        : "还没有置顶模组。在设置 →「置顶模组列表」里添加模组 ID。";
      content.empty();
      $('<div class="mcmodder-pinned-empty"></div>').text(hint).appendTo(content);
      return;
    }
    this.renderRecentlyVisitedMods(
      content,
      ids.map((id) => ({ id, time: Date.now() })),
      0,
      "pinned",
    );
  }

  /** 图钉点击：切换置顶集，更新同 ID 的所有图钉，重画置顶面板 */
  private handlePinToggle(button: JQuery) {
    const id = Number(button.attr("data-mcmodder-pin-id"));
    if (!Number.isInteger(id) || id <= 0) return;
    const nowPinned = !isPinned(this.getPinnedIds(), id);
    this.configs.setSettings("pinnedModsList", togglePinnedId(this.getPinnedIds(), id).join(","));
    $(`.mcmodder-pin-toggle[data-mcmodder-pin-id="${id}"]`)
      .toggleClass("mcmodder-pin-active", nowPinned)
      .attr("title", nowPinned ? "取消置顶" : "置顶")
      .attr("aria-pressed", String(nowPinned));
    this.renderPinnedMods();
  }

  private getPinnedIds(): number[] {
    return parsePinnedIds(this.configs.getSettings("pinnedModsList"));
  }
}
