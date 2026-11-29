import { createApp } from "vue";
import TabIndicator from "../vue/components/TabIndicator.vue";
import type { ComponentExposed } from "vue-component-type-helpers";

export class Swiper {
  private readonly instance: JQuery;
  private readonly ul: JQuery;
  private readonly tab: JQuery;
  private readonly indicator;
  private hover = false;
  private timeout?: number;

  constructor(instance: JQuery) {
    this.instance = instance;
    this.ul = this.instance.find("ul");
    this.tab = $(`<div class="mcmodder-swiper-tab-container">`).appendTo(this.ul);
    this.indicator = createApp(TabIndicator).mount(this.tab.get(0)) as ComponentExposed<
      typeof TabIndicator
    >;
    this.update();

    const ul = this.ul.get(0);
    ul.addEventListener(
      "click",
      () => {
        this.update();
      },
      {
        passive: true,
      },
    );
    ul.addEventListener(
      "pointerover",
      (e) => {
        // 指针常落在标签子元素（<a>/<i>/<span>）上，只认 HTMLLIElement 会让「悬浮切换
        // 标签」时指示器不跟随（上游 6cf3161）。历史教训：6c85a11 曾以「/class/add/ 的
        // Swiper 只响应点击、悬浮切换前提不存在」为由撤回本修复——该结论只对编辑页
        // 成立；模组资料页（class 资料页）菜单原生就是「悬浮 500ms 切换」，前提真实
        // 存在。且纯点击表面下 hover 触发的 update() 读到的仍是当前 active，幂等重
        // 定位无观感变化，全局修复无害——勿再以单表面取证撤回。
        const target = e.target;
        if (target && $(target).closest("ul > li").length) {
          this.hover = true;
          this.timeout = window.setTimeout(() => {
            this.update();
          }, 550); // 原生实现中标签切换延迟为 500ms，这里稍微多等待一会，确保标签已完全切换
        }
      },
      {
        passive: true,
      },
    );
    ul.addEventListener(
      "pointerout",
      (e) => {
        if (e.target instanceof HTMLLIElement) {
          if (this.hover) {
            this.hover = false;
            clearTimeout(this.timeout);
            this.timeout = undefined;
          }
        }
      },
      {
        passive: true,
      },
    );
  }

  private update() {
    setTimeout(() => {
      const active = this.ul.find("li.active").get(0) as HTMLElement;
      this.indicator.update(active);
    }, 0);
  }
}
