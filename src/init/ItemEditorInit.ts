import { createApp } from "vue";
import type { ComponentExposed } from "vue-component-type-helpers";
import ItemJsonAutofill from "../vue/components/ItemJsonAutofill.vue";
import { Utils } from "../Utils";
import { Values } from "../Values";
import { Init } from "./Init";

export class ItemEditorInit extends Init {
  canRun() {
    return this.parent.href.includes("/item/edit/") || this.parent.href.includes("/item/add/");
  }

  /** 资料分类 `"6"` 为「状态效果」，百科约定其大小图标尺寸为常规 32/128 的 1.125 倍（36/144） */
  private get sizeFactor() {
    return $(".common-item-mold-list li a[data-category-selected='true']").attr(
      "data-multi-value",
    ) === "6"
      ? 1.125
      : 1;
  }

  private imgResize(s: number, t: number) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const img = new Image();
    if (ctx)
      img.onload = () => {
        canvas.width = canvas.height = Number(t) * this.sizeFactor;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL("image/png");
        $(`#icon-${t}x`).val(data);
        $(`#icon-${t}x-editor`).val(data);
        $(`#item-icon-${t}x-preview-img`).attr("src", data);
      };
    img.src = $(`#icon-${s}x`).val();
  }

  run() {
    // 条目不存在 / 当前账号无权限时，站点会返回 404 页（URL 仍命中 /item/edit/）：
    // 此时没有图标输入框，也就没有可增强的表单，直接跳过；否则后面 `.val().trim()` 会抛错
    if (!$("#icon-32x").length) return;
    const l = "#edit-page-1 .tab-ul hr:nth-child(6)";
    $(
      '<img id="item-icon-16x-preview-img" /><br><input id="icon-input-16x" type="file" accept="image/*" class="hidden"><label id="icon-input-16x-label" class="btn btn-dark" for="icon-input-16x">上传图标以自动调整尺寸</label><input id="icon-16x" style="display: none;">',
    ).insertAfter(l);
    $("#item-icon-16x-preview-img").hide();
    $("#icon-input-16x").bind("change", (e) => {
      const fileList = (e.currentTarget as HTMLInputElement).files;
      if (!fileList || fileList.length < 1) return;
      const file = fileList[0];
      if (!file.type.includes("image/")) {
        Utils.commonMsg(Values.errorMessage[120], false);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const a = reader.result;
        if (typeof a != "string") return false;
        const image = new Image();
        image.src = a;
        image.onload = () => {
          $("#icon-16x").val(a);
          $("#item-icon-16x-preview-img").show().attr("src", a);
          this.imgResize(16, 32);
          this.imgResize(16, 128);
        };
      };
      reader.readAsDataURL(file);
    });
    $('<input id="icon-32x-editor" placeholder="输入 Base64 格式小图标...">').insertAfter(
      "#icon-32x",
    );
    $('<input id="icon-128x-editor" placeholder="输入 Base64 格式大图标...">').insertAfter(
      "#icon-128x",
    );
    $('<button class="btn">同步至大图标</button>')
      .insertAfter("#icon-32x-editor")
      .click(() => this.imgResize(32, 128));
    $('<button class="btn">同步至小图标</button>')
      .insertAfter("#icon-128x-editor")
      .click(() => this.imgResize(128, 32));
    $("#icon-32x, #icon-128x").bind("change", (e) => {
      const target = $(e.currentTarget);
      const id = target.attr("id");
      target.val(Utils.appendBase64ImgPrefix(target.val().trim()) || "");
      $(`#item-${id}-preview-img`).attr("src", target.val().trim());
      $(`#${id}-editor`).val(target.val().trim());
    });
    $("#icon-32x-editor, #icon-128x-editor")
      .addClass("form-control")
      .addClass("mcmodder-monospace")
      .change((e) => {
        const input = e.currentTarget as HTMLInputElement;
        const value = input.value.trim();
        $("#" + input.id.replace("-editor", ""))
          .val(value)
          .change();
      });
    const image32px = $("#icon-32x").val().trim();
    const image128px = $("#icon-128x").val().trim();
    $("#icon-32x-editor").val(image32px);
    $("#icon-128x-editor").val(image128px);
    this.parent.editorLoad();

    // JSON 快速填充卡（第 6 步前门提交消费端，规格 JSON-GUI-SPEC §15.2）：
    // 只填表单、永不触碰站点保存/提交按钮——发布动作是用户本人（2026-11-30 用户红线）
    // 门控：仅在开启「JSON 导入辅助」或从 /json 携带 `?i=` 跳转过来时挂载
    const params = new URLSearchParams(window.location.search);
    if (this.configs.getSettings("enableJsonHelper") || params.has("i")) {
      const autofillSlot = $("<div>").insertBefore($(".tab-ul").first());
      const itemJsonAutofill = createApp(ItemJsonAutofill).mount(
        autofillSlot.get(0),
      ) as ComponentExposed<typeof ItemJsonAutofill>;

      // 联动：`?i=` 交互数据（/json 行动作「送入编辑页填充」的跨页交接，上游同构）
      if (params.has("i")) {
        const interactID = params.get("i");
        const data = this.parent.configRepository.getInteract(interactID) as string | undefined;
        if (data) {
          itemJsonAutofill.loadJSON(data);
        }
      }
    }
  }
}
