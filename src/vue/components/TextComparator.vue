<template>
  <div v-show="del_num || ins_num" id="mcmodder-text-area" ref="root" class="mcmodder-quiet">
    <div class="mcmodder-text-stats">
      <span class="stats-num">
        <span v-show="del_num" class="stats-del">
          <span class="mcmodder-slim-danger">
            删除: <strong v-text="del_num.toLocaleString()" /> 处 (<strong
              v-text="del_byte.toLocaleString()"
            />
            字节)
          </span>
        </span>
        <span v-show="ins_num" class="stats-ins">
          <span class="mcmodder-slim-dark">
            新增: <strong v-text="ins_num.toLocaleString()" /> 处 (<strong
              v-text="ins_byte.toLocaleString()"
            />
            字节)
          </span>
        </span>
      </span>
      <span class="stats-opt">
        <span v-show="!collapsed" class="stats-opt-nav">
          {{ (currentPos + 1).toLocaleString() }} /
          {{ maxPos.toLocaleString() }}
        </span>
        <DropdownMenuInput
          v-show="!collapsed"
          title="对比模式"
          :value="defaultMode"
          :range="modeName"
          :on-successful-change="onModeChange"
        >
        </DropdownMenuInput>
        <a v-show="!collapsed && maxPos >= 1" class="prev" @click="onPrevClick">↑</a>
        <a v-show="!collapsed && maxPos >= 1" class="next" @click="onNextClick">↓</a>
        <a
          class="toggle"
          role="button"
          :aria-expanded="!collapsed"
          :title="collapsed ? '展开对比结果' : '收起对比结果'"
          @click="toggleCollapsed"
          >{{ collapsed ? "展开" : "收起" }}</a
        >
      </span>
    </div>
    <div v-show="!collapsed" id="mcmodder-text-result" ref="resultFrame">
      <template v-for="(data, index) in diff" :key="index">
        <del v-if="data.removed" :data-index="index">{{ data.value }}</del>
        <ins v-else-if="data.added" :data-index="index">{{ data.value }}</ins>
        <template v-else>{{ data.value }}</template>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  isRef,
  onMounted,
  ref,
  useTemplateRef,
  watch,
  type Ref,
  type ShallowRef,
} from "vue";
import { diffChars, diffLines, diffWords } from "diff";
import DropdownMenuInput from "./input/DropdownMenuInput.vue";
import type { Mcmodder } from "../../Mcmodder";

interface Props {
  /** 组合根：读取/持久化折叠状态 */
  parent: Mcmodder;
  /**
   * 编辑前的正文：给出正文节点或纯文本均可。
   * 也可传入持有二者的 `ShallowRef`——宿主据此可在**组件存活期间**替换正文以就地刷新对比结果，
   * 无需销毁重建组件（重建会丢失用户已选的对比模式，并残留一个已废弃的组件实例）。
   */
  textA: JQuery | string | ShallowRef<JQuery | string>;
  /** 编辑后的正文，取值方式同 {@link Props.textA}。 */
  textB: JQuery | string | ShallowRef<JQuery | string>;
}

const props = defineProps<Props>();

/**
 * 结果区折叠状态（内部键，无面板条目）：只留统计条一行摘要。
 * 差异页、后台审核窗与编辑器共用同一个状态，避免同一用户在三个入口各折一次。
 */
const collapsed = ref(!!props.parent.configRepository.getSettings("diffComparatorCollapsed"));

function toggleCollapsed() {
  collapsed.value = !collapsed.value;
  props.parent.configRepository.setSettings("diffComparatorCollapsed", collapsed.value);
}

const root = useTemplateRef("root");
const resultFrame = useTemplateRef("resultFrame");

const JsDiff: Record<
  TextCompareMode,
  (
    textA: string,
    textB: string,
  ) => {
    added?: boolean;
    removed?: boolean;
    value: string;
  }[]
> = { diffChars, diffWords, diffLines } as const;

function getRawContent(l: JQuery) {
  if (l.html() === "-") {
    // 空内容的占位符
    return "";
  }
  const content = l.clone();
  content
    .find(
      "script, .common-text-menu, .common-tag-ban, .mcmodder-link-check, .mcmodder-localize-check",
    )
    .remove();
  return content
    .contents()
    .filter((_, c) => !/^[\s\n]*$/.test(c.textContent))
    .toArray()
    .map((e) => e.textContent)
    .join("\n");
}

/** 取出 prop 的实际取值：解包 `Ref`，DOM 节点则解析为纯文本，字符串原样返回 */
function resolveText(source: JQuery | string | Ref<JQuery | string>) {
  const value = isRef(source) ? source.value : source;
  return value instanceof Object ? getRawContent(value as JQuery) : (value as string);
}

const textA = computed(() => resolveText(props.textA));
const textB = computed(() => resolveText(props.textB));

const defaultMode = computed(() => {
  const len1 = textA.value.length;
  const len2 = textB.value.length;
  if (len1 + len2 > 5e4) return 0;
  if (len1 + len2 > 1.5e4) return 1;
  return 2;
});

const currentMode = ref<keyof typeof modes>(defaultMode.value);

/**
 * 正文被宿主整体替换后（如审核页切换待审项），按新正文长度重新选定默认对比模式，
 * 避免长正文仍按「按字对比」计算而卡顿。
 * `defaultMode` 仅依赖正文长度，用户手动切换模式不会改变它，故此处不会覆盖用户的选择。
 */
watch(defaultMode, (mode) => {
  currentMode.value = mode;
});

// const currentModeName = computed(() => {
//   return modeName[modes[currentMode.value]];
// })

const modes = {
  0: "diffLines",
  1: "diffWords",
  2: "diffChars",
} as const;

const modeName: Record<keyof typeof modes, string> = {
  0: "按行对比",
  1: "按词对比",
  2: "按字对比",
} as const;

const diff = computed(() => {
  const mode = currentMode.value;
  const result = JsDiff[modes[mode]](textA.value, textB.value); // 避免正文对比耗费过长的时间
  for (const _i in result) {
    // 移除项前移
    const i = Number(_i);
    if (result[i].added && result[i + 1] && result[i + 1].removed) {
      let swap = result[i];
      result[i] = result[i + 1];
      result[i + 1] = swap;
    }
  }
  return result;
});

const del_num = ref(0);
const del_byte = ref(0);
const ins_num = ref(0);
const ins_byte = ref(0);
const maxPos = ref(1);
const currentPos = ref(0);
const indexMap: (number | undefined)[] = [];

watch(
  () => diff.value,
  () => {
    del_num.value = 0;
    del_byte.value = 0;
    ins_num.value = 0;
    ins_byte.value = 0;
    indexMap.length = 0;
    diff.value.forEach((diff, index) => {
      if (diff.removed) {
        del_num.value++;
        del_byte.value += new TextEncoder().encode(diff.value).length;
        indexMap.push(index);
      } else if (diff.added) {
        ins_num.value++;
        ins_byte.value += new TextEncoder().encode(diff.value).length;
        indexMap.push(index);
      }
    });

    maxPos.value = del_num.value + ins_num.value;

    if (currentPos.value === 0) {
      updateNavPos();
    }
    currentPos.value = 0;
  },
  {
    immediate: true,
  },
);

onMounted(() => {
  updateNavPos();
});

watch(
  () => currentPos.value,
  () => updateNavPos(true),
);

function updateNavPos(shouldSelect = false) {
  const container = resultFrame.value;
  if (!container || !container.ownerDocument || !maxPos.value) {
    return;
  }
  const node = $(container).find(`[data-index=${indexMap[currentPos.value]}]`).get(0);
  if (!node) {
    return;
  }
  // compareResult.value![currentPos.value];

  if (shouldSelect) {
    const range = root.value!.ownerDocument.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 1);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  const innerRect = node.getBoundingClientRect();
  const outerRect = container.getBoundingClientRect();
  let x = innerRect.x - outerRect.x;
  let y = innerRect.y - outerRect.y;
  x -= outerRect.width / 2;
  y -= outerRect.height / 2;
  x += innerRect.width / 2;
  y += innerRect.height / 2;
  container.scrollBy(x, y);
}

function onPrevClick() {
  currentPos.value--;
  if (currentPos.value < 0) {
    currentPos.value = maxPos.value - 1;
  }
}

function onNextClick() {
  currentPos.value++;
  if (currentPos.value >= maxPos.value) {
    currentPos.value = 0;
  }
}

function onModeChange(info: InputValidInfo<number>) {
  if (info.isok) {
    currentMode.value = info.final as keyof typeof modes;
  }
}
</script>

<style>
#mcmodder-text-area .mcmodder-text-stats {
  display: flex;
  align-items: center;
  gap: 0.3em;
  margin-bottom: 0.2em;
  overflow-x: auto;
}

#mcmodder-text-area .mcmodder-text-stats .stats-num {
  display: flex;
  align-items: center;
  overflow-x: auto;
  padding: 4px;
}

#mcmodder-text-area .mcmodder-text-stats .stats-num > span {
  font-size: 14px;
  background-color: var(--mcmodder-color-background);
  margin-right: 0.5em;
  text-wrap: nowrap;
}

#mcmodder-text-area .mcmodder-text-stats .stats-opt {
  margin-left: auto;
  margin-right: 0;
  display: flex;
  align-items: center;
  gap: 0.2em;
  font-size: 14px;
  /* 皮肤层（mcmodderUI.css 后注入）会给整个控件簇加内边距与阴影；这里给 4px
     对称内边距，让子元素的 hover 底色与阴影不被 overflow-x 裁掉 */
  padding: 4px;
  background: transparent;
  box-shadow: none;
  border-radius: 0;
}

#mcmodder-text-area .mcmodder-text-stats .stats-opt > * {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  height: 26px;
  padding: 0 6px;
  border-radius: var(--mcmodder-matrix-radius-sm);
  line-height: 1;
  text-align: center;
  color: var(--mcmodder-color-text);
}

#mcmodder-text-area .mcmodder-text-stats .stats-opt > .stats-opt-nav {
  /* 固定最小宽度 + 等宽数字：翻页时「1 / 1 → 10 / 12」不会推动左右控件 */
  min-width: 4.5em;
  font-variant-numeric: tabular-nums;
  color: var(--mcmodder-quiet-text-secondary);
}

#mcmodder-text-area .mcmodder-text-stats .stats-opt > a {
  -webkit-user-select: none;
  user-select: none;
  cursor: var(--mcmodder-cursor-hand);
}

#mcmodder-text-area .mcmodder-text-stats .stats-opt > a:hover {
  background-color: var(--mcmodder-quiet-surface-sunken);
}

#mcmodder-text-area .mcmodder-text-stats .stats-opt > a.prev,
#mcmodder-text-area .mcmodder-text-stats .stats-opt > a.next {
  width: 24px;
  padding: 0;
}

#mcmodder-text-area .mcmodder-text-stats .stats-opt > a.toggle {
  margin-left: 0.3em;
  padding: 0 8px;
  color: var(--mcmodder-quiet-text-secondary);
}

#mcmodder-text-area .mcmodder-text-stats .stats-opt > a.toggle:hover {
  color: var(--mcmodder-color-text);
}

#mcmodder-text-area .mcmodder-text-stats .stats-opt > .mcmodder-dropdown-container {
  display: flex;
  align-items: center;
  margin: 0;
  padding: 0;
}

#mcmodder-text-area
  .mcmodder-text-stats
  .stats-opt
  > .mcmodder-dropdown-container
  > .mcmodder-dropdown-button {
  /* 7.5em 容得下四字模式名 + 箭头；16px 的 .btn 字号会压掉一个字，这里统一回 14px */
  width: 7.5em;
  min-width: 7.5em;
  height: 100%;
  padding: 0 1.8em 0 0.6em;
  box-sizing: border-box;
  font-size: 14px;
  line-height: 1;
}
</style>
