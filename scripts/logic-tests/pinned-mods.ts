/**
 * pinnedMods 置顶模组工作台纯决策层测试：ID 串解析、集合切换的不可变性、判定。
 *
 * `tsx --tsconfig tsconfig.test.json scripts/logic-tests/pinned-mods.ts`
 */
import { isPinned, parsePinnedIds, togglePinnedId } from "../../src/init/pinnedMods";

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

// ── parsePinnedIds：ID 串解析 ──
check(
  "解析标准串",
  JSON.stringify(parsePinnedIds("20094,1,2021")) === JSON.stringify([20094, 1, 2021]),
);
check(
  "剔除空白与空段",
  JSON.stringify(parsePinnedIds(" 20094 , ,1 ")) === JSON.stringify([20094, 1]),
);
check(
  "剔除非法项",
  JSON.stringify(parsePinnedIds("20094,abc,-3,0,1")) === JSON.stringify([20094, 1]),
);
check("保序去重", JSON.stringify(parsePinnedIds("1,20094,1")) === JSON.stringify([1, 20094]));
check("空串得空集", parsePinnedIds("").length === 0);
check("undefined 得空集", parsePinnedIds(undefined).length === 0);
// 兼容旧草稿/手工导入的数组形态；其余非字符串值必须安全回落（回归：
// 置顶列表损坏不能拖垮最近浏览渲染）
check(
  "数组形态兼容",
  JSON.stringify(parsePinnedIds([20094, "1", 0] as unknown)) === JSON.stringify([20094, 1]),
);
check("数字形态安全回落", parsePinnedIds(0 as unknown).length === 0);
check("对象形态安全回落", parsePinnedIds({} as unknown).length === 0);

// ── togglePinnedId：不可变 + 顺序 = 置顶先后 ──
const base = [20094, 1];
const added = togglePinnedId(base, 2021);
check("新增：追加到尾部", JSON.stringify(added) === JSON.stringify([20094, 1, 2021]));
check("新增：原数组不被污染（活缓存纪律）", base.length === 2);
check("取消：保序过滤", JSON.stringify(togglePinnedId(added, 20094)) === JSON.stringify([1, 2021]));
check("切换两次回到原集合", togglePinnedId(togglePinnedId(base, 2021), 2021).length === 2);

// ── isPinned ──
check("已置顶判定", isPinned(base, 20094) === true);
check("未置顶判定", isPinned(base, 2021) === false);

console.log(`pinned-mods: ${passed} 通过, ${failed} 失败`);
if (failed > 0) process.exit(1);
