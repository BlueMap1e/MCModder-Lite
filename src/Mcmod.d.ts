/* Swal */
interface SweetAlertInputTypes {
  text: string;
  email: string;
  password: string;
  number: string;
  tel: string;
  select: string;
  radio: string;
  checkbox: boolean;
}

declare global {
  /* JQuery */
  interface JQuery {
    selectpicker(key: string, value?: string): JQuery;
    tooltip(option?: any): JQuery;
    webuiPopover(option?: any): JQuery;
    cropper(...option: any[]): JQuery;
    tagsinput(option: "add" | "remove", someTag: string): JQuery;
    tagsinput(option: "removeAll" | "refresh"): JQuery;
    tagsinput(option: "items"): string[];
  }

  /* Swal */
  interface SweetAlertOption<T extends keyof SweetAlertInputTypes | null = null> {
    type?: "success" | "warning" | "info" | "error" | "question";
    title?: string;
    text?: string;
    input?: T;
    inputValue?: T extends null ? undefined : SweetAlertInputTypes[T];
    inputOptions?: Record<string, string>;
    html?: string;
    footer?: string;
    customClass?: string;
    showConfirmButton?: boolean;
    showCancelButton?: boolean;
    showDenyButton?: boolean;
    confirmButtonText?: string;
    cancelButtonText?: string;
    denyButtonText?: string;
    confirmButtonColor?: string;
    cancelButtonColor?: string;
    allowOutsideClick?: boolean;
    allowEscapeKey?: boolean;
    focusConfirm?: boolean;
    preConfirm?: (...args: any[]) => any;
  }
  interface SweetAlertCallbackState<T extends keyof SweetAlertInputTypes | null> {
    value: SweetAlertInputTypes[T];
  }
  interface SweetAlertStatic {
    fire<T extends keyof SweetAlertInputTypes | null = null>(
      option: SweetAlertOption<T>,
    ): Promise<
      T extends null
        ? { value: boolean; isConfirmed?: boolean; isDenied?: boolean; dismiss?: unknown }
        : SweetAlertCallbackState<T>
    >;
    close(): void;
    isLoading(): boolean;
  }
  var swal: SweetAlertStatic;

  /* MCMOD */
  function common_msg(title: string, message: string, state: string): void;

  function setSetting(key: string, data: string | number): void;

  const baidu: any;
  const editor: any;
  const PublicLangData: any;
  const echarts: any;

  var fuc_topmenu_v4: any;
  var SearchOn: any;
  var comment_nowpage: any;
  var comment_container: any;
  var comment_type: any;
  var get_comment: any;
  var editAutoSaveLoop: () => void;
  var nAutoSave: any;
  var bindFastSubmit: any;
  var editSave: any;
  /** 站点原生的自动链接面板（functions.js）：编辑页内联脚本把 Alt+X / Alt+A 绑到它上 */
  var showAutoLinkList: (value?: string) => unknown;
  var nClassID: string;
  var getEditorData: (isTest: boolean) => any;
}

export {};
