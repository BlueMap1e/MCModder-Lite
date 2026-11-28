/**
 * 「displayRule 参数契约」探针（2026-11-28 挂账清偿）。
 *
 * 背景：GenericTable.renderUnit 的渲染门要求 `displayRule.length >= 2` 才调用规则
 * （a910445 安全加固引入的形态；上游 b9d7469 同位置只把该条件用于空值占位分支，
 * 规则恒调用）。因此**单参数规则在表格渲染层会被静默忽略、显示原始值**——而
 * TableUtils 的全部 DISPLAYRULE_* 预置恰好都是单参数。
 *
 * 本卷钉住两件事：
 * 1. 预置规则全族的单参数形态。参数个数即契约——未来给任何预置规则增删参数、
 *    或改动 renderUnit 渲染门时，本卷红即提醒同步复审契约与受累表格
 *    （CenterSettings 三表 / ConfigResourceFileListInteractor，见卷尾审计结论）；
 * 2. ≥2 参数的自定义规则满足渲染门——jsonframe 移植的新规则必须写成
 *    `(unit, row)` 双参数形态，这是挂账地雷清单里的原话契约。
 *
 * 审计结论（2026-11-28，挂账「CenterSettings/ConfigResource 是否受累」）：
 * **受累已实锤。**CenterSettings 三表（modDependences_v2 / modExpansions_v2 /
 * rankData）与 ConfigResourceFileListInteractor 的全部规则均为单参数（预置或
 * 内联 lambda），当前渲染为原始值。修复提案已交用户裁定（本轮不动共享面）。
 *
 * 运行 `npx tsx --tsconfig tsconfig.test.json scripts/logic-tests/displayrule-contract.ts`。
 */
import { TableUtils } from "../../src/table/Table";

const presets = Object.entries(TableUtils).filter(([key]) => key.startsWith("DISPLAYRULE_")) as [
  string,
  (...args: never[]) => unknown,
][];

if (presets.length === 0) throw new Error("TableUtils 上找不到任何 DISPLAYRULE_* 预置规则");

for (const [name, rule] of presets) {
  if (rule.length !== 1) {
    throw new Error(
      `${name} 的参数个数变为 ${rule.length}（历史形态为 1）。` +
        `预置规则形态与 GenericTable.renderUnit 渲染门（length >= 2 才调用）的` +
        `组合关系已变，须复审契约注释与本卷`,
    );
  }
}

/** jsonframe 新规则的正确形态：(unit, row) 双参数 */
const validRule = (unit: unknown, _row: unknown) => String(unit);
if (validRule.length < 2) throw new Error("双参数规则形态自检失败");

console.log(
  `displayRule 契约探针：${presets.length} 个预置规则全部为单参数形态` +
    `（当前渲染门下静默忽略，审计结论见卷首注释）——契约钉住 ✓`,
);
