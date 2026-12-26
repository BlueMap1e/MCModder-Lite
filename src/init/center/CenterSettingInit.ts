import { CenterBaseInit } from "./CenterBaseInit";
import { createApp } from "vue";
import CenterSettings from "../../vue/components/CenterSettings.vue";

/** 当前挂载的脚本设置面板；面板被站点移除时先卸载，避免 watcher 泄漏 */
let settingsApp: ReturnType<typeof createApp> | null = null;

export class CenterSettingInit extends CenterBaseInit {
  run() {
    // 事件解绑
    $(document)
      .off("change", ".center-setting-block .checkbox")
      .off("change", ".center-setting-block .form-control")
      .off("change", ".center-setting-block .selectpicker")
      .on(
        "change",
        ".center-block[data-menu-frame!=9] .center-setting-block .checkbox",
        function () {
          const a = $(this).children("input");
          setSetting(a.attr("data-todo"), a.is(":checked") ? 1 : 0);
        },
      )
      .on(
        "change",
        ".center-block[data-menu-frame!=9] .center-setting-block .form-control",
        function () {
          setSetting($(this).attr("data-todo"), $(this).val().trim());
        },
      )
      .on(
        "change",
        ".center-block[data-menu-frame!=9] .center-setting-block .selectpicker",
        function () {
          setSetting($(this).attr("data-todo"), $(this).val());
        },
      );

    // 原生设置项「效果预览」弹层：统一打标，供夜间反相与图片宽度适配（取代硬编码外链覆盖）
    $(document)
      .off("inserted.bs.popover.mcmodder")
      .on(
        "inserted.bs.popover.mcmodder",
        '#center-setting-frame .center-block:not([data-menu-frame="9"]) [data-toggle="popover"]',
        (e) => {
          const tipId = $(e.currentTarget).attr("aria-describedby");
          if (tipId)
            document.getElementById(tipId)?.classList.add("mcmodder-setting-preview-popover");
        },
      );
    // 脚本设置
    const menuArea = $("div.center-main.setting.menuarea").get(0);
    // 菜单项与面板都做成幂等：站点重渲染时只补缺失的那一项，避免重复出现
    if (!$('#center-setting-frame a[data-menu-select="9"]').length) {
      $("<li>")
        .html('<a data-menu-select="9" href="javascript:void(0);">脚本设置</a>')
        .appendTo("#center-setting-frame > div.center-sub-menu > ul")
        .bind("change", (e) => {
          const target = $(e.currentTarget);
          const a = target.attr("data-menu-select");
          if (a) {
            const e = target.parent().parent().parent();
            const t = e.parent().children(".center-main");
            e.children("ul").find("a").removeClass("active");
            target.addClass("active");
            t.children(".center-block").hide();
            t.children(`.center-block[data-menu-frame='${a}']`).show();
          }
        });
    }

    const existingPanel = $(".center-main.setting.menuarea .center-block[data-menu-frame='9']").get(
      0,
    );
    if (!existingPanel || !existingPanel.isConnected) {
      // 旧面板已被站点整块移除：卸载旧应用，避免 watcher 与响应式开销累积
      if (settingsApp) {
        settingsApp.unmount();
        settingsApp = null;
      }
      const mcmodderSettingMenu = $(
        '<div class="center-block hidden mcmodder-settings-panel" data-menu-frame="9" style="display: none;">',
      ).appendTo(menuArea);
      settingsApp = createApp(CenterSettings, {
        parent: this.parent,
      });
      settingsApp.mount(mcmodderSettingMenu.get(0));
    }

    $(
      ".center-main.setting.menuarea .center-block:not([data-menu-frame=9]) .center-block-head .title",
    )
      .removeClass("title")
      .addClass("mcmodder-title-new");
  }
}
