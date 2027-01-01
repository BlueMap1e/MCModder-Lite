import { Init } from "./Init";

export class ClassEditorInit extends Init {
  canRun() {
    return this.parent.href.includes("/class/edit/");
  }

  run() {
    this.parent.editorLoad();
  }
}
