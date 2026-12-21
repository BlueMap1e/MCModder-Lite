/**
 * 复制文本不携带主题色 — 纯逻辑测试。
 * 跑法：`npx tsx --tsconfig tsconfig.test.json scripts/logic-tests/copy-strip.ts`
 */
import { shouldBypassCopyTarget } from "../../src/init/CopyStripThemeColor";

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) {
    passed++;
    console.log(`PASS  ${label}`);
  } else {
    failed++;
    console.log(`FAIL  ${label}`, detail !== undefined ? JSON.stringify(detail) : "");
  }
}

check("input 元素放行原生复制", shouldBypassCopyTarget("INPUT", false, false) === true);
check("textarea 元素放行原生复制", shouldBypassCopyTarget("textarea", false, false) === true);
check("select 元素放行原生复制", shouldBypassCopyTarget("SELECT", false, false) === true);
check("contentEditable 放行原生复制", shouldBypassCopyTarget("DIV", true, false) === true);
check("CodeMirror/Ace 放行原生复制", shouldBypassCopyTarget("DIV", false, true) === true);
check(
  "普通正文 p/span 不放行（走去主题色路径）",
  shouldBypassCopyTarget("P", false, false) === false,
);
check("null tagName 不放行", shouldBypassCopyTarget(null, false, false) === false);

console.log(`\ncopy-strip 逻辑测试：${passed}/${passed + failed} 通过`);
if (failed > 0) process.exit(1);
