/**
 * 设置注册表契约测试：`settings` 数组是面板、设置导出与读取的唯一来源，
 * 而 `ConfigUtils.buildData()` 按 id 后写覆盖、不报错——同一个 id 注册两次时，
 * 前一份定义（标题 / 描述 / range / visible）会静默消失（2026-11-29 的
 * `itemRepository` 重复注册即此案：JSON 管理节那行从加进去起就没显示过自己的文案）。
 *
 * 本卷守：① 设置 id 全局唯一；② 每个设置节至少有一项；③ `itemRepository` 这类
 * 跨节复用的键只注册一次（复用值不等于重复注册面板行）；④ 非 dropdownMenu 的描述
 * 不以「默认开/关」结尾——面板已在每项末尾追加 `（默认：…）`，再写一遍就是
 * 「默认关闭。（默认：关闭）」这种重复（2026-12-03 用户截图实锤）。
 *
 * 跑法：`npx tsx --tsconfig tsconfig.test.json scripts/logic-tests/settings-contract.ts`
 */
import { settings } from "../../src/loader/ConfigLoader";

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

const seen = new Map<string, string>();
const duplicates: string[] = [];
const emptySections: string[] = [];
const redundantDefaults: string[] = [];
let total = 0;

for (const category of settings) {
  for (const section of category.sections) {
    const path = `${category.id}/${section.id}`;
    if (section.settings.length === 0) emptySections.push(path);
    for (const single of section.settings) {
      total++;
      if (seen.has(single.id)) {
        duplicates.push(`${single.id}：${seen.get(single.id)} 与 ${path}`);
      } else {
        seen.set(single.id, path);
      }
      // dropdownMenu 不追加默认值后缀，只有其余类型会重复。
      const desc = single.description ?? "";
      if (single.type !== "dropdownMenu" && /默认(开启|关闭|启用|禁用)[。；]?\s*$/.test(desc)) {
        redundantDefaults.push(single.id);
      }
    }
  }
}

check("设置项总数大于 0", total > 0, { total });
check("设置 id 全局唯一（重复会让先注册的定义静默失效）", duplicates.length === 0, duplicates);
check("没有空的设置节", emptySections.length === 0, emptySections);
check(
  "`itemRepository` 只注册一次",
  [...seen.keys()].filter((id) => id === "itemRepository").length === 1,
);
check("描述不重复面板已标注的默认值", redundantDefaults.length === 0, redundantDefaults);

console.log(`\n设置注册表逻辑测试：${passed}/${passed + failed} 通过`);
if (failed > 0) process.exit(1);
