import { createApp } from "vue";
import JsonHelper from "../vue/components/JsonHelper.vue";
import { Init } from "./Init";

/**
 * JSON 导入辅助页：`/mcmodder/jsonhelper/` 软 404 劫持（站点对该路径返回完整
 * 页面壳而非错误态，脚本接管 `.center`——上游同款宿主，面包屑改写与噪音 frame
 * 移除亦同）。GUI 依据规格 `Repos\JSON-GUI-SPEC.md`（第 4 步）；数据面 =
 * `src/jsonframe/JsonFrameData.ts`（第 2 步）。
 *
 * 门控形态与上游有一处刻意差异：canRun 只认 URL——设置停用时 run() 改挂「已停用」
 * 提示块而非留白（TM 菜单入口常驻可点、点击必有回应，规格 §4.1）。
 */
export class JsonHelperInit extends Init {
  private mounted = false;

  canRun() {
    return this.parent.href === `${this.parent.hostname}/mcmodder/jsonhelper/`;
  }

  run(): void {
    if (this.mounted) return;
    this.mounted = true;
    this.parent.title = "JSON导入辅助";
    document.title = "JSON导入辅助";
    $(".common-nav .item").html("JSON导入辅助");
    $(".search-frame, .eat-frame, .info-frame").remove();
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
