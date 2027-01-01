import { createApp } from "vue";
import type { AdvancedUEditor } from "./ueditor/AdvancedUEditor.ts";
import type { UEditor } from "./ueditor/UEditor.ts";
import { Utils } from "./Utils.ts";
import { Values } from "./Values.ts";
import ContextMenu from "./vue/components/ContextMenu.vue";
import type { ConfigRepository } from "./config/ConfigRepository.ts";

/** 解析存储中的模板列表（容错旧版字符串与损坏 JSON，避免拖垮编辑器初始化） */
function loadTemplateList(configs: ConfigRepository): Template[] {
  const legacyList = configs.getSettings("templateList");
  if (legacyList) {
    configs.setAll("templateList", legacyList);
    configs.deleteSettings("templateList");
  }

  const raw = configs.getAll("templateList") as unknown;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        configs.setAll("templateList", parsed);
      } else {
        configs.setAll("templateList", []);
      }
    } catch {
      configs.setAll("templateList", []);
    }
  }

  const stored = configs.getAll("templateList");
  if (!Array.isArray(stored) || stored.length === 0) {
    const defaults = Values.defaultTemplateList.map((item) => ({ ...item }));
    configs.setAll("templateList", defaults);
    return defaults;
  }
  return stored.map((item) => ({ ...item }));
}

export class TemplateFrame {
  private configs: ConfigRepository;
  private editor: UEditor;
  private list: Template[];
  private newTitle: JQuery = $();
  private newDescription: JQuery = $();
  private searchInput: JQuery = $();
  private groupUl: JQuery = $();
  private currentContextApp?: ReturnType<typeof createApp>;
  private currentContextMenu?: InstanceType<typeof ContextMenu>;

  constructor(editor: AdvancedUEditor) {
    this.editor = editor;
    this.configs = this.editor.configs;
    this.list = loadTemplateList(this.configs);
  }

  init() {
    this.dispose();
    const frame = $(".common-template-frame");
    const groupUl = frame.find(".group ul");
    if (!groupUl.length) return;
    this.groupUl = groupUl;

    groupUl.empty();
    groupUl.prepend(`
      <li class="mcmodder-template-add">
        <input id="mcmodder-template-newtitle" class="form-control title" placeholder="新模板标题... (必填)">
        <input id="mcmodder-template-newdescription" class="form-control" placeholder="新模板介绍...">
        <button id="mcmodder-template-confirm" type="button" class="btn btn-sm btn-dark">新建模板</button>
      </li>`);
    $("#mcmodder-template-confirm").on("click", () => this.add());

    this.newTitle = $("#mcmodder-template-newtitle")
      .hide()
      .on("keydown", (e) => {
        if (e.key === "Enter" && !this.isComposingKey(e)) this.add();
      });
    this.newDescription = $("#mcmodder-template-newdescription")
      .hide()
      .on("keydown", (e) => {
        if (e.key === "Enter" && !this.isComposingKey(e)) this.add();
      });

    frame.find("#mcmodder-template-search, .mcmodder-template-hint").remove();
    this.searchInput = $(
      '<input id="mcmodder-template-search" type="search" class="form-control" placeholder="搜索模板...">',
    )
      .insertAfter(frame.find(".input-group"))
      .on("input", () => this.applySearchFilter());

    $(
      '<p class="mcmodder-template-hint">点击模板应用；右键模板卡片可改名、更新为当前正文或删除。</p>',
    ).insertAfter(this.searchInput);

    this.renderList();

    groupUl
      .off("click.mcmodder-template")
      .on("click.mcmodder-template", "li:not(.mcmodder-template-add)", (e) => {
        const menu = this.currentContextMenu;
        const isActive = menu?.isActive();
        if (!menu || !isActive) {
          this.load(e.currentTarget.getAttribute("data-tag"));
        } else if (menu && isActive) {
          menu.hide();
        }
      });

    const menuHost = $("<div>").appendTo(frame.find(".group")).get(0);
    if (!menuHost) return;
    this.currentContextApp = createApp(ContextMenu);
    this.currentContextMenu = this.currentContextApp.mount(menuHost) as InstanceType<
      typeof ContextMenu
    >;

    this.currentContextMenu
      .addItem({
        key: "modifyTitle",
        text: "修改标题",
        displayRule: (e) => this.isValidSelection(e),
        callback: (e) => this.onModifyTitle(e),
      })
      .addItem({
        key: "modifyDescription",
        text: "修改简介",
        displayRule: (e) => this.isValidSelection(e),
        callback: (e) => this.onModifyDescription(e),
      })
      .addItem({
        key: "updateContent",
        text: "更新为当前编辑器内容",
        displayRule: (e) => this.isValidSelection(e),
        callback: (e) => this.onUpdateContent(e),
      })
      .addItem({
        key: "delete",
        text: "删除",
        classList: "mcmodder-slim-danger",
        displayRule: (e) => this.isValidSelection(e),
        callback: (e) => this.delete(this.getCurrentSelection(e).attr("data-tag")),
      });
  }

  /** 卸载右键菜单 Vue 实例，避免反复开关模板弹窗时累积泄漏 */
  dispose() {
    this.currentContextMenu?.hide();
    if (this.currentContextApp) {
      this.currentContextApp.unmount();
      this.currentContextApp = undefined;
    }
    this.currentContextMenu = undefined;
  }

  private renderList() {
    if (!this.groupUl.length) return;
    this.groupUl.children("li:not(.mcmodder-template-add)").remove();
    this.list.forEach((item) => {
      const entry = $("<li>").attr("data-tag", item.id).appendTo(this.groupUl);
      $('<p class="title">').text(item.title).appendTo(entry);
      const desc = $('<p class="text">').text(item.description).appendTo(entry);
      if (!item.description) desc.hide();
    });
    this.applySearchFilter();
  }

  private applySearchFilter() {
    if (!this.groupUl.length) return;
    const raw = String(this.searchInput.val() ?? "")
      .trim()
      .toLowerCase();
    const keywords = raw ? raw.split(/\s+/) : [];
    this.groupUl.children("li:not(.mcmodder-template-add)").each((_, node) => {
      const target = $(node);
      if (keywords.length === 0) {
        target.show();
        return;
      }
      const haystack = (node.textContent ?? "").toLowerCase();
      target.toggle(keywords.every((kw) => haystack.includes(kw)));
    });
  }

  private isComposingKey(e: { originalEvent?: Event; keyCode?: number }) {
    const native = e.originalEvent as KeyboardEvent | undefined;
    return Boolean(native?.isComposing) || e.keyCode === 229;
  }

  private getCurrentSelection(e: PointerEvent) {
    const target = $(e.currentTarget!);
    if (target.prop("tagName") === "LI") return target;
    return target.parents(".group li");
  }

  private isValidSelection(e: PointerEvent) {
    const sel = this.getCurrentSelection(e);
    return sel.length > 0 && !sel.hasClass("mcmodder-template-add");
  }

  private syncTemplateConfig() {
    this.configs.setAll("templateList", this.list);
  }

  private add() {
    const isExpanded = !Utils.isNodeHidden(this.newTitle);
    const title = String(this.newTitle.val() ?? "").trim();
    if (!isExpanded) {
      this.newTitle.show();
      this.newDescription.show();
      this.newTitle.focus();
      return;
    }
    if (!title) {
      Utils.commonMsg("请输入模板标题...", false);
      this.newTitle.focus();
      return;
    }
    const description = String(this.newDescription.val() ?? "").trim();
    this.list.push({
      id: Utils.randStr(),
      title,
      description,
      content: this.editor.editor.getContent(),
    });
    this.syncTemplateConfig();
    this.newTitle.val("").hide();
    this.newDescription.val("").hide();
    this.renderList();
    Utils.commonMsg(`模板「${title}」已保存~`);
  }

  private onModifyTitle(e: PointerEvent) {
    const selection = this.getCurrentSelection(e);
    const data = this.list.find((item) => item.id === selection.attr("data-tag"));
    if (!data) return;
    const titleNode = selection.find(".title").first();
    let finished = false;
    const finish = (save: boolean) => {
      if (finished) return;
      finished = true;
      const nextTitle = save ? String(input.val() ?? "").trim() : data.title;
      if (save && !nextTitle) {
        Utils.commonMsg("模板标题不能为空...", false);
      } else if (save) {
        data.title = nextTitle;
        this.syncTemplateConfig();
      }
      input.replaceWith($('<p class="title">').text(data.title));
    };
    const input = $(
      '<input id="mcmodder-template-title" class="form-control title" placeholder="新模板标题... (必填)">',
    )
      .val(data.title)
      .on("blur", () => finish(true))
      .on("click", (ev) => ev.stopPropagation())
      .on("keydown", (ev) => {
        if (this.isComposingKey(ev)) return;
        if (ev.key === "Enter") {
          ev.preventDefault();
          finish(true);
        } else if (ev.key === "Escape") {
          ev.stopPropagation();
          finish(false);
        }
      });
    titleNode.replaceWith(input);
    input.trigger("focus").trigger("select");
  }

  private onModifyDescription(e: PointerEvent) {
    const selection = this.getCurrentSelection(e);
    const data = this.list.find((item) => item.id === selection.attr("data-tag"));
    if (!data) return;
    const textNode = selection.find("p.text").first();
    let finished = false;
    const finish = (save: boolean) => {
      if (finished) return;
      finished = true;
      if (save) {
        data.description = String(input.val() ?? "").trim();
        this.syncTemplateConfig();
      }
      const nextNode = $('<p class="text">').text(data.description);
      if (!data.description) nextNode.hide();
      input.replaceWith(nextNode);
    };
    const input = $(
      '<input id="mcmodder-template-description" class="form-control" placeholder="新模板介绍...">',
    )
      .val(data.description)
      .on("blur", () => finish(true))
      .on("click", (ev) => ev.stopPropagation())
      .on("keydown", (ev) => {
        if (this.isComposingKey(ev)) return;
        if (ev.key === "Enter") {
          ev.preventDefault();
          finish(true);
        } else if (ev.key === "Escape") {
          ev.stopPropagation();
          finish(false);
        }
      });
    textNode.show().replaceWith(input);
    input.trigger("focus").trigger("select");
  }

  private onUpdateContent(e: PointerEvent) {
    const selection = this.getCurrentSelection(e);
    const data = this.list.find((item) => item.id === selection.attr("data-tag"));
    if (!data) return;
    data.content = this.editor.editor.getContent();
    this.syncTemplateConfig();
    Utils.commonMsg(`${data.title} 内容已更新~`);
  }

  private delete(id: string | null | undefined) {
    if (!id) return;
    this.list = this.list.filter((item) => item.id !== id);
    this.syncTemplateConfig();
    this.renderList();
  }

  private load(id: string | null) {
    if (!id) return;
    const matched = this.list.find((item) => id === item.id);
    if (matched) {
      if ($(".common-template-frame .input-group input").prop("checked")) {
        this.editor.editor.execCommand("insertHtml", matched.content);
      } else {
        this.editor.editor.setContent(matched.content);
        this.editor.editor.fireEvent("saveScene"); // 快照，供撤销，百科原生无此步骤
      }
      swal.close();
      this.dispose();
      this.editor.$body?.keyup();
    }
  }
}
