import type { AdvancedUEditor } from "./ueditor/AdvancedUEditor.ts";
import type { UEditor } from "./ueditor/UEditor.ts";
import { Utils } from "./Utils.ts";
import { Values } from "./Values.ts";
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
      configs.setAll("templateList", Array.isArray(parsed) ? parsed : []);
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

interface InlineEditOptions {
  selection: JQuery;
  targetNode: JQuery;
  inputId: string;
  placeholder: string;
  extraInputClass?: string;
  initialValue: string;
  onSave: (value: string) => void;
  buildDisplayNode: () => JQuery;
}

export class TemplateFrame {
  private configs: ConfigRepository;
  private editor: UEditor;
  private list: Template[];
  private newTitle: JQuery = $();
  private newDescription: JQuery = $();
  private searchInput: JQuery = $();
  private groupUl: JQuery = $();

  constructor(editor: AdvancedUEditor) {
    this.editor = editor;
    this.configs = this.editor.configs;
    this.list = loadTemplateList(this.configs);
  }

  init() {
    const frame = $(".common-template-frame");
    const groupUl = frame.find(".group ul");
    if (!groupUl.length) return;
    this.groupUl = groupUl;
    frame.closest(".swal2-popup").addClass("mcmodder-template-swal");

    // 站点原生「提交前请点击“正文预览”」写了内联 color:#CC3333 !important，
    // 拔掉内联颜色后自然回落到节点自有的 .text-muted 柔和灰字
    $("#swal2-content p.text-muted").each((_, el) => {
      (el as HTMLElement).style.removeProperty("color");
    });

    groupUl.empty();
    groupUl.prepend(`
      <li class="mcmodder-template-add">
        <input id="mcmodder-template-newtitle" class="form-control title" placeholder="新模板标题... (必填)">
        <input id="mcmodder-template-newdescription" class="form-control" placeholder="新模板介绍...">
        <button id="mcmodder-template-confirm" type="button" class="btn btn-sm btn-dark">新建模板</button>
      </li>`);
    $("#mcmodder-template-confirm").on("click", () => this.add());

    const onNewInputKeydown = (e: { key?: string; originalEvent?: Event; keyCode?: number }) => {
      if (e.key === "Enter" && !this.isComposingKey(e)) this.add();
    };
    this.newTitle = $("#mcmodder-template-newtitle").hide().on("keydown", onNewInputKeydown);
    this.newDescription = $("#mcmodder-template-newdescription")
      .hide()
      .on("keydown", onNewInputKeydown);

    frame.find("#mcmodder-template-search, .mcmodder-template-hint").remove();
    this.searchInput = $(
      '<input id="mcmodder-template-search" type="search" class="form-control" placeholder="搜索模板...">',
    )
      .insertAfter(frame.find(".input-group"))
      .on("input", () => this.applySearchFilter());

    $(
      '<p class="mcmodder-template-hint">点击模板应用；悬停卡片右侧可改名、改简介、更新或删除。</p>',
    ).insertAfter(this.searchInput);

    this.renderList();

    groupUl
      .off("click.mcmodder-template")
      .on("click.mcmodder-template", "li:not(.mcmodder-template-add)", (e) => {
        const target = e.target as Element | null;
        if (target?.closest(".mcmodder-template-actions, .mcmodder-template-inline-edit, input")) {
          return;
        }
        this.load(e.currentTarget.getAttribute("data-tag"));
      });
  }

  private renderList() {
    if (!this.groupUl.length) return;
    this.groupUl.children("li:not(.mcmodder-template-add)").remove();
    this.list.forEach((item) => {
      const entry = $("<li>").attr("data-tag", item.id).appendTo(this.groupUl);
      $('<p class="title">').text(item.title).appendTo(entry);
      const desc = $('<p class="text">').text(item.description).appendTo(entry);
      if (!item.description) desc.hide();
      this.createActionBar(entry, item.id).appendTo(entry);
    });
    this.applySearchFilter();
  }

  private createActionBar(entry: JQuery, id: string) {
    const bar = $('<div class="mcmodder-template-actions">');
    const makeBtn = (
      iconClass: string,
      title: string,
      onClick: () => void,
      extraClass = "",
    ): JQuery =>
      $('<button type="button" class="mcmodder-template-action-btn">')
        .addClass(extraClass)
        .attr({ title, "aria-label": title })
        .append($("<i>").addClass(`fa ${iconClass}`).attr("aria-hidden", "true"))
        .on("click", (ev) => {
          ev.stopPropagation();
          onClick();
        });

    bar.append(
      makeBtn("fa-pencil", "修改标题", () => this.onModifyTitle(entry, id)),
      makeBtn("fa-align-left", "修改简介", () => this.onModifyDescription(entry, id)),
      makeBtn("fa-refresh", "更新为当前编辑器内容", () => this.onUpdateContent(id)),
      makeBtn("fa-trash-o", "删除", () => this.delete(id), "mcmodder-template-action-danger"),
    );
    return bar;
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

  private startInlineEdit(opts: InlineEditOptions) {
    const {
      selection,
      targetNode,
      inputId,
      placeholder,
      extraInputClass = "",
      initialValue,
      onSave,
      buildDisplayNode,
    } = opts;
    if (!targetNode.length) return;
    selection.addClass("mcmodder-template-editing");

    let finished = false;
    const editorWrap = $('<div class="mcmodder-template-inline-edit">');
    const input = $('<input class="form-control">')
      .attr({ id: inputId, placeholder })
      .addClass(extraInputClass)
      .val(initialValue);

    const finish = (save: boolean) => {
      if (finished) return;
      finished = true;
      selection.removeClass("mcmodder-template-editing");
      if (save) {
        onSave(String(input.val() ?? "").trim());
      }
      editorWrap.replaceWith(buildDisplayNode());
    };

    const makeInlineBtn = (iconClass: string, title: string, save: boolean, extraClass = "") =>
      $('<button type="button" class="mcmodder-template-action-btn">')
        .addClass(extraClass)
        .attr({ title, "aria-label": title })
        .append($("<i>").addClass(`fa ${iconClass}`).attr("aria-hidden", "true"))
        // 用 mousedown preventDefault 阻止点击按钮先触发输入框 blur
        .on("mousedown", (ev) => ev.preventDefault())
        .on("click", (ev) => {
          ev.stopPropagation();
          finish(save);
        });

    input
      .on("blur", () => finish(true))
      .on("click", (ev) => ev.stopPropagation())
      .on("keydown", (ev) => {
        if (this.isComposingKey(ev)) return;
        if (ev.key === "Enter") {
          ev.preventDefault();
          finish(true);
        }
      });

    editorWrap.append(
      input,
      makeInlineBtn("fa-check", "保存（Enter）", true),
      makeInlineBtn("fa-times", "取消", false, "mcmodder-template-action-danger"),
    );

    targetNode.show().replaceWith(editorWrap);
    input.trigger("focus").trigger("select");
  }

  private onModifyTitle(selection: JQuery, id: string) {
    const data = this.list.find((item) => item.id === id);
    if (!data) return;
    this.startInlineEdit({
      selection,
      targetNode: selection.find(".title").first(),
      inputId: "mcmodder-template-title",
      placeholder: "新模板标题... (必填)",
      extraInputClass: "title",
      initialValue: data.title,
      onSave: (nextTitle) => {
        if (!nextTitle) {
          Utils.commonMsg("模板标题不能为空...", false);
          return;
        }
        data.title = nextTitle;
        this.syncTemplateConfig();
      },
      buildDisplayNode: () => $('<p class="title">').text(data.title),
    });
  }

  private onModifyDescription(selection: JQuery, id: string) {
    const data = this.list.find((item) => item.id === id);
    if (!data) return;
    this.startInlineEdit({
      selection,
      targetNode: selection.find("p.text").first(),
      inputId: "mcmodder-template-description",
      placeholder: "新模板介绍...",
      initialValue: data.description,
      onSave: (nextDescription) => {
        data.description = nextDescription;
        this.syncTemplateConfig();
      },
      buildDisplayNode: () => {
        const node = $('<p class="text">').text(data.description);
        if (!data.description) node.hide();
        return node;
      },
    });
  }

  private onUpdateContent(id: string) {
    const data = this.list.find((item) => item.id === id);
    if (!data) return;
    data.content = this.editor.editor.getContent();
    this.syncTemplateConfig();
    Utils.commonMsg(`${data.title} 内容已更新~`);
  }

  private delete(id: string) {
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
      this.editor.$body?.keyup();
    }
  }
}
