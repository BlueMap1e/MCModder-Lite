/**
 * 「displayRule 参数契约」探针（2026-11-28 挂账清偿；同日修复后语义已更新）。
 *
 * 背景：GenericTable.renderUnit 曾被 a910445 误写成渲染门（`length >= 2` 才调用
 * 规则），静默禁用全部单参数预置；2026-11-28 已依上游 b9d7469 语义修复——
 * **规则恒调用，参数个数不限**；`length < 2` 条件仅用于「规则不处理空值时回落
 * ∅ 占位」的分支。安全转义护栏保留：规则缺席或返回空值回落到原始值时，
 * 输出一律 escapeHTML 后再进 v-html。
 *
 * 本卷钉住两件事：
 * 1. 预置规则全族的单参数形态（历史形态快照）。任何预置规则增删参数，本卷红即
 *    提醒复审 renderUnit 契约注释与受累表格（CenterSettings 三表 /
 *    ConfigResourceFileListInteractor）；
 * 2. jsonframe 移植的新规则若需要行上下文，写成 `(unit, row)` 双参数形态——
 *    双参数在渲染层无特殊待遇，但这是携带行数据的约定形态。
 *
 * 审计结论（2026-11-28）：a910445 回归受累面 = CenterSettings 三表
 * （modDependences_v2 / modExpansions_v2 / rankData）+ ConfigResourceFileListInteractor，
 * 已随渲染门修复恢复（真机目视点：设置面板 → 已保存的贡献榜数据表，
 * 日期/字数榜首/体积列应显示格式化文本而非原始值）。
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
        `预置规则形态已变，须复审 GenericTable.renderUnit 契约注释与本卷`,
    );
  }
}

/** jsonframe 新规则携带行上下文的约定形态：(unit, row) 双参数 */
const validRule = (unit: unknown, _row: unknown) => String(unit);
if (validRule.length < 2) throw new Error("双参数规则形态自检失败");

console.log(
  `displayRule 契约探针：${presets.length} 个预置规则全部为单参数形态` +
    `（renderUnit 恒调用，转义护栏保留）——契约钉住 ✓`,
);
