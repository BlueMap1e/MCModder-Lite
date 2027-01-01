import { Utils } from "../Utils";
import { TimerUtils } from "../widget/TimerUtils.ts";
import { Init } from "./Init";

export class CommentInit extends Init {
  private static readonly EXPAND_MAX_HEIGHT_PX = 300;
  /** 已完成注入的顶层短评行标记：MutationObserver 会因倒计时挂载等写入再次回调，靠它保证不重复注入 */
  private static readonly PROCESSED_ATTR = "data-mcmodder-comment-processed";
  /** 发布时间倒计时容器的标记类 */
  private static readonly PUBLISH_TIME_CLASS = "mcmodder-comment-publish-time";

  /** 当前观察的短评块根节点：站点重渲染后据此换挂观察者 */
  private commentRoot?: HTMLElement;
  /** 补扫防抖标记 */
  private sweepScheduled = false;

  canRun() {
    // 主站短评块为服务端渲染，启动时即存在；中心 / 作者页的留言板是动态渲染的，
    // 启动时多半还不存在，因此对这两种宿主页直接放行，由 run() 里的等待逻辑接管
    return (
      !!$(".common-comment-block.lazy").length ||
      this.parent.href.includes("center.mcmod.cn") ||
      this.parent.href.includes("/author/")
    );
  }

  /** 处理单个发布时间节点（幂等：已有容器则跳过） */
  private applyPublishTime(node: Element) {
    if (node.querySelector(`.${CommentInit.PUBLISH_TIME_CLASS}`)) return;
    const published = Utils.parseUTC8Time(node.textContent);
    // 括号放进我们自己的容器里，整体一次插入：不能把括号插到日期节点两侧，
    // 否则整个日期会被括起来；先渲染好文本再 append，避免中间态闪烁。
    const wrapper = document.createElement("span");
    wrapper.className = CommentInit.PUBLISH_TIME_CLASS;
    const timer = document.createElement("span");
    timer.className = TimerUtils.CLASSNAME;
    wrapper.append(document.createTextNode(" ("), timer, document.createTextNode(")"));
    TimerUtils.mountCountdown(timer, () => published, TimerUtils.DATAFORMATTER_ZH);
    node.append(wrapper);
  }

  private displayPublishTime(target: JQuery) {
    target.find(".comment-reply-row-time").each((_, node) => this.applyPublishTime(node));
  }

  private replaceMobileClientIcon(target: JQuery) {
    const legacy = target.find(".phone");
    if (legacy.length) {
      const icon = $(
        '<i class="mcmodder-mobileclient fa fa-mobile" data-toggle="tooltip" data-original-title="移动端用户">',
      );
      legacy.replaceWith(icon);
      icon.tooltip({});
    }
  }

  private renderPagination() {
    $("ul.pagination.common-pages > span").each((_, _e) => {
      // 站点重渲染翻页条后需要重新注入，已注入过的跳过
      const e = $(_e);
      if (e.hasClass("mcmodder-comment-goto")) return;
      e.addClass("mcmodder-comment-goto");
      // 先从站点原生文案提取页码再 append，避免自建文本与中文后缀把 maxPage 染成 NaN
      const match = e.text().match(/当前\s*(\d+)\s*\/\s*(\d+)/);
      const currentPage = match ? Number(match[1]) : NaN;
      const maxPage = match ? Number(match[2]) : NaN;
      const gotopage = $(`<input id="mcmodder-gotopage" class="form-control">`);
      e.append(`快速跳转至：第`, gotopage, `页。`);
      if (Number.isInteger(currentPage)) gotopage.val(currentPage);
      gotopage.change(() => {
        const raw = gotopage.val().trim();
        const value = /^\d+$/.test(raw) ? Number(raw) : NaN;
        if (
          !Number.isInteger(value) ||
          value < 1 ||
          (Number.isInteger(maxPage) && value > maxPage)
        ) {
          Utils.commonMsg("请输入一个合法的数值...", false);
          if (Number.isInteger(currentPage)) gotopage.val(currentPage);
          return;
        }
        comment_nowpage = value;
        get_comment(comment_container, comment_type);
      });
    });
  }

  private readonly commentObserver = new MutationObserver((mutationList) => {
    // 短评块被站点整块替换：旧观察者挂着的节点已脱离文档，换挂到新的块上
    if (this.commentRoot && !this.commentRoot.isConnected) {
      this.commentObserver.disconnect();
      this.commentRoot = undefined;
      if (this.attachCommentObserver()) this.catchUpExistingFloors();
      return;
    }
    // 防广告误触发：站点的广告楼层始终单独插入，遇到即跳过整批
    if (mutationList.some((mutation) => CommentInit.isAdFloor(mutation))) return;
    if (mutationList.some((mutation) => mutation.addedNodes.length > 0)) {
      // 时间戳同步补、不防抖：与站点渲染出的楼层同帧出现
      for (const mutation of mutationList) {
        for (const added of Array.from(mutation.addedNodes)) {
          if (added.nodeType !== Node.ELEMENT_NODE) continue;
          const el = added as Element;
          if (el.matches(".comment-reply-row-time")) this.applyPublishTime(el);
          el.querySelectorAll(".comment-reply-row-time").forEach((node) =>
            this.applyPublishTime(node),
          );
        }
      }
      this.scheduleSweep();
    }
  });

  /** 防抖合并的补扫：全量处理短评块内未标记的楼层 */
  private scheduleSweep() {
    if (this.sweepScheduled) return;
    this.sweepScheduled = true;
    setTimeout(() => {
      this.sweepScheduled = false;
      this.catchUpExistingFloors();
    }, 200);
  }

  /** 站点单独插入的广告楼层 */
  private static isAdFloor(mutation: MutationRecord) {
    return (Array.from(mutation.addedNodes) as HTMLElement[]).some(
      (e) => e.className === "google-auto-placed",
    );
  }

  private processCommentFloor(commentFloor: JQuery) {
    this.renderPagination();
    $("div.comment-row-content", commentFloor).each((_, c) => {
      const target = $(c);
      if (target.attr(CommentInit.PROCESSED_ATTR)) return;
      target.attr(CommentInit.PROCESSED_ATTR, "1");
      this.replaceMobileClientIcon(target);
    });
  }

  /** 把 MutationObserver 挂到短评块上；块尚未渲染时返回 false */
  private attachCommentObserver() {
    const commentContainer = $(".common-comment-block.lazy");
    if (!commentContainer.length) return false;
    const root = commentContainer.get(0) as HTMLElement;
    this.commentObserver.disconnect();
    this.commentRoot = root;
    this.commentObserver.observe(root, {
      childList: true,
      subtree: true,
    });
    return true;
  }

  /** 对挂载观察者之前已渲染的楼层做一次补处理 */
  private catchUpExistingFloors() {
    const root = this.commentRoot;
    if (!root) return;
    const scope = $(root);
    scope.find(".comment-floor").each((_, f) => this.processCommentFloor($(f)));
    this.displayPublishTime(scope);
  }

  run() {
    if (this.configs.getSettings("commentAutoFold") !== false) {
      Utils.addStyle(`.comment-row-text {max-height: ${CommentInit.EXPAND_MAX_HEIGHT_PX}px;}`);
    }
    const onBoardHost =
      this.parent.href.includes("center.mcmod.cn") || this.parent.href.includes("/author/");
    if (this.attachCommentObserver()) {
      this.catchUpExistingFloors();
    } else if (onBoardHost) {
      const waiter = new MutationObserver(() => {
        if (this.attachCommentObserver()) {
          waiter.disconnect();
          this.catchUpExistingFloors();
        }
      });
      window.setTimeout(() => waiter.disconnect(), 15000);
      waiter.observe(document.documentElement, { childList: true, subtree: true });
    }
  }
}
