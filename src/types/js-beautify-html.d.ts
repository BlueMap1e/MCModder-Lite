/**
 * `@types/js-beautify` 只声明顶层包 `"js-beautify"`，未涵盖源码子入口 `"js-beautify/js/src/html/index.js"`。
 * 这里仅声明 `AdvancedUEditor` 实际用到的 HTML 美化函数，避免把 JS 与 CSS 美化器一并打进产物。
 */
declare module "js-beautify/js/src/html/index.js" {
  import type js_beautify from "js-beautify";

  function htmlBeautify(htmlSource: string, options?: js_beautify.HTMLBeautifyOptions): string;
  export default htmlBeautify;
}
