import type { AdminBaseInit } from "./admin/AdminBaseInit";
import { AdminCenterInit } from "./admin/AdminCenterInit";
import { AdminGUIInit } from "./admin/AdminGUIInit";
import { AdminStyleInit } from "./admin/AdminStyleInit";
import { AdminVerifyInit } from "./admin/AdminVerifyInit";
import { Init } from "./Init";

export class AdminInit extends Init {
  private triggered: Set<string> = new Set();
  private readonly adminEntries: Record<string, AdminBaseInit> = {};
  private initList?: AdminBaseInit[];
  private adminObserver?: MutationObserver;

  canRun() {
    return this.parent.href.includes("admin.mcmod.cn");
  }
  run() {
    // 后台 4 个子 Init（含 AdminVerifyInit 的 GM 存储读取与 Vue ref 分配）仅在命中
    // admin.mcmod.cn 后按需实例化，避免普通主站页面每页构造时同步开销；保留单例复用。
    if (!this.initList) {
      this.initList = [
        new AdminVerifyInit(this.parent),
        new AdminCenterInit(this.parent),
        new AdminStyleInit(this.parent),
        new AdminGUIInit(this.parent),
      ];
      this.initList.forEach((base) => {
        const title = base.getTriggerTitle();
        this.adminEntries[title] = base;
      });
    }

    if (!this.adminObserver) {
      this.adminObserver = new MutationObserver(() => {
        const title = $("#connect-frame > div.page-header > h1.title").first().text();
        if (this.adminEntries[title]) {
          const base = this.adminEntries[title];
          base.run();
          if (!this.triggered.has(title)) {
            base.firstRun();
            this.triggered.add(title);
          }
        }
      });
    }

    const connectArea = $(".connect-area").get(0);
    if (connectArea) {
      this.adminObserver.observe(connectArea, { childList: true });
    }
  }
}
