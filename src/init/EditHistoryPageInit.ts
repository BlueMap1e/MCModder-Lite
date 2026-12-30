import { Utils } from "../Utils";
import { sanitizeHTML } from "../vue/composables/useSanitizedHTML";
import { Init } from "./Init";

export class EditHistoryPageInit extends Init {
  private stopExpand = false;
  private startTime = "";
  private endTime = "";

  canRun() {
    return this.parent.href.includes("/history.html") || this.parent.href.includes("/history/");
  }
  private getHistoryPage(id: number, maxPage: number) {
    void this.parent.web
      .createRequest(
        {
          url: `${this.parent.hostname}/history.html?starttime=${this.startTime}&endtime=${this.endTime}&page=${id}`,
          method: "GET",
          headers: { "Content-Type": "text/html; charset=UTF-8" },
        },
        "展开历史编辑记录",
      )
      .then((resp) => {
        if (!resp.responseText) {
          Utils.commonMsg("加载历史编辑记录失败...", false);
          return;
        }
        // 不依赖油猴的 responseXML（不同实现/版本对 HTML 响应是否填充行为不一），
        // 统一用 responseText 自行解析，确定性执行。搬运的行是远程页面片段（含其他
        // 编辑者可控的记录文本），整批过 DOMPurify 白名单再进本文档——同族
        // VerifyHistoryInit 在 11-20 加固轮已改，此处当时漏防（审计 B16）。行是
        // <li>，正文语境解析合法存活（verify 的 <tr> 必须包表格语境，见该文件），
        // 仍统一包 <ul> 整批清洗 + 一次插入，避免逐行搬运的加载期重排。
        // 注意必须 .children() 而非 .find("ul")：直解析后集合根就是 <ul> 本身，
        // find 只搜后代必空（799f87e 曾因此整批展开静默零行，2026-12-07 真机回归）
        const d = $(new DOMParser().parseFromString(resp.responseText, "text/html"));
        const itemsHtml = d
          .find(".history-list-frame ul")
          .children()
          .toArray()
          .map((li) => li.outerHTML)
          .join("");
        $(sanitizeHTML(`<ul>${itemsHtml}</ul>`))
          .children()
          .appendTo(".history-list-frame ul");
        if (id < maxPage && !this.stopExpand)
          setTimeout(() => this.getHistoryPage(++id, maxPage), 1e3);
        else {
          // 逐页成功 toast 已移除：数百页场景下 1s/条连弹是噪音（2026-12-07 用户
          // 点名），进度由列表本身增长可见，收尾一次总结
          Utils.commonMsg(`展开${this.stopExpand ? "中止" : "完成"}，已加载 ${id - 1} 页~`);
          $(
            '<input id="mcmodder-history-search" class="form-control" placeholder="输入编辑记录内容以筛选...">',
          )
            .appendTo($(".history-list-head").first())
            .bind("change", (e) => {
              const s = (e.currentTarget as HTMLInputElement).value;
              $(".history-list-frame li").each((_, li) => {
                if (!$(li).text().includes(s)) $(li).hide();
                else $(li).removeAttr("style");
              });
            });
          this.parent.updateItemTooltip();
        }
      })
      .catch(() => {
        // 网络层失败（断网/超时/排队超限，审计 B17）：失败 Toast 由 createRequest
        // 统一弹；自动展开链就地停止并告知（与空响应分支同一口径）
        this.stopExpand = true;
        Utils.commonMsg("加载历史编辑记录失败...", false);
        console.error("[MCModder-Lite] 历史编辑记录分页请求失败");
      });
  }

  run() {
    const abortKey = { ctrlKey: true, keyCode: 67 };

    // 高亮最新编辑记录
    const lastView = new URLSearchParams(window.location.search).get("t");
    if (lastView != null) {
      $(".history-list-frame li")
        .filter((_, c) => Date.parse($(c).find(".time").text()?.split(" (")[0]) > Number(lastView))
        .addClass("mcmodder-mark-gold");
    }

    if (this.configs.getSettings("autoExpandPage")) {
      this.stopExpand = false;
      if ($(".badge-secondary").text() === "最近100条") return;
      const maxPage = parseInt($(".pagination span").text().split(" / ")[1]?.split(" 页")[0]);
      const param = new URLSearchParams(window.location.search);
      this.startTime = param.get("starttime") || "";
      this.endTime = param.get("endtime") || "";
      if (!maxPage) {
        // 带时间范围搜索但结果不足一页：告知用户而非静默跳过（日常访问无搜索参数时不打扰）
        if (param.get("starttime")) Utils.commonMsg("该时间范围内的结果不足一页，无需展开~");
        return;
      }
      Utils.commonMsg(`准备自动展开，可随时按 ${Utils.keyToString(abortKey)} 取消~`);
      $("html").bind("keydown", (e) => {
        // 输入框 / 可编辑区里的同名快捷键属于原生操作，不该中止自动展开
        if (Utils.isEditableTarget(e)) return;
        if (Utils.isKeyMatch(abortKey, e)) this.stopExpand = true;
      });
      this.getHistoryPage(2, maxPage);
      $(".pagination").remove();
    }
  }
}
