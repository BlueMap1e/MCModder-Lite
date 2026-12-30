import { Utils } from "../../Utils";
import { Values } from "../../Values";
import { ScheduleRequestType } from "../ScheduleRequestType";
import { ScheduleRequestUtils } from "../ScheduleRequestUtils";

/**
 * 自动签到：每天零点后向 `center.mcmod.cn` 的签到接口发一次 POST，弹窗告知结果。
 */
export class AutoCheckinScheduleRequest extends ScheduleRequestType {
  override readonly priority = 10;

  /**
   * 执行签到。
   *
   * 排期用 `Utils.getStartTime(new Date())`（默认 `num = 1`，即**次日零点**），
   * 从而实现「每天一次」。
   * 签到结果以 v4 的普通提示或 v3 的 swal 弹窗两种形式告知。
   */
  run(list: ScheduleRequestUtils) {
    // 异步段封进私有方法并就地收口：基类契约 run(): void，ScheduleRequestUtils 的
    // 调用是 fire-and-forget，异步拒绝不经任何 catch——在此记日志并提示
    void this.checkin(list).catch((error: unknown) => {
      console.error("[MCModder-Lite] 自动签到失败：", error);
      Utils.commonMsg("自动签到执行失败，请查看控制台", false);
    });
  }

  /** 执行签到（异步主体，收口说明见 run） */
  private async checkin(list: ScheduleRequestUtils) {
    // 排下期在前（调度自续期约定），登录守卫在其后：未登录时静默跳过本次 POST
    //（上游反馈帖 13 楼：未登录签到会被站点重定向到登录页，反复骚扰），保留排期，
    // 登录后次日自动恢复
    list.create(Utils.getStartTime(new Date()), "autoCheckin", this.parent.currentUID);
    if (!this.parent.currentUID) return;
    const resp = await this.parent.web.createRequest(
      {
        url: "https://center.mcmod.cn/action/doUserCheckIn/",
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With": "XMLHttpRequest",
          Origin: "https://center.mcmod.cn",
          Referer: window.location.href,
          Priority: "u=0",
          Pragma: "no-cache",
          "Cache-Control": "no-cache",
        },
        data: $.param({
          nCenterID: this.parent.currentUID,
        }),
      },
      "签到",
    );
    const data = JSON.parse(resp.responseText);
    let message;
    if (!data.state && data.amount) message = `获得知识碎片 ${data.amount} 个~`;
    else if (data.state === 182) message = "但是似乎早就签到过啦~";
    else if (data.state === 109) message = "但是似乎被别的百科页面抢先一步了~";
    else
      message = `但是遇到了预料之外的错误，请反馈给脚本作者... (${Values.errorMessage[data.state]})`;
    const isOk = !data.state || data.state === 182 || data.state === 109;
    if (this.parent.isV4) Utils.commonMsg(`自动签到已执行！${message}`, isOk);
    else
      // 使用了 v3 的特殊 swal
      // eslint-disable-next-line
      (swal as any)({
        type: isOk ? "success" : "error",
        title: "自动签到已执行",
        text: message,
        buttons: false,
        timer: 3e3,
      });
  }
}
