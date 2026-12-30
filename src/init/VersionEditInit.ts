import { AdvancedUEditor } from "../ueditor/AdvancedUEditor";
import { Utils } from "../Utils";
import { sanitizeHTML } from "../vue/composables/useSanitizedHTML";
import { Init } from "./Init";

export class VersionEditInit extends Init {
  canRun() {
    return this.parent.href.includes("/version/add") || this.parent.href.includes("/version/edit");
  }

  private checkIfValid(t: string, m: number, ma: number) {
    const nt = Number(t);
    return m <= nt && nt <= ma;
  }

  run() {
    this.parent.editorLoad();

    // 快速设置日期
    // 日期直填是版本编辑页表单上的一个小挂件，作用面仅 /version/add|edit，
    // 刻意不设开关（deliberately unswitched）。
    const currentTime = new Date();
    const year = currentTime.getFullYear();
    $(
      '<input id="mcmodder-date-editor" class="form-control" placeholder="快捷设置日期：260118 / 20261108 / 2026-11-08 / 26-11-08 / 2026.11.8 均可~">',
    )
      .appendTo($("li.tab-li:nth-child(1)").first())
      .bind("change", (e) => {
        const target = e.currentTarget as HTMLInputElement;
        const raw = target.value.trim();
        if (!raw) return;
        // 兼容多种格式（2026-11-11）：yymmdd / yyyymmdd 数字串，及
        // -、/、. 分隔的 yy-mm-dd / yyyy-mm-dd 变体；年份在前，与旧约定一致。
        // 原先只认 6 位数字，可读性差且手输易错
        // 纯数字串与分隔格式两条互斥分支：若先剥分隔符再判位数，「2026-1-1」
        // 这类去隔后恰好 6/8 位的输入会被劫持到错误的分段
        let date: string[];
        if (/^\d+$/.test(raw)) {
          if (raw.length === 6) {
            date = [raw.slice(0, 2), raw.slice(2, 4), raw.slice(4, 6)];
          } else if (raw.length === 8) {
            date = [raw.slice(0, 4), raw.slice(4, 6), raw.slice(6, 8)];
          } else {
            return;
          }
        } else {
          const parts = raw.split(/[-/.]/).map((s) => s.trim());
          if (parts.length !== 3 || !parts.every((p) => /^\d{1,4}$/.test(p))) return;
          date = parts;
          // 分隔格式的年份只认 2 / 4 位：1 位年份与「日-月-年」类习惯有歧义，不支持
          if (date[0].length !== 2 && date[0].length !== 4) return;
        }
        const yy = date[0].length === 2;
        if (!(
          this.checkIfValid(date[0], yy ? 9 : 2009, yy ? year - 2e3 : year) &&
          this.checkIfValid(date[1], 1, 12) &&
          this.checkIfValid(date[2], 1, 31)
        ))
          return;
        if (date[1].charAt(0) === "0") date[1] = date[1].slice(1);
        if (date[2].charAt(0) === "0") date[2] = date[2].slice(1);
        $("#class-version-updatetime-year").selectpicker("val", yy ? "20" + date[0] : date[0]);
        $("#class-version-updatetime-month").selectpicker("val", date[1]);
        $("#class-version-updatetime-day").selectpicker("val", date[2]);
        $("li.tab-li:nth-child(3) > div:nth-child(2) > input:nth-child(1)").first().focus();
      });
    // 自动从 CurseForge/Modrinth/GitHub 源获取日志
    const param = new URLSearchParams(window.location.search);
    let source = 0,
      id;
    if (param.get("cfid")) {
      source = 1;
      id = param.get("cfid");
    } else if (param.get("mrid")) {
      source = 2;
      id = param.get("mrid");
    } else if (param.get("ghrepo") && param.get("ghtag")) {
      source = 3;
    }
    if (source) {
      const fileid = param.get("fileid");
      // 日志源请求/解析失败必须显式提示（旧实现静默跳过：403/404 响应的 JSON 没有
      // changelogBody/body 字段，data=undefined 直接跳过填充，表现为「点了没反应」）
      // 异步段封进 IIFE：Init.run 的契约是 void（InitLoader 的 try/catch 只能拦
      // 同步异常，包不住异步拒绝），请求失败在段内就地收口
      void (async () => {
        try {
          let resp, data;
          if (source === 1) {
            resp = await this.parent.web.createRequest(
              {
                url: `https://www.curseforge.com/api/v1/mods/${id}/files/${fileid}/change-log`,
                method: "GET",
              },
              "从 CF 获取日志内容",
            );
            data = JSON.parse(resp.responseText).changelogBody;
            // 日志正文来自 CurseForge（模组作者可控），进编辑器前按白名单清洗
            if (data) data = sanitizeHTML(String(data));
          } else if (source === 2) {
            resp = await this.parent.web.createRequest(
              {
                url: `https://api.modrinth.com/v2/version/${fileid}`,
                method: "GET",
              },
              "从 MR 获取日志内容",
            );
            data = JSON.parse(resp.responseText).changelog;
          } else if (source === 3) {
            // GitHub Releases：正文是 Markdown，与 MR 同走 MD 编辑器
            const [owner, repo, ...rest] = String(param.get("ghrepo")).trim().split("/");
            const ghtag = param.get("ghtag") ?? "";
            if (!owner || !repo || rest.length > 0) {
              throw new Error("GitHub 仓库参数格式无效");
            }
            resp = await this.parent.web.createRequest(
              {
                url: `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/tags/${encodeURIComponent(ghtag)}`,
                method: "GET",
              },
              "从 GitHub 获取日志内容",
            );
            const release = JSON.parse(resp.responseText) as GHRelease;
            data = release.body;
          }
          if (!data) {
            const httpNote =
              resp?.status && resp.status >= 400
                ? `（HTTP ${resp.status}）`
                : "（源上没有可用的日志正文）";
            Utils.commonMsg(`日志自动填充失败${httpNote}`, false);
          } else {
            // 编辑器懒加载，轮询等就绪；旧的固定 1.1s 延迟在编辑器加载慢时会静默失败
            let ueditor: AdvancedUEditor | undefined;
            let frameBody: HTMLElement | undefined;
            for (let tries = 20; tries > 0; tries--) {
              ueditor = this.parent.ueditorFrame?.[0] as AdvancedUEditor | undefined;
              frameBody = ($("#ueditor_0").get(0) as HTMLIFrameElement | undefined)?.contentDocument
                ?.body;
              const ready =
                source === 1
                  ? !!(typeof editor !== "undefined" && editor.body && frameBody)
                  : !!(ueditor?.mdEditor && ueditor.body && frameBody);
              if (ready) break;
              if (tries === 1) {
                Utils.commonMsg("编辑器加载超时，日志自动填充未完成，可刷新页面重试", false);
                return;
              }
              await Utils.sleep(300);
            }
            if (source === 1) {
              editor.setContent(data);
            } else if (ueditor?.mdEditor) {
              ueditor.mdEditor.setValue(data);
              // 灌入后立即执行一次 MD→HTML：onLoad 只在组件 mount 时触发一次，
              // 自动灌入发生在其后、等不到那次触发——旧流程要等用户「随便动一下」
              // 才转换，UX 割裂（真机反馈）。await 确保转换完成后再扫描标题与补目录标记
              await ueditor.performMarkdownIt();
            }
            if (frameBody) {
              let hasHeading = false;
              for (let i = 1; i <= 6; i++) {
                $(frameBody)
                  .find("h" + i)
                  .each((_, e) => {
                    const p = frameBody.ownerDocument.createElement("p");
                    p.textContent = `[h${i}=${e.textContent ?? ""}]`;
                    e.replaceWith(p);
                    hasHeading = true;
                  });
              }
              // performMarkdownIt() 已在内部将 h1..h6 转为 <p>[hN=...]</p>，这里一并识别
              if (!hasHeading) {
                hasHeading = $(frameBody)
                  .find("p")
                  .toArray()
                  .some((p) => /^\[h[1-6]=/.test((p.textContent ?? "").trim()));
              }
              if (hasHeading) {
                const hasBanTitleMenu = $(frameBody)
                  .find("p")
                  .toArray()
                  .some((p) => (p.textContent ?? "").trim() === "[ban:title_menu]");
                if (!hasBanTitleMenu) {
                  const banNode = frameBody.ownerDocument.createElement("p");
                  banNode.textContent = "[ban:title_menu]";
                  frameBody.appendChild(banNode);
                }
              }
              $(frameBody).trigger("keyup");
            }
          }
        } catch (error) {
          console.error("[MCModder-Lite] 日志源请求/解析失败：", error);
          Utils.commonMsg(
            `日志自动填充失败：${error instanceof Error ? error.message : "源请求异常"}`,
            false,
          );
        }
      })();
      $("[data-multi-id=name]").val(param.get("ver") || "");
      $("[data-multi-id=mcversion]").val(param.get("mcver") || "");
      // date 参数为毫秒时间戳；缺失或非法时跳过日期预填（旧代码会把 NaN 写进输入框）
      const dateTs = Number(param.get("date"));
      if (Number.isFinite(dateTs) && dateTs > 0) {
        const d = new Date(dateTs);
        // prefill 用 yyyy-mm-dd（可读性强）；change 处理器兼容该格式
        $("#mcmodder-date-editor")
          .val(
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
          )
          .trigger("change");
      }
    }
  }
}
