import { createApp } from "vue";
import JsonHelper from "../vue/components/JsonHelper.vue";
import { Init } from "./Init";

/**
 * JSON 导入辅助页：`/json`（`/json/` 同）软 404 劫持（站点对未知路径返回完整
 * 页面壳而非错误态，脚本接管 `.center`——上游同款宿主，面包屑改写与噪音 frame
 * 移除亦同）。GUI 依据规格 `Repos\JSON-GUI-SPEC.md`（第 4 步）；数据面 =
 * `src/jsonframe/JsonFrameData.ts`（第 2 步）。
 *
 * 与上游有两处刻意差异：① URL 短化为 /json（2026-11-29 用户裁定；旧路径
 * /mcmodder/jsonhelper/ 保留为别名，书签与历史探针不断链）；② canRun 只认
 * URL——设置停用时 run() 改挂「已停用」提示块而非留白（TM 菜单入口常驻可点、
 * 点击必有回应，规格 §4.1）。
 */
export class JsonHelperInit extends Init {
  private mounted = false;

  canRun() {
    if (!this.parent.href.startsWith(`${this.parent.hostname}/`)) return false;
    return /^\/(?:json|mcmodder\/jsonhelper)\/?$/.test(new URL(this.parent.href).pathname);
  }

  run(): void {
    if (this.mounted) return;
    this.mounted = true;
    this.parent.title = "JSON导入辅助";
    document.title = "JSON导入辅助";
    $(".common-nav .item").html("JSON导入辅助");
    $(".search-frame, .eat-frame, .info-frame").remove();
    // 工作区标记（2026-12-02）：/json 是工具页而非文章页——收紧站点面包屑上方留白
    // 并移除页脚，让页面正好一屏（滚动全部收进表格滚动框；HTML 标记 + 组件内 scoped CSS）
    document.documentElement.classList.add("mcmodder-json-page");
    const container = document.createElement("div");
    document.querySelector(".center")?.appendChild(container);
    if (this.configs.getSettings("enableJsonHelper")) {
      createApp(JsonHelper, { parent: this.parent }).mount(container);
    } else {
      container.innerHTML =
        `<div class="mcmodder-jf-disabled">此功能已在设置面板停用——打开 ` +
        `<a href="https://center.mcmod.cn/#/setting/" target="_blank" rel="noreferrer">设置面板</a>` +
        ` 的「JSON 管理」节可重新开启。</div>`;
    }
  }
}
