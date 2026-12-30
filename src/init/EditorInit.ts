import { UEditor } from "../ueditor/UEditor";
import { Utils } from "../Utils";
import { Init } from "./Init";

/**
 * 等待 SweetAlert2 弹窗彻底关闭后再执行回调。
 * Swal2 7.21.0 关闭动画结束时会卸载 `.swal2-container` 并恢复焦点到触发按钮，
 * 若在此之前调用 `scrollIntoView`，平滑滚动会被后续的焦点恢复拉回触发按钮位置。
 */
function afterSwalClosed(callback: () => void) {
  let tries = 25; // 最多等 ~750ms（正常淡出约 150-200ms）
  const poll = () => {
    if (!document.querySelector(".swal2-container")) {
      setTimeout(callback, 50);
      return;
    }
    if (--tries > 0) {
      setTimeout(poll, 30);
    } else {
      callback();
    }
  };
  setTimeout(poll, 30);
}

abstract class EditorAlertLink {
  static replaceText = (c: HTMLElement, target: string) => {
    const work = (first: Text) => {
      const content = first.textContent;
      const pos = content?.indexOf(target);
      if (pos === undefined || pos < 0) return;
      const mid = first.splitText(pos);
      const last = mid.splitText(target.length);
      mid.remove();
      $(`<a>`).text(target).insertBefore(last);
    };
    const search = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) work(node as Text);
      else if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName !== "A") {
        Array.from(node.childNodes).forEach((child) => search(child));
      }
    };
    search(c);
  };
  static appendButton = (c: HTMLElement) => {
    const link = c.ownerDocument.createElement("a");
    link.textContent = "定位";
    c.appendChild(link);
  };
  protected readonly editor: UEditor[];
  private text: string[] = [];
  readonly modifier: EditorAlertHTMLModifier;
  abstract run(): boolean;
  private setText(text: string | string[]) {
    if (!(text instanceof Array)) this.text = [text];
    else this.text = text;
  }
  check(text: string) {
    return this.text.includes(text);
  }
  constructor(editor: UEditor[], text: string | string[], modifier: EditorAlertHTMLModifier) {
    this.editor = editor;
    this.setText(text);
    this.modifier = modifier;
  }
}

abstract class EditorAlertContextLink extends EditorAlertLink {
  protected range?: Range;
  protected contents?: JQuery;
  abstract checkContent(text: string, element: Element): boolean;
  run() {
    let state = false;
    this.range = this.editor[0]?.document?.createRange();
    this.contents = this.editor[0]?.$body?.find("*, * *").contents();
    if (!this.range || !this.contents) return false;
    this.contents.each((_, c) => {
      if (c.nodeType != Node.TEXT_NODE) return;
      if (state) return;
      state = this.checkContent(c.textContent, c);
    });
    swal.close();
    if (state)
      afterSwalClosed(() => {
        const selection = this.editor[0]?.window?.getSelection();
        if (selection) {
          selection.removeAllRanges();
          selection.addRange(this.range!);
          (selection.anchorNode?.parentNode as HTMLElement)?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        }
      });
    return state;
  }
}

class EditorAlertTextLink extends EditorAlertContextLink {
  private readonly target: string[];
  checkContent(text: string, element: Element) {
    if (!this.target.length) return true;
    let flag = false;
    this.target.forEach((target) => {
      if (!flag) {
        const pos = text.indexOf(target);
        if (pos >= 0) {
          this.range!.setStart(element, pos);
          this.range!.setEnd(element, pos + target.length);
          flag = true;
        }
      }
    });
    return flag;
  }
  constructor(
    editor: UEditor[],
    text: string | string[],
    modifier: EditorAlertHTMLModifier,
    target: string | string[],
  ) {
    super(editor, text, modifier);
    if (target instanceof Array) this.target = target;
    else this.target = [target];
  }
}

class EditorAlertRegLink extends EditorAlertContextLink {
  private readonly regExp: RegExp;
  checkContent(text: string, element: Element) {
    const regSearch = text.search(this.regExp);
    const regMatchList = text.match(this.regExp);
    const regMatch = regMatchList ? regMatchList[0] : undefined;
    if (regSearch && regMatch) {
      this.range!.setStart(element, regSearch);
      this.range!.setEnd(element, regSearch + regMatch.length);
      return true;
    }
    return false;
  }
  constructor(
    editor: UEditor[],
    text: string | string[],
    modifier: EditorAlertHTMLModifier,
    target: RegExp,
  ) {
    super(editor, text, modifier);
    this.regExp = target;
  }
}

function highlightAlertForm(target: JQuery) {
  const className = "mcmodder-form-alert-highlight";
  const prevTimer = target.data("mcmodderAlertTimer") as ReturnType<typeof setTimeout> | undefined;
  if (prevTimer) clearTimeout(prevTimer);
  target.addClass(className);
  target.get(0)?.scrollIntoView({
    behavior: "smooth",
    block: "center",
  });
  if (target.is("input:not([type=hidden]), textarea, select")) {
    (target.get(0) as HTMLElement | undefined)?.focus({ preventScroll: true });
  }
  const timer = setTimeout(() => {
    target.removeClass(className);
    target.removeData("mcmodderAlertTimer");
  }, 2e3);
  target.data("mcmodderAlertTimer", timer);
}

class EditorAlertFormLink extends EditorAlertLink {
  private getForm: EditorAlertForm;
  run() {
    const target = this.getForm().first();
    swal.close();
    if (target.length) {
      afterSwalClosed(() => highlightAlertForm(target));
      return true;
    }
    return false;
  }
  constructor(
    editor: UEditor[],
    text: string | string[],
    modifier: EditorAlertHTMLModifier,
    getForm: EditorAlertForm,
  ) {
    super(editor, text, modifier);
    this.getForm = getForm;
  }
}

export class EditorInit extends Init {
  modName = "";
  itemName = "";
  links: EditorAlertLink[] = [];

  // canRun 恒 false：本类不被 InitLoader 调度，而是由 Mcmodder.editorLoad 直接
  // 实例化并调用 run()（与 GeneralEditInit 同属编辑器装配路径）
  canRun() {
    return false;
  }

  private getEditor() {
    return this.parent.ueditorFrame;
  }

  private init() {
    const langList = PublicLangData.editor.inform.list;
    this.links.push(
      new EditorAlertTextLink(
        this.getEditor(),
        langList.common_content_personal_pronoun,
        (c) => EditorAlertLink.replaceText(c, "您"),
        "您",
      ),
      new EditorAlertTextLink(
        this.getEditor(),
        langList.common_content_personal_pronoun,
        (c) => EditorAlertLink.replaceText(c, "你"),
        "你",
      ),
      new EditorAlertRegLink(
        this.getEditor(),
        langList.common_content_ban_title_duplicate,
        (c) => EditorAlertLink.replaceText(c, "大量空格"),
        /\s{5}/,
      ),
      new EditorAlertTextLink(
        this.getEditor(),
        langList.common_content_wrong_horizontal_rule,
        (c) => EditorAlertLink.replaceText(c, "大量横线"),
        ["-----", "=====", "~~~~~"],
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        [
          langList.common_name_empty,
          langList.common_name_repeat,
          langList.item_name_empty,
          langList.item_name_repeat,
        ],
        EditorAlertLink.appendButton,
        () => $("[data-multi-id=name]"),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.common_ename_format,
        EditorAlertLink.appendButton,
        () => $("[data-multi-id=ename]"),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        [
          langList.common_link_empty,
          langList.common_link_blank,
          langList.common_link_nohttp,
          langList.common_link_no_statement,
          langList.common_link_remark_redund,
          langList.common_link_suffix_redund_common,
          langList.common_link_suffix_redund_cf,
          langList.common_link_suffix_redund_mr,
          langList.common_link_no_prefix,
          langList.common_link_wrong_prefix,
          langList.common_link_personal,
          langList.common_link_wrong_location,
          langList.common_link_source_address_missing,
        ],
        EditorAlertLink.appendButton,
        () => $("#link-frame"),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.common_tag_wrong_spliter,
        EditorAlertLink.appendButton,
        () => $("#class-tags").prev(),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.common_key_wrong_spliter,
        EditorAlertLink.appendButton,
        () => $("#class-keys").prev(),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.common_cfid_format,
        EditorAlertLink.appendButton,
        () => $("#class-cfprojectid").prev(),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.common_mrid_format,
        EditorAlertLink.appendButton,
        () => $("#class-mrprojectid").prev(),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.common_author_empty,
        EditorAlertLink.appendButton,
        () => $("#author-frame"),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.common_sname_limit,
        EditorAlertLink.appendButton,
        () => $("[data-multi-id=sname]"),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        [langList.class_category_empty, langList.modpack_category_empty],
        EditorAlertLink.appendButton,
        () => $(".common-class-category").parent(),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.class_cover_empty,
        EditorAlertLink.appendButton,
        () => $("#cover-select-label").parent(),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.class_platform_api_empty,
        EditorAlertLink.appendButton,
        () => $("#class-data-platform-1").parent().parent(),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.class_mcver_empty,
        EditorAlertLink.appendButton,
        () => $("#mcversion-frame"),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        [langList.class_modid_empty, langList.class_modid_wrong_spliter],
        EditorAlertLink.appendButton,
        () => $("#class-modid").prev(),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.class_relation_version_duplicate,
        EditorAlertLink.appendButton,
        () => $("#relation-frame"),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.version_name_empty,
        EditorAlertLink.appendButton,
        () => $("[data-multi-id=name]"),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.version_updatetime_empty,
        EditorAlertLink.appendButton,
        () => $("#class-version-updatetime-year").parent().parent(),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.version_mcversion_empty,
        EditorAlertLink.appendButton,
        () => $("[data-multi-id=mcversion]"),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.item_category_empty,
        EditorAlertLink.appendButton,
        () => $(".common-item-mold-list"),
      ),
      new EditorAlertFormLink(
        this.getEditor(),
        langList.item_type_empty,
        EditorAlertLink.appendButton,
        () => $("#item-type-frame"),
      ),
    );
  }

  private readonly swalObserver = new MutationObserver((mutationList) => {
    for (const mutation of mutationList) {
      if (!(mutation.addedNodes[0] as HTMLElement)?.className?.includes("swal2")) continue;
      const st = $(".swal2-title").text();
      if (st === PublicLangData.editor.success.title) {
        if (this.configs.getSettings("autoCloseSwal")) {
          swal.close();
          Utils.commonMsg("提交成功，请等待管理员审核~");
        } else {
          $(
            ".swal2-success-circular-line-left, .swal2-success-circular-line-right, .swal2-success-fix",
          ).css("background-color", "transparent");
        }
      } else if (st.includes("确认")) {
        $(
          ".edit-dataverify-frame .error li, .edit-dataverify-frame .warning li, .edit-dataverify-frame .info li",
        ).each((_i, c) => {
          const warningContent = $(c).text();
          this.links
            .filter((link) => link.check(warningContent))
            .forEach((link) => this.attachAlertLink(c, link));
          // 原条件「/正文介绍中含有疑似.+的/.test(warningContent)」已停用：对所有
          // 警告条目的 <b> 序列统一做链接化（恒真条件改为直调，消除常量条件）
          this.linkifyWarningBold(c);
        });

        if (
          this.configs.getSettings("noSubmitWarningDelay") &&
          $(".edit-dataverify-frame .warning li").length
        ) {
          // 不弹「请检查编辑内容无误后再提交」告警：警告级提醒本就不阻止提交，
          // 且对话框内已逐条列出；启用本项本身即「我知道自己在跳过什么」的声明，
          // 逐次弹红色大告警是纯粹的认知负载
          $(".swal2-confirm").removeAttr("disabled");
        }
      }
    }
  });

  private attachAlertLink(c: Element, link: EditorAlertLink) {
    link.modifier(c as HTMLElement);
    $(c)
      .find("a:not(.mcmodder-editor-link)")
      .addClass("badge mcmodder-editor-link")
      .click(() => link.run());
  }

  /** 警告条目里的 <b> 序列（逗号分隔文本）逐段包上「正文链接化」徽章按钮 */
  private linkifyWarningBold(c: Element) {
    $(c)
      .find("b")
      .each((_, b) => {
        b.textContent.split(", ").forEach((text) => {
          const link = new EditorAlertTextLink(
            this.getEditor(),
            [],
            (cc) => EditorAlertLink.replaceText(cc, text),
            text,
          );
          this.attachAlertLink(c, link);
        });
      });
  }

  run() {
    this.init();
    let commonNav = $(".common-nav > ul");
    if (commonNav && commonNav.children().length > 4) {
      commonNav = commonNav.first();
      this.modName = commonNav.children().eq(4).text().replace("]", "] ");
      if (commonNav.children().eq(8).length) this.itemName = commonNav.children().eq(8).text();
    }
    // 完全去掉动画（`unset` / `none`）会让弹窗无法滚动，因此仍保留 0.01s 动画。
    // 移植自上游（上游实测结论，本仓库无登录态无法复现）。功能性兼容，刻意无开关
    //（审计 B20 定性豁免）。
    Utils.addStyle(".swal2-show {animation: swal2-show .01s; -webkit-animation: swal2-show .01s}");

    if ($(".edit-tools").length && $(".edit-user-alert.locked").length) {
      // 改动说明提前
      const desc = $(".col-lg-12.left .common-rowlist-block:last-child .text p:last-child").text();
      $("<p>")
        .text("改动说明: " + desc)
        .appendTo(".edit-user-alert");
    }

    this.swalObserver.observe(document.body, { childList: true });
  }
}
