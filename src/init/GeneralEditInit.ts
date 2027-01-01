import { Utils } from "../Utils";
import { InputListPopoverController } from "../widget/popover/InputListPopoverController";
import { Init } from "./Init";

export class GeneralEditInit extends Init {
  // canRun 恒 false：本类不被 InitLoader 调度，而是由 Mcmodder.editorLoad 在编辑器
  // 就绪后直接实例化并调用 run()（编辑器创建时机不归 InitLoader 门控）
  canRun() {
    return false;
  }

  run() {
    const leftText = $(".left .text").get(0);
    if (!leftText) {
      console.warn("[MCModder-Lite] 未找到编辑器提示栏，跳过编辑增强。");
      return;
    }
    leftText.innerHTML = leftText.innerHTML
      .replace("Alt + X", Utils.keyToHTML(this.configs.getSettings("keybindFastLink")!))
      .replace("Alt + Z", Utils.keyToHTML({ altKey: true, key: "Z" }))
      .replace("Ctrl + Enter", Utils.keyToHTML(this.configs.getSettings("keybindFastSubmit")!));

    // Bug修复：自动存档时当前菜单自动关闭
    // 原生 editAutoSaveLoop 每 60s 触发 $(".edit-tools .save a").trigger("click")，
    // 合成点击冒泡到 document 会触发 Bootstrap 下拉框的外部点击收起逻辑。
    // 在节点本身拦截无 originalEvent 的合成点击：阻止冒泡、保留人工点击关闭菜单的行为，
    // 并直接调用页面侧 editSave()（经 unsafeWindow 兼容 Firefox TM Xray 沙箱）。
    $(".edit-tools .save a")
      .off("click.mcmodderAutoSaveFix")
      .on("click.mcmodderAutoSaveFix", (e) => {
        if (e.originalEvent) return;
        e.preventDefault();
        e.stopPropagation();
        const hostWin = (typeof unsafeWindow !== "undefined" && unsafeWindow
          ? unsafeWindow
          : window) as unknown as { editSave?: () => void };
        const saveFn =
          typeof hostWin.editSave === "function"
            ? hostWin.editSave
            : typeof editSave === "function"
              ? (editSave as () => void)
              : undefined;
        saveFn?.();
      });

    if (
      !this.configs.isKeyMatchConfig("keybindFastSubmit", {
        ctrlKey: true,
        key: "Enter",
        keyCode: 13,
      })
    )
      // 整函数覆写站点全局 bindFastSubmit 会连带顶掉原生 Ctrl+S / Ctrl+Shift+S，因此需在此一并补回保存与预览快捷键
      bindFastSubmit = (e: MouseEvent) => {
        if (this.configs.isKeyMatchConfig("keybindFastSubmit", e)) {
          e.preventDefault();
          $("#edit-submit-button").click();
          e.stopPropagation(); // 阻止自定义快速提交键在编辑框内继续触发意外换行
        }
        if (!e.shiftKey && Utils.isKeyMatch({ ctrlKey: true, keyCode: 83 }, e)) {
          e.preventDefault();
          $(".edit-tools .save a").click();
        }
        if (Utils.isKeyMatch({ ctrlKey: true, shiftKey: true, keyCode: 83 }, e)) {
          e.preventDefault();
          $(".edit-tools .new a").click();
        }
      };

    // 改动附言与说明提示
    const b = $(".common-rowlist-block b");
    b.filter((_, c) => $(c).text() === "改动附言:").append(
      '<span class="mcmodder-common-danger"> (仅用于给审核员留言)</span>',
    );
    b.filter((_, c) => $(c).text() === "改动说明:").append(
      '<span class="mcmodder-common-dark"> (所有人均可见)</span>',
    );
    $("[data-multi-id=remark], [data-multi-id=reason]")
      .hide()
      .each((_, e) => {
        $(
          `<textarea id=${"mcmodder-textarea-" + $(e).attr("data-multi-id")} class="form-control" placeholder="${Utils.escapeHTML(String($(e).attr("placeholder") ?? ""))}"></textarea>`,
        )
          .insertBefore($(e).parent())
          .val($(e).val())
          .bind("change", (e) => {
            $(e.target)
              .parent()
              .find(`[data-multi-id=${e.target.id.split("-").slice(-1)[0]}]`)
              .val($(e.target).val());
          });
      });

    // 下拉菜单（「输入候选列表」开关）：候选完全由编辑手动维护（「+ 保存为快捷输入项」），
    // 不预置任何出厂模板，也不做自动记录——改动说明的重复度是编辑风格属性，收录主动权在编辑手里
    if (this.configs.getSettings("inputSuggestions")) {
      $("#mcmodder-textarea-remark, #mcmodder-textarea-reason").each((_, e) => {
        InputListPopoverController.instance.add(e as HTMLTextAreaElement, {
          type: "inputList",
          delimiter: "；",
          hideBeforeInput: true,
          suggestionManager: {
            configs: this.configs,
            configKey: "editReasons",
          },
        });
      });
    }

    // 针对应用 InputList 后原生输入框无法被检测到的修复
    const parent = $(".common-rowlist-block .text");
    parent.on("change", ".mcmodder-input-list textarea", (e) => {
      parent.find(`[data-multi-id=${e.target.id.split("-").slice(-1)[0]}]`).val($(e.target).val());
    });
  }
}
