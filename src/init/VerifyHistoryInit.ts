import { Utils } from "../Utils";
import { Init } from "./Init";
import { VerifyPageInit } from "./VerifyPageInit";
import { sanitizeHTML } from "../vue/composables/useSanitizedHTML";

export class VerifyHistoryInit extends Init {
  private stopExpand = false;
  canRun() {
    return this.parent.href.includes("/verify.html");
  }
  run() {
    // 页面标记：base-lite.css 的待审列表表格软化规则以此限定作用域
    //（该表是站点原生 DOM，样式常驻生效，故必须走标记类门控而非裸选择器）
    document.documentElement.classList.add("mcmodder-verify-page");
    if (this.configs.getSettings("autoExpandPage")) {
      this.stopExpand = false;
      const maxPage = parseInt($(".pagination span").text().split(" / ")[1]?.split(" 页")[0]);
      const param = window.location.href.split("verify.html?")[1]?.split("&page=")[0];
      if (!param || !maxPage || $(".badge-secondary").text().includes("最近100条")) {
        // 带时间范围搜索但结果不足一页：告知用户而非静默跳过（日常访问无搜索参数时不打扰）
        if (param && !maxPage && !$(".badge-secondary").text().includes("最近100条")) {
          Utils.commonMsg("该时间范围内的结果不足一页，无需展开~");
        }
        new VerifyPageInit(this.parent).run();
        return;
      }
      const getHistoryPage = (id: number) => {
        void this.parent.web
          .createRequest(
            {
              url: `${this.parent.hostname}/verify.html?${param}&page=${id}`,
              method: "GET",
              headers: { "Content-Type": "text/html; charset=UTF-8" },
            },
            "展开历史审核记录",
          )
          .then((resp) => {
            if (!resp.responseText) {
              Utils.commonMsg("加载历史审核记录失败...", false);
              return;
            }
            // 不依赖油猴的 responseXML（不同实现/版本对 HTML 响应是否填充行为不一），
            // 统一用 responseText 自行解析，确定性执行。搬运的行是远程页面片段（含
            // 提交者可控的附言文本），整批过 DOMPurify 白名单再进本文档。注意行是
            // <tr>：裸 <tr>/<td> 片段会在 DOMPurify 的正文语境解析中被 HTML 解析器
            // 直接丢弃（白名单无辜，2026-12-07 真机崩溃 + 探针实证），必须整批包进
            // <table><tbody> 语境清洗；行集合经一次 fragment 插入落位，不做逐行搬运
            const d = $(new DOMParser().parseFromString(resp.responseText, "text/html"));
            const rowsHtml = d
              .find(".verify-list-list-table tbody")
              .children()
              .toArray()
              .map((tr) => tr.outerHTML)
              .join("");
            const inserted = $(sanitizeHTML(`<table><tbody>${rowsHtml}</tbody></table>`))
              .find("tbody")
              .children()
              .appendTo(".verify-list-list-table tbody");
            // 元数据行模式：追加行逐批同款变换（原生行由页面加载时的 runMetaLine 变换，
            // 见 run() 展开分支）；tooltip 补绑在变换之后，移动过的节点照常被选中
            if (this.configs.getSettings("verifyMetaLine"))
              inserted
                .get()
                .forEach((tr) => VerifyPageInit.transformMetaLineRow(tr as HTMLElement));
            // 追加行到场时站点的 tooltip 初始化早已跑过（main.js 一次性选中既有元素，
            // 无事件委托），按站点同款参数补绑——否则附言/时间戳的全文 hover 渠道在
            // 追加行上是死的
            inserted
              .find("[data-toggle='tooltip']")
              .tooltip({ animation: false, delay: { show: 200 } });
            if (id < maxPage && !this.stopExpand) setTimeout(() => getHistoryPage(++id), 1e3);
            else {
              // 逐页成功 toast 已移除：数百页场景 1s/条连弹是噪音（2026-12-07 用户
              // 点名，与 history 同批），进度由表格本身增长可见，收尾一次总结
              Utils.commonMsg(`展开${this.stopExpand ? "中止" : "完成"}，已加载 ${id - 1} 页~`);
              new VerifyPageInit(this.parent).run();
            }
          })
          .catch(() => {
            // 网络层失败（断网/超时/排队超限，审计 B17）：失败 Toast 由 createRequest
            // 统一弹；自动展开链就地停止并按中止口径收尾，不再静默
            this.stopExpand = true;
            Utils.commonMsg("加载历史审核记录失败，展开中止~", false);
            console.error("[MCModder-Lite] 历史审核记录分页请求失败");
          });
      };
      Utils.commonMsg("准备自动展开，可随时按 Ctrl + C 取消~");
      $("html").bind("keydown", (e) => {
        // 输入框 / 可编辑区里的 Ctrl+C 是复制，不该被当成「取消自动展开」
        if (Utils.isEditableTarget(e)) return;
        if (Utils.isKeyMatch({ ctrlKey: true, keyCode: 67 }, e)) this.stopExpand = true;
      });
      getHistoryPage(2);
      $(".pagination").remove();
      // 元数据行模式：原生行随页面加载即变换，不等展开结束（run() 会在展开完成后
      // 再次进入 meta-line 分支，逐行幂等只补漏）
      if (this.configs.getSettings("verifyMetaLine")) new VerifyPageInit(this.parent).runMetaLine();
    } else {
      new VerifyPageInit(this.parent).run();
    }
  }
}
