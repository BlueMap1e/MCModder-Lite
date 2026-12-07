/**
 * 主页默认标签页纯决策层测试：偏好归一化、回退链。
 *
 * `tsx --tsconfig tsconfig.test.json scripts/logic-tests/home-focus.ts`
 */
import { homeFocusOrder, normalizeHomeFocus } from "../../src/init/homeFocus";

let passed = 0;
let failed = 0;
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) {
    passed++;
  } else {
    failed++;
    console.error(`FAIL ${label}`, detail ?? "");
  }
}

check("合法值 0 透传", normalizeHomeFocus(0) === 0);
check("合法值 1 透传", normalizeHomeFocus(1) === 1);
check("合法值 2 透传", normalizeHomeFocus(2) === 2);
check("undefined 回落最近浏览", normalizeHomeFocus(undefined) === 1);
check("越界数字回落最近浏览", normalizeHomeFocus(99) === 1);
check("垃圾字符串回落最近浏览", normalizeHomeFocus("pinned") === 1);

check(
  "最近浏览优先链",
  JSON.stringify(homeFocusOrder(1)) === JSON.stringify(["recents", "pinned"]),
);
check("置顶优先链", JSON.stringify(homeFocusOrder(2)) === JSON.stringify(["pinned", "recents"]));
check("百科默认 = 空链", homeFocusOrder(0).length === 0);

console.log(`home-focus: ${passed} 通过, ${failed} 失败`);
if (failed > 0) process.exit(1);
