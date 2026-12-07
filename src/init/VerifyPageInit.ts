import { createApp } from "vue";
import { Utils } from "../Utils";
import { Values } from "../Values";
import { Init } from "./Init";
import VerifyRowList from "../vue/components/VerifyRowList.vue";

export class VerifyPageInit extends Init {
  // canRun 恒 false：本类不被 InitLoader 调度，而是被 VerifyHistoryInit 按页面
  // 分支（自动展开完成 / 直接访问）多次实例化并调用 run()，run 需保持可重入
  canRun() {
    return false;
  }
  run() {
    // 排版调整
    const p = $(".verify-list-frame .list-row-limit p").first();
    const d = p
      .text()
      .match(/\d+/g)
      ?.map(Number)
      .map((e) => e.toLocaleString());
    if (d)
      createApp(VerifyRowList, {
        data: d,
      }).mount(p.get(0));

    if ($("p.empty").length) return;

    // 审核状态元数据行：与紧凑化互斥（同为单元格重排，双开互相打架），开启时以本项为准
    if (this.configs.getSettings("verifyMetaLine")) {
      this.runMetaLine();
      return;
    }

    // 紧凑式待审列表
    if (this.configs.getSettings("compactedVerifylist")) {
      // 列结构重构必须先于样式注入：历史上样式先行 + 重构失败（或站点 swiper
      // 重置表格）会留下「注入的 nowrap + 原始 4 列表」的挤压灾难——表头竖排、
      // 列宽失衡。这里在 try 内完成全部重构，成功才注入样式；失败则放弃并
      // 回退站点原生表格（可能永久的失败必须大声记录）。
      // 状态图标映射：重构与后续计数逻辑都要用，声明在闭包外（计数在重构后）
      const stateIcon = [
        "",
        "fa fa-pulse fa-spinner",
        "fa fa-check",
        "fa fa-close",
        "fa fa-mail-reply",
      ];
      // 待审列表由站点 JS 异步渲染：数据 AJAX 晚于脚本启动时表格尚不存在，
      // 重构会全部空转而样式照常落盘——原始 4 列表格被 nowrap 挤压的灾难形态
      // （用户实机回归实例，且控制台零报错极具迷惑性）。因此轮询等 tbody 行
      // 出现再重构（callEditor 同款模式）；用户无待审项时站点渲染 p.empty 而
      // 非表格，静默跳过；超时大声记录并放弃。
      const compactedRun = () => {
        try {
          const verifyTable = $(".table");
          const stateLang = Object.entries(PublicLangData.verify_list.state.list);

          verifyTable
            .find("thead th")
            .last()
            .html("状态")
            .after("<th>审核人</th><th>最后审核</th><th>操作</th><th>附言</span></th>");

          verifyTable.find("thead > tr:nth-child(1) > th:nth-child(3)").append("&nbsp;");
          const verifyStateTd = verifyTable.find("tbody > tr > td:nth-child(4)");
          verifyStateTd.each((_, _entry) => {
            const entry = $(_entry);
            const verifyState = ["", "", "", "", ""];
            const s = entry.find("p:first-child");
            const t = s.text();
            stateLang.forEach((e) => {
              if (t === e[1])
                s.html(
                  `<i data-toggle="tooltip" data-original-title="${t}" class="${stateIcon[Number(e[0])]}"></i>`,
                );
            });
            verifyState[0] = s.get(0).outerHTML;
            entry.find("p:not(p:first-child)").each((_, e) => {
              const c = e.textContent.split(": "),
                h = e.outerHTML.replaceAll(c[0] + ": ", "");
              if (c[0] === PublicLangData.verify_list.verifynum)
                verifyState[0] += `&nbsp;<p data-toggle="tooltip" data-original-title="${Utils.escapeHTML(c[0])}: ${Utils.escapeHTML(c[1])}">(${parseInt(c[1])})</p>`;
              else if (c[0] === PublicLangData.verify_list.verifyuser) verifyState[1] = h;
              else if (c[0] === PublicLangData.verify_list.time.verifytime) verifyState[2] = h;
              else if (c[0] === PublicLangData.verify_list.reason) verifyState[4] = h;
            });
            verifyState[3] = entry
              .contents()
              .filter("*:not(p)")
              .toArray()
              .reduce((a, b) => a + b.outerHTML, "");
            entry.after(verifyState.reduce((a, b) => `${a}<td>${b ? b : ""}</td>`, "")).remove();
          });

          if (verifyTable.find("thead th").eq(2).text().includes("最后审核时间")) {
            verifyTable.find("thead th:nth-child(6), tbody td:nth-child(6)").remove();
            verifyTable.find("thead th").eq(2).text("最后审核");
          }

          // 重构完成才注入紧凑样式。td 一律限定在待审列表容器内——无作用域的
          // 全局 td nowrap 是旧版挤压灾难的根源。横线化 + 行悬浮替代 bootstrap
          // 全网格硬边（现代表格风格）。
          Utils.addStyle(
            // 容器内两条款是审计 B20 实修点：裸写 `.table-bordered thead` 与 `.btn-sm`
            // 会波及页面上站点原生的表格与按钮
            ".verify-list-list .table-bordered thead td, .verify-list-list .table-bordered thead th {text-align: center; min-width: 3em;} " +
              ".verify-list-list .btn-group-sm > .btn, .verify-list-list .btn-sm {padding: .0rem .5rem} " +
              ".verify-list-list .table > tbody > tr > td:nth-child(4) > p {display: inline;} " +
              ".verify-list-list td {text-overflow: ellipsis; overflow: hidden; white-space: nowrap; vertical-align: top;} " +
              ".verify-list-list th {white-space: nowrap;} " +
              ".verify-list-list td:nth-child(4) i {width: unset; margin: unset;} " +
              ".verify-list-list .table-bordered {border: none;} " +
              ".verify-list-list .table-bordered th, .verify-list-list .table-bordered td {border: none; border-bottom: 1px solid var(--mcmodder-color-background-dark3);} " +
              ".verify-list-list .table-bordered thead th {border-bottom-width: 2px;} " +
              ".verify-list-list tbody tr:hover td {background-color: var(--mcmodder-color-background-transparent1);}",
          );
        } catch (error) {
          console.error("[MCModder-Lite] 紧凑式待审列表重构失败，已回退站点原生表格：", error);
          return;
        }

        $(".table i.fa-lightbulb-o")
          .parent()
          .each((_, c) => {
            // 附言由提交者撰写：只在文本节点上原地生成 <a>，不重新解析 HTML
            Utils.linkifyTextNodes(c);
          });

        // 筛选索引
        const counter = new Array(Values.searchOption.length).fill(null).map(() => [0, 0, 0, 0, 0]);
        $(".verify-list-list-table tbody tr").each((_, e) => {
          const tr = $(e);
          const d = tr.find("td:nth-child(2)").text();
          Values.searchOption.forEach((item, index) => {
            if (
              item.reg.test(d) &&
              (!item.exclude || !d.includes(item.exclude)) &&
              (!item.exclude2 || !d.includes(item.exclude2))
            ) {
              tr.attr("edit-type", index.toString());
              counter[index][0]++;
              const t = tr.find("td:nth-child(4) p:first-child i").attr("class");
              stateIcon.forEach((e, i) => {
                if (t.includes(e)) counter[index][i]++;
              });
            }
          });
        });
        $("[edit-type=3],[edit-type=9]").each((_, _e) => {
          // 查看详细
          const e = $(_e);
          const d = e.find("td:nth-child(4)");
          let t = "item";
          const icon = d.find("i").get(0);
          if (!icon || !icon.classList.contains("fa-spinner")) return;
          switch (Number(e.attr("edit-type"))) {
            case 3:
              t = "class";
              break;
            case 9:
              t = "item";
          }
          const l = e
            .find("td:nth-child(2) a")
            .filter((_, c) => (c as HTMLAnchorElement).href.includes("/" + t + "/"));
          if (l.length && !e.find(".verify-withdraw-btn").length) {
            e.find("td")
              .last()
              .prev()
              .append(
                `<a class="btn btn-outline-dark btn-sm mcmodder-content-block" href="/${t}/edit/${Utils.abstractLastFromURL(l.attr("href"), t)}/" target="_blank">查看改动</a>`,
              );
          }
        });

        // 快捷切换时间段
        const t0 = Number(Date.now() / 1e3);
        const param = window.location.href.split("verify.html?")[1]?.split("&page=")[0];
        const daytime = 24 * 60 * 60;
        $(".verify-list-search-area").append(
          `<a class="btn btn-light border-dark btn-sm" target="_blank" href="/verify.html?${param}&starttime=${t0 - 30 * daytime}&endtime=${t0}" style="margin-left: 8px;">近30天</a><a class="btn btn-light border-dark btn-sm" target="_blank" href="/verify.html?${param}&starttime=${t0 - 7 * daytime}&endtime=${t0}" style="margin-left: 8px;">近7天</a><a class="btn btn-light border-dark btn-sm" target="_blank" href="/verify.html?${param}&starttime=${t0 - 3 * daytime}&endtime=${t0}" style="margin-left: 8px;">近3天</a><a class="btn btn-light border-dark btn-sm" target="_blank" href="/verify.html?${param}&starttime=${t0 - 1 * daytime}&endtime=${t0}" style="margin-left: 8px;">近24小时</a>`,
        );

        // 筛选待审项
        let searchFrame = $('<div class="verify-list-search-area">');
        Values.searchOption.forEach((item, index) => {
          const data = counter[index];
          const text = data.map((e) => e.toLocaleString());
          if (!data[0]) return;
          const c = $('<div class="checkbox" style="display: inline-block;">');
          let h = `<input type="checkbox" id="mcmodder-type-${index}"><label for="mcmodder-type-${index}">${item.label} <span class="badge-row">`;
          if (data[1])
            h += `<span class="text-muted" data-toggle="tooltip" data-original-title="${text[1]} 条待审核">${text[1]}</span>`;
          if (data[2])
            h += `<span class="text-success" data-toggle="tooltip" data-original-title="${text[2]} 条已通过">${text[2]}</span>`;
          if (data[3])
            h += `<span class="text-danger" data-toggle="tooltip" data-original-title="${text[3]} 条已退回">${text[3]}</span>`;
          if (data[4])
            h += `<span style="text-muted-muted" data-toggle="tooltip" data-original-title="${text[4]} 条已撤回">${text[4]}</span>`;
          h += `</span></label>`;
          c.html(h);
          c.find("input").bind("change", (e) => {
            const input = e.currentTarget as HTMLInputElement;
            const opt: string[] = [],
              v = $("#mcmodder-verify-search").val().trim().toLowerCase();
            $("div.checkbox input", $(input).parent().parent().parent())
              .filter((_, c) => (c as HTMLInputElement).checked)
              .each((_, c) => {
                opt.push((c as HTMLInputElement).id.split("-")[2]);
              });
            $(".verify-list-list-table tbody tr").each((_, _tr) => {
              const tr = $(_tr);
              if (
                (!opt.length || opt.includes(tr.attr("edit-type"))) &&
                tr
                  .find("td:nth-child(2)")
                  .text()
                  .toLowerCase()
                  .includes(v || "")
              ) {
                tr.show();
              } else tr.hide();
            });
          });
          c.appendTo(searchFrame);
        });
        searchFrame.appendTo(".verify-list-list-head fieldset");

        searchFrame = $('<div class="verify-list-search-area">');
        $('<input id="mcmodder-verify-search" class="form-control" placeholder="搜索...">')
          .bind("change", (e) => {
            const input = e.currentTarget as HTMLInputElement;
            const opt: string[] = [],
              v = $("#mcmodder-verify-search").val().trim().toLowerCase();
            $("div.checkbox input", $(input).parent().parent().parent()).each((_, c) => {
              if ((c as HTMLInputElement).checked) {
                opt.push((c as HTMLInputElement).id.split("-")[2]);
              }
            });
            $(".verify-list-list-table tbody tr").each((_, _tr) => {
              const tr = $(_tr);
              if (
                (!opt.length || opt.includes(tr.attr("edit-type"))) &&
                tr
                  .find("td:nth-child(2)")
                  .text()
                  .toLowerCase()
                  .includes(v || "")
              ) {
                tr.show();
              } else tr.hide();
            });
          })
          .appendTo(searchFrame);
        searchFrame.appendTo(".verify-list-list-head fieldset");
      };
      const pollCompacted = (left = 20) => {
        const verifyTable = $(".table");
        if (verifyTable.find("tbody tr").length) return compactedRun();
        if ($("p.empty").length) return; // 无待审项：站点渲染空态而非表格
        if (left <= 0) {
          console.error(
            "[MCModder-Lite] 待审列表迟迟未渲染，紧凑模式已放弃（站点原生表格不受影响）",
          );
          return;
        }
        setTimeout(() => pollCompacted(left - 1), 300);
      };
      pollCompacted();
    }

    // 一键催审
    if (this.configs.getSettings("fastUrge")) {
      $(
        '<button id="mcmodder-fast-urge" class="btn btn-dark btn-sm" data-toggle="tooltip" data-html="true" data-original-title="一键对当前列表中可催审的审核项催审！审核项提交 24 小时后可催审，首次催审后每隔 1 小时可再次催审。<br>催审并不会对管理员发送强提醒，但能够使审核项在后台的待审列表中排在更靠前的位置。">一键催审</button>',
      )
        .insertBefore(".verify-list-list")
        .click(() => {
          const b = $("#mcmodder-fast-urge");
          b.html("一键催审 (处理中...)");
          const urgeList = $(".verify-urge-btn")
            .filter((_, e) => e.textContent != "代催")
            .toArray();
          const verifyList = urgeList.map((e) => Number($(e).attr("data-id")));
          let t = 0,
            index = 0;
          const doUrge = (id: number) => {
            void this.parent.web
              .createRequest(
                {
                  url: `${this.parent.hostname}/action/edit/doUrge/`,
                  method: "POST",
                  headers: {
                    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                    "X-Requested-With": "XMLHttpRequest",
                    Origin: this.parent.hostname,
                    Referer: window.location.href,
                    Priority: "u=0",
                    Pragma: "no-cache",
                    "Cache-Control": "no-cache",
                  },
                  data: $.param({ nVerifyID: id }),
                },
                "催审",
              )
              .then((resp) => {
                let state: number | undefined;
                try {
                  state = JSON.parse(resp.responseText).state;
                } catch {
                  // 响应非 JSON（拦截页/错误页）：本项按失败处理，继续后续项，按钮不卡死
                  console.error(
                    "[MCModder-Lite] 催审响应不是有效 JSON (len=" + resp.responseText.length + ")",
                  );
                }
                if (state === 0) {
                  t++;
                  $(urgeList[index]).html("催审成功").attr("class", "ml-1 text-muted");
                }
                if (verifyList.length > index + 1) {
                  setTimeout(() => doUrge(verifyList[++index]), 3e2);
                  return;
                } else b.html(`一键催审 (${t}项已处理)`);
              })
              .catch(() => {
                // 断网/超时/队满：失败 Toast 由 createRequest 统一弹；本项跳过、链条
                // 继续、末尾按钮归位（审计 B17：reject 曾无 catch，按钮永久停在
                // 「处理中」且后续项不再继续——与上方「非 JSON 继续后续项」同语义）
                if (verifyList.length > index + 1) {
                  setTimeout(() => doUrge(verifyList[++index]), 3e2);
                } else b.html(`一键催审 (${t}项已处理)`);
              });
          };
          if (verifyList[0]) doUrge(verifyList[0]);
          else b.html("一键催审 (无可催审项)");
        });
    }

    // 更新 swiper
    setTimeout(() => {
      window.dispatchEvent(new Event("resize"));
    }, 1e3);

    // 更新工具提示
    this.parent.updateItemTooltip();
  }

  /**
   * 审核状态元数据行（verifyMetaLine，opt-in）：状态纯化为「fa 图标 + 彩色词」，
   * 审核人/最后审核/退回次数横排进元数据行（退回次数剥标签降为弱化尾段），
   * 附言保持独行截断——布局骨架（皮肤层固定布局）不动，只重排单元格内部。
   *
   * 样式与标记类只落一次（幂等），行变换逐行幂等：展开结束后的二次 run() 只补漏，
   * 不重复注入。轮询/空态/超时语义与紧凑化同款（站点 JS 异步渲染，行未出现时
   * 重构会全部空转）。
   */
  runMetaLine() {
    if (!document.documentElement.classList.contains("mcmodder-verify-meta-line")) {
      document.documentElement.classList.add("mcmodder-verify-meta-line");
      // 退回次数段不缩小字号：12px 弱化段与 14px 邻段基线对齐后呈现 2px 盒顶差 +
      // ::before 分隔点随段字号缩水（用户实机观感「没对齐」，双引擎度量实证基线
      // 本对齐、效应来自 CJK 无升降部的尺寸台阶）——弱化语义由最末位 + 灰色承担。
      // 列宽覆盖（操作 32→35 / 时间 10→7）只属于本形态：7% 窄列的前提是表头缩为
      // 四字「最后审核」（改名见 poll），默认形态六字表头在 7% 列会折行，故不可
      // 上移到皮肤层。宽度给操作列 = 直接买行高（多数行唯一能撑高单元格的就是
      // 操作列换行），给状态列只买到附言截断点后移
      Utils.addStyle(
        ".mcmodder-verify-meta-line .verify-list-list td .mcmodder-meta-line { display: flex; align-items: baseline; column-gap: 12px; row-gap: 3px; flex-wrap: wrap; margin: 2px 0; } " +
          ".mcmodder-verify-meta-line .verify-list-list td .mcmodder-meta-line p { margin: 0; } " +
          ".mcmodder-verify-meta-line .verify-list-list td .mcmodder-meta-line p + p::before { content: '· '; color: var(--mcmodder-color-background-dark3); } " +
          ".mcmodder-verify-meta-line .verify-list-list-table:not(:has(thead th:nth-child(5))) thead th:nth-child(2) { width: 35%; } " +
          ".mcmodder-verify-meta-line .verify-list-list-table:not(:has(thead th:nth-child(5))) thead th:nth-child(3) { width: 7%; }",
      );
    }
    const poll = (left = 20) => {
      const rows = document.querySelectorAll(".verify-list-list-table tbody tr");
      if (rows.length) {
        // 表头缩名（紧凑化同款先例）：四字才装得下本形态的 7% 窄列；文本守卫天然幂等
        const timeHeader = document.querySelector(".verify-list-list-table thead th:nth-child(3)");
        if (timeHeader && timeHeader.textContent?.includes("最后审核时间"))
          timeHeader.textContent = "最后审核";
        rows.forEach((tr) => VerifyPageInit.transformMetaLineRow(tr as HTMLElement));
        return;
      }
      if ($("p.empty").length) return; // 无待审项：站点渲染空态而非表格
      if (left <= 0) {
        console.error(
          "[MCModder-Lite] 待审列表迟迟未渲染，元数据行模式已放弃（站点原生表格不受影响）",
        );
        return;
      }
      setTimeout(() => poll(left - 1), 300);
    };
    poll();
  }

  /** 单行变换；幂等（已变换行跳过）。供页面加载全量变换与展开追加行逐批复用。 */
  static transformMetaLineRow(tr: HTMLElement) {
    const td = tr.querySelector("td:last-child");
    if (!td || td.querySelector(".mcmodder-meta-line")) return;
    const ps = [...td.querySelectorAll<HTMLParagraphElement>(":scope > p")];
    if (!ps.length) return;
    const find = (pre: string) => ps.find((p) => (p.textContent || "").startsWith(pre));
    const status = ps.find(
      (p) => !/^(退回次数|当前附言|审核人|最后审核)/.test((p.textContent || "").trim()),
    );
    if (!status) return;
    // 状态纯化：站点 fa 词表（紧凑化同款），常量串注入不触碰远端内容
    const t = (status.textContent || "").trim();
    const icon = t.includes("通过")
      ? "fa-check"
      : t.includes("退回")
        ? "fa-close"
        : t.includes("待审")
          ? "fa-spinner fa-pulse"
          : t.includes("撤回")
            ? "fa-mail-reply"
            : "";
    if (icon) status.insertAdjacentHTML("afterbegin", `<i class="fa ${icon}"></i> `);
    const back = find("退回次数");
    if (back) {
      const n = (back.textContent.match(/\d+/) || [""])[0];
      back.textContent = `退回${n}次`; // 剥「退回次数: 」标签，降为弱化尾段
      back.classList.add("mcmodder-returns-seg");
    }
    const meta = document.createElement("div");
    meta.className = "mcmodder-meta-line";
    for (const seg of [status, find("审核人"), find("最后审核"), back])
      if (seg) meta.appendChild(seg);
    td.prepend(meta);
  }
}
