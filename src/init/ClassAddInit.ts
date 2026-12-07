import { Utils } from "../Utils";
import { Init } from "./Init";
import { sanitizeHTML } from "../vue/composables/useSanitizedHTML";

export class ClassAddInit extends Init {
  canRun() {
    return this.parent.href.includes("/class/add/");
  }

  private refreshCrashList() {
    const crashList = $(".title.text-danger").first().next();
    crashList
      .children()
      .first()
      .append(` (${crashList.find(".text-danger").length.toLocaleString()})`);
  }

  private runCrashProtector() {
    const button = $("#mcmodder-crash-protector");
    button.html("[刷新中...]");
    void this.parent.web
      .createRequest(
        {
          url: `${this.parent.hostname}/class/add/`,
          method: "GET",
        },
        "防撞车",
      )
      .then((resp) => {
        // 不依赖 responseXML（不同实现/版本对 HTML 响应是否填充行为不一，同族
        // EditHistoryPageInit 已统一 responseText 自行解析——审计 B17 点名的依赖点）；
        // 空响应同样归位按钮（审计 B17：reject 与空响应两条路都曾把按钮永久停在加载态）
        if (!resp.responseText) {
          button.html("[刷新]");
          return;
        }
        const doc = $(new DOMParser().parseFromString(resp.responseText, "text/html"));
        // 远端 class/add 页片段（含其他编辑者正在填写的模组名）过白名单再写入
        $("div.common-rowlist-block:nth-child(2) > div:nth-child(2)").html(
          sanitizeHTML(
            doc.find("div.common-rowlist-block:nth-child(2) > div:nth-child(2)").html() ?? "",
          ),
        );
        button.html("[刷新]");
        Utils.commonMsg("刷新成功！");
        this.refreshCrashList();
      })
      .catch(() => {
        // 失败 Toast 由 createRequest 统一弹；这里只把按钮放回可重试态
        // （审计 B17：reject 曾无 catch，async 函数一抛按钮永久停在「[刷新中...]」）
        button.html("[刷新]");
      });
  }

  run() {
    // 提醒撞车小助手
    $('<a id="mcmodder-crash-protector">[刷新]</a>')
      .appendTo($("div.text-danger").first())
      .click(() => {
        this.runCrashProtector();
      });
    this.refreshCrashList();

    if (this.configs.getSettings("classAddHelper")) {
      $("#edit-page-2, #edit-page-3").attr("class", "tab-pane active");
      $("div.swiper-container").remove();
    }

    this.parent.editorLoad();
  }
}
