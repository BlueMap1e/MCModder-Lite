import { Utils } from "../Utils";
import { Init } from "./Init";

export class ClassEditorInit extends Init {
  private originalModRelationList: Record<
    string,
    {
      id: number;
      type: number;
    }[]
  > = {};

  canRun() {
    return this.parent.href.includes("/class/edit/") || this.isClassAddPage();
  }

  private isClassAddPage() {
    return this.parent.href.includes("/class/add/");
  }

  private sortModRelationList(relationGroup: JQuery) {
    const temp = $("<div>");
    const name = relationGroup.prev().find(".relation-version-value").text();
    this.originalModRelationList[name] = relationGroup
      .children()
      .filter("[data-id]")
      .toArray()
      .map((_li) => {
        const li = $(_li);
        const id = li.attr("data-id");
        const type = li.find(".selectpicker.relation-row-type").val();
        li.appendTo(temp);
        return {
          id: Number(id),
          type: Number(type),
        };
      });
    Array.from(this.originalModRelationList[name])
      .sort((a, b) => {
        if (a.type === b.type) return a.id - b.id;
        return a.type - b.type;
      })
      .forEach((data) => {
        temp.find(`[data-id=${data.id}]`).appendTo(relationGroup);
      });
    temp.remove();
  }

  private resetModRelationList(relationGroup: JQuery) {
    const temp = $("<div>");
    const name = relationGroup.prev().find(".relation-version-value").text();
    relationGroup.children().filter("[data-id]").appendTo(temp);
    const list = this.originalModRelationList[name];
    if (!list) {
      Utils.commonMsg("列表恢复失败，可能是因为关系组名称已经发生变化？", false);
      return;
    }
    list.forEach((data) => {
      temp.find(`[data-id=${data.id}]`).appendTo(relationGroup);
    });
    temp.remove();
    delete this.originalModRelationList[name];
  }

  run() {
    if (!this.isClassAddPage()) this.parent.editorLoad();
    setTimeout(() => {
      $("#relation-frame .relation-version").each((_, _e) => {
        const e = $(_e);
        const last = e.children().last();
        $(`<i class="fa fa-sort-numeric-asc relation-version-sort-button">`)
          .insertBefore(last)
          .click((e) => {
            const target = $(e.currentTarget);
            const relationGroup = $(e.currentTarget).parents("fieldset").find(".relation-group");
            if (target.hasClass("fa-sort-numeric-asc")) {
              this.sortModRelationList(relationGroup);
              target.removeClass("fa-sort-numeric-asc").addClass("fa-rotate-left");
            } else {
              this.resetModRelationList(relationGroup);
              target.addClass("fa-sort-numeric-asc").removeClass("fa-rotate-left");
            }
          });
      });
    }, 1e3);
  }
}
