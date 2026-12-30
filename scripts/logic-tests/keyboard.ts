/**
 * 快捷键匹配与显示纯逻辑测试（Wave 0 D-10 回归防线）。
 *
 * 被测对象 = `src/util/keyboard.ts`：
 * 1. `isKeyMatch` 四修饰键严格相等（不再放行多余修饰键）；
 * 2. 消除 `98..123` 减 32 错误映射，确保 `F1–F12` 与小键盘不与字母撞键或错显；
 * 3. 缺 `keyCode` 时回落 `key.toLowerCase()`；空键/纯修饰键不匹配；
 * 4. `keyToRawList` / `keyToString` 保留 `65..90`/`48..57` 字母数字格式化。
 *
 * 运行 `npx tsx --tsconfig tsconfig.test.json scripts/logic-tests/keyboard.ts`。
 */

import { isKeyMatch, keyToHTML, keyToRawList, keyToString } from "../../src/util/keyboard.ts";

let passed = 0;
function ok(cond: unknown, name: string, detail = ""): asserts cond {
  if (!cond) throw new Error(`FAIL ${name}${detail ? " —— " + detail : ""}`);
  passed++;
  console.log(`  PASS ${name}`);
}

// ── 1. 修饰键严格四元相等 ──
{
  const altX: Key = { altKey: true, key: "X", keyCode: 88 };
  ok(isKeyMatch(altX, { altKey: true, key: "x", keyCode: 88 }), "Alt+X 命中 Alt+x");
  ok(
    !isKeyMatch(altX, { ctrlKey: true, altKey: true, key: "x", keyCode: 88 }),
    "Alt+X 不放行多余 Ctrl（Ctrl+Alt+X 不命中）",
  );
  ok(
    !isKeyMatch(altX, { altKey: true, shiftKey: true, key: "X", keyCode: 88 }),
    "Alt+X 不放行多余 Shift",
  );
  ok(!isKeyMatch(altX, { key: "x", keyCode: 88 }), "Alt+X 不命中裸 X");

  const plainEnter: Key = { keyCode: 13 };
  ok(isKeyMatch(plainEnter, { key: "Enter", keyCode: 13 }), "Enter 命中 Enter");
  ok(
    !isKeyMatch(plainEnter, { ctrlKey: true, key: "Enter", keyCode: 13 }),
    "Enter 不命中 Ctrl+Enter",
  );

  const ctrlZ: Key = { ctrlKey: true, keyCode: 90 };
  ok(isKeyMatch(ctrlZ, { ctrlKey: true, key: "z", keyCode: 90 }), "Ctrl+Z 命中 Ctrl+z");
  ok(
    !isKeyMatch(ctrlZ, { ctrlKey: true, shiftKey: true, key: "z", keyCode: 90 }),
    "Ctrl+Z 不命中 Ctrl+Shift+Z",
  );
}

// ── 2. F1–F12 / 小键盘不误映为字母 ──
{
  const f5: Key = { key: "F5", keyCode: 116 };
  const letterT: Key = { key: "t", keyCode: 84 };
  ok(!isKeyMatch(f5, letterT) && !isKeyMatch(letterT, f5), "F5(116) 与 T(84) 互不匹配");

  const f1: Key = { key: "F1", keyCode: 112 };
  const letterP: Key = { key: "p", keyCode: 80 };
  ok(!isKeyMatch(f1, letterP), "F1(112) 不匹配 P(80)");

  const num2: Key = { key: "2", keyCode: 98 };
  const letterB: Key = { key: "b", keyCode: 66 };
  ok(!isKeyMatch(num2, letterB), "小键盘 2(98) 不匹配 B(66)");

  ok(keyToString(f5) === "F5", "keyToString(F5) 显示为 F5 而非 T", keyToString(f5));
  ok(
    keyToRawList({ ctrlKey: true, key: "F5", keyCode: 116 }).at(-1) === "F5",
    "keyToRawList(Ctrl+F5) 末段保持 F5",
  );
  ok(keyToString(num2) === "2", "keyToString(Numpad2) 显示为 2 而非 B", keyToString(num2));
}

// ── 3. keyCode 缺席回落与常规字母数字格式 ──
{
  ok(
    isKeyMatch({ key: "F5" }, { key: "f5", keyCode: 116 }),
    "缺 keyCode 时回落 key.toLowerCase() 匹配",
  );
  ok(!isKeyMatch({}, { key: "a", keyCode: 65 }), "空键不匹配任何按键");
  ok(!isKeyMatch({ ctrlKey: true }, { ctrlKey: true, key: "a", keyCode: 65 }), "纯修饰键不匹配");
  ok(keyToString({ key: "z", keyCode: 90 }) === "Z", "65..90 仍统一渲染大写字母");
  ok(keyToString({ keyCode: 49 }) === "1", "48..57 仍渲染数字");
  ok(keyToString({ ctrlKey: true, key: " ", keyCode: 32 }).endsWith("Space"), "空格渲染为 Space");
}

// ── 4. keyToHTML 转义防 XSS（T0-1） ──
{
  const normal = keyToHTML({ altKey: true, key: "X", keyCode: 88 });
  ok(normal.includes("<kbd>X</kbd>"), "常规快捷键正常包裹 <kbd>", normal);

  const xssKey: Key = { altKey: true, key: '<img src=x onerror="window.__xss=1">' };
  const xssHtml = keyToHTML(xssKey);
  ok(
    !xssHtml.includes("<img") && xssHtml.includes("&lt;img"),
    "keyToHTML 对 XSS payload 中的 < / > 进行转义",
    xssHtml,
  );
  ok(
    !xssHtml.includes('onerror="') && xssHtml.includes("&quot;"),
    "keyToHTML 对 XSS payload 中的双引号进行转义",
    xssHtml,
  );

  const specials = keyToHTML({ key: `<>&"'` });
  ok(
    specials === "<kbd>&lt;&gt;&amp;&quot;&#039;</kbd>",
    "keyToHTML 完整转义五个 HTML 特殊字符",
    specials,
  );
}

console.log(`\nkeyboard: ${passed} passed`);
