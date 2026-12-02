/**
 * 逻辑测试专用的 GM API 桩：替代 vite-plugin-monkey 的虚拟 "$" 模块，
 * 使 src 下引用 "$" 的纯逻辑模块（如 Values.ts）能在 tsx / plain Node 下加载。
 *
 * `GM_getValue`/`GM_setValue`/`GM_deleteValue`/`GM_listValues` 用进程内 Map 模拟，
 * 供 `scripts/logic-tests/background-repository.ts` 这类需要真存储行为的测试使用；
 * 其余（网络、cookie、标签页、菜单命令）仍是抛错桩——逻辑测试不得实际调用它们。
 */

const store = new Map();

function notAvailable(name) {
  return () => {
    throw new Error(`GM API ${name} 在逻辑测试环境中不可用（test-stubs/monkey-client.mjs）`);
  };
}

export const GM_info = { script: { name: "mcmodder-lite-logic-test", version: "0" } };
export const GM_getValue = (key, fallback) => (store.has(key) ? store.get(key) : fallback);
export const GM_setValue = (key, value) => {
  store.set(key, value);
};
export const GM_deleteValue = (key) => {
  store.delete(key);
};
export const GM_listValues = () => [...store.keys()];
export const GM_openInTab = notAvailable("GM_openInTab");
export const GM_xmlhttpRequest = notAvailable("GM_xmlhttpRequest");
export const GM_cookie = notAvailable("GM_cookie");
export const GM_addValueChangeListener = notAvailable("GM_addValueChangeListener");
export const GM_removeValueChangeListener = notAvailable("GM_removeValueChangeListener");
export const GM_registerMenuCommand = notAvailable("GM_registerMenuCommand");
export const GM_unregisterMenuCommand = notAvailable("GM_unregisterMenuCommand");
export const GM_download = notAvailable("GM_download");
