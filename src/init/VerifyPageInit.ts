import { createApp } from "vue";
import { Utils } from "../Utils";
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

    // 审核状态元数据行（verifyMetaLine，opt-in）：唯一的列表重排版——「紧凑化待审列表」
    // （compactedVerifylist，上游继承）已于 2026-12-08 移除：横滚 + 捆绑扩展筛选的范式
    // 被 metaLine 的记录流形态取代，扩展筛选的想法转 TODO §三 独立候选（git 历史可取回
    // Values.searchOption）。不再提前 return——一键催审等后续特性在所有显示模式下
    // 一致挂载（旧 metaLine 路径的 return 曾把 fastUrge 一并跳过）
    if (this.configs.getSettings("verifyMetaLine")) this.runMetaLine();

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
      // 容器 = 块级 flex + wrap：元数据段横排；操作按钮入组后 margin-left:auto 钉
      // 行尾固定坐标（见 transform），有附言时附言独行在容器之后（行序：元数据 +
      // 按钮 → 附言）
      Utils.addStyle(
        ".mcmodder-verify-meta-line .verify-list-list td .mcmodder-meta-line { display: flex; align-items: baseline; column-gap: 12px; row-gap: 3px; flex-wrap: wrap; margin: 2px 0; } " +
          ".mcmodder-verify-meta-line .verify-list-list td .mcmodder-meta-line p { margin: 0; } " +
          ".mcmodder-verify-meta-line .verify-list-list td .mcmodder-meta-line p + p::before { content: '· '; color: var(--mcmodder-color-background-dark3); } " +
          ".mcmodder-verify-meta-line .verify-list-list-table:not(:has(thead th:nth-child(5))) thead th:nth-child(2) { width: 35%; } " +
          ".mcmodder-verify-meta-line .verify-list-list-table:not(:has(thead th:nth-child(5))):not(.mcmodder-verify-selfonly-time) thead th:nth-child(3) { width: 7%; }",
      );
    }
    const poll = (left = 20) => {
      const rows = document.querySelectorAll(".verify-list-list-table tbody tr");
      if (rows.length) {
        // 表头缩名（紧凑化同款先例）：四字才装得下本形态的 7% 窄列；文本守卫天然幂等
        const timeHeader = document.querySelector(".verify-list-list-table thead th:nth-child(3)");
        if (timeHeader && timeHeader.textContent?.includes("最后审核时间"))
          timeHeader.textContent = "最后审核";
        // selfonly 变体标记：第三列 = 创建时间（+慎审徽章），7% 窄列装不下（「14天前
        // 慎审」被吞）——打标记类让 7% 规则跳过本变体；默认视图表头不含此词，不误伤
        if (timeHeader && timeHeader.textContent?.includes("创建时间"))
          document
            .querySelector(".verify-list-list-table")
            ?.classList.add("mcmodder-verify-selfonly-time");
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
    // 操作按钮入组 + 右缘钉死（2026-12-09 方向 A，用户裁定）：站点原生裸 <a.btn> 是
    // td 直接子元素，容器外 = 被挤到第二行且 x 坐标随元数据长短漂移（v1 inline-flex
    // 跟排形态被否：操作位置不稳定 + 与轻文本之间无间距系统 = 「贴上去」感）。入组后
    // margin-left:auto 推到行尾固定坐标——数据表「行内操作右对齐」教条；元数据↔按钮
    // 间距由 column-gap 接管；空间不够整体折到第二行右侧（退化形态也稳定）。按钮是
    // 站点原生 <a>，搬移不碰点击行为（href/监听随节点走）；幂等由上方 meta-line 早退
    // 守卫承担；按钮间的 &nbsp; 空文本节点留在 td 内不可见，无需清场。
    const btns = [...td.querySelectorAll<HTMLAnchorElement>(":scope > a.btn")];
    if (btns.length) {
      btns[0].style.marginLeft = "auto";
      for (const b of btns) meta.appendChild(b);
    }
    td.prepend(meta);
  }
}
