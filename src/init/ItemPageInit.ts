import { Utils } from "../Utils";
import { MainText } from "../widget/MainText";
import { Init } from "./Init";

export class ItemPageInit extends Init {
  canRun() {
    return (
      this.parent.href.includes("/item/") &&
      this.parent.href.includes(".html") &&
      !this.parent.href.includes("/diff/") &&
      !this.parent.href.includes("/list/")
    );
  }

  run() {
    // 资料名称拆段（供点击复制主/次要名称与英文副标题弱化使用；两者均关闭时不改原生 h5 DOM）
    const fastCopyName = !!this.configs.getSettings("fastCopyName");
    if (fastCopyName || this.configs.getSettings("mcmodderUISkin")) {
      const itemTexts = $(".item-text");
      const isSingle = itemTexts.length === 1;
      const isGeneral = !isSingle && !itemTexts.first().children(".item-give").length;
      const skipLinkList = $(".item-skip-list ul a");
      $("span.name > h5").each((i, _c) => {
        const c = $(_c);
        const s = Utils.escapeHTML(c.text());
        let html: string;
        if ((!i && isGeneral) || isSingle) {
          const keywords = ($("meta[name=keywords]").attr("content") ?? "").split(",");
          const ename = Utils.escapeHTML(keywords[1] ?? "");
          const suffix = ` (${ename})`;
          html =
            ename && s.includes(suffix)
              ? `<a>${s.replace(suffix, "")}</a>${this.renderEname(ename)}`
              : `<a>${s}</a>`;
        } else if (skipLinkList.length) {
          const l = Utils.escapeHTML(skipLinkList.eq(isGeneral ? i - 1 : i).text());
          const prefix = `${l} (`;
          if (!l || l === s || !s.startsWith(prefix)) {
            html = `<a>${s}</a>`;
          } else {
            const ename = s.slice(prefix.length).replace(/\)$/, "");
            html = `<a>${l}</a>${ename ? this.renderEname(ename) : ""}`;
          }
        } else {
          // 极端情况，例如：综合资料只有 1 个子资料，此时主/次要名称拆分方式不一定准确
          const { name, englishName } = Utils.parseItemFullName(s);
          html = `<a>${name}</a>${englishName ? this.renderEname(englishName) : ""}`;
        }
        c.html(html);
        if (fastCopyName) {
          Utils.addClickCopyEvent(c.find("a"), "物品名称");
        }
      });
    }

    // 矿物词典
    $(".item-dict").each((_, c) => {
      if ($(c).contents().length) {
        const od = $(c).text().slice(6).split(",\u00a0");
        $(c).html("[矿物词典/物品标签] ");
        od.forEach((e) => {
          // 词条文本来自宿主页面：显示文本转义后再拼 HTML，链接过 safeURL
          //（不合法则跳过该条，不产出链接）
          const href = Utils.safeURL(Utils.getOredictURL(e.split(" (")[0]));
          if (!href) return;
          $(
            `<a href="${Utils.escapeHTML(href)}" target="_blank">${Utils.escapeHTML(e)}</a>`,
          ).appendTo(c);
        });
      }
    });

    $(".maintext .table")
      .filter((_, c) => $(c).css("width") === "100%")
      .css("width", "unset");
    const autoFoldTable = this.configs.getSettings("autoFoldTableEnabled")
      ? this.configs.getSettings("autoFoldTable")
      : 0;
    if (autoFoldTable) {
      $(".table.table-bordered.text-nowrap tbody")
        .filter((_, c) => $(c).children().length >= autoFoldTable)
        .find("tr:first-child th:last-child")
        .append(' [<a class="collapsetoggle">隐藏</a>]')
        .find(".collapsetoggle")
        .click((e) => {
          const button = $(e.currentTarget);
          const container = button.parent().parent().parent();
          const target = container.find("tr:not(tr:first-child)");
          if (button.text() === "显示") {
            target.show();
            button.text("隐藏");
          } else {
            target.hide();
            button.text("显示");
          }
        })
        .trigger("click");
    }

    // 资料表右侧信息块搬到头部右浮，配合 matrix/pages/item.css 实现正文回流全宽；
    // 受 mcmodderUISkin 门控，关闭皮肤时不改原生 DOM 位置（不再注入多余表头）。
    const isCompactable = $("div.item-skip-list").length && $("div.item-content").length < 2;
    if (!isCompactable && this.configs.getSettings("mcmodderUISkin"))
      $(".item-data").each((_, _c) => {
        const c = $(_c);
        c.insertBefore(c.parent().children().first());
        c.parent()
          .find("i")
          .filter((_, e) => e.textContent === "暂无简介，欢迎协助完善。")
          .parent()
          .css({
            float: "unset",
            display: "block",
          });
      });

    // 根据ID快速跳转（仅对 ID 连续录入的模组实用，默认关闭）
    if (this.configs.getSettings("itemIdFlip")) {
      const h = $("span.name > h5").parent().get(0);
      if (h) {
        const s = $('<span class="small badge-row mcmodder-item-flip">').appendTo(h);
        const isTabPage = this.parent.href.includes("/tab/") ? "tab/" : "";
        const itemId = parseInt(this.parent.href.split("item/" + isTabPage)[1]);
        if (itemId > 1)
          s.append(
            `<a href="/item/${isTabPage}${itemId - 1}.html"><i class="fas fa-arrow-left" />${itemId - 1}</a>`,
          );
        s.append(
          `<a href="/item/${isTabPage + (itemId + 1)}.html">${itemId + 1}<i class="fas fa-arrow-right" /></a>`,
        );
      }
    }

    if (isCompactable && this.configs.getSettings("compactedChild")) {
      // 综合子资料紧凑化。配套样式仅当前页文档生效，与下方 DOM 手术同生共死——
      // 单次 run + 设置门控，无 toggle 时序问题（审计 B20 定性豁免，不门控化）
      Utils.addStyle("table.table-bordered.righttable td {padding: 0rem;}");
      $(".col-lg-12.right > hr").remove();
      $("table.table-bordered.righttable").each((_, e) => {
        const target = $(e);
        target.find("tr").first().remove();
        const mainTr = target.find("tr:first-child");
        target.find("tr:not(tr:first-child)").each((_, tr) => {
          mainTr.append(tr.innerHTML);
          tr.remove();
        });
        target.find("img").first().hide();
        $('<a class="mcmodder-largeicon-control">轻触展开大图标</a>')
          .appendTo(target.find("img").first().parent())
          .click((e) => {
            const target = $(e.currentTarget);
            const largeIcon = target.parent().find("img").first();
            if (Utils.isNodeHidden(largeIcon)) {
              target.html("轻触收起大图标");
              largeIcon.show();
            } else {
              target.html("轻触展开大图标");
              largeIcon.hide();
            }
          });
        target.parents(".item-row").find(".common-fuc-group").hide();
        target.parents(".maintext").find(".item-text .item-info-table").hide();
      });
    }

    $(".item-content").each((_, e) => {
      new MainText(this.parent, e);
    });
  }

  private renderEname(ename: string) {
    return `<span class="item-h5-ename"><a>${ename}</a></span>`;
  }
}
