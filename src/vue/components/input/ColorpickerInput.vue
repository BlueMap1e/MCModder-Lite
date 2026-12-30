<template>
  <div class="mcmodder-colorpicker">
    <!-- 预设色块：按组合分组（每组两色是配套设计的），全部经过亮/夜两底对比度筛查 -->
    <div class="mcmodder-colorpicker-swatches">
      <span
        v-for="group in PRESET_GROUPS"
        :key="group.name"
        class="mcmodder-colorpicker-group"
        :title="group.name"
      >
        <button
          v-for="preset in group.colors"
          :key="preset"
          type="button"
          class="mcmodder-colorpicker-swatch"
          :class="{ 'is-active': preset === activeColor }"
          :style="{ background: preset }"
          :title="`${group.name} ${preset}`"
          :aria-label="`${group.name} ${preset}`"
          @click="pick(preset)"
        />
      </span>
      <!-- 原生取色器兜底：完全自定义时使用。做成文字标签以免被误认为预设色块 -->
      <label
        class="mcmodder-colorpicker-custom"
        :class="{ 'is-active': !isPresetColor }"
        :title="title + '（自定义颜色）'"
      >
        自定义
        <input
          ref="inputRef"
          type="color"
          class="mcmodder-colorpicker-native"
          :aria-label="title"
          @change="handleNativeChange"
        />
      </label>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef } from "vue";
import { useInputBase } from "../../composables/useInputBase";
import { THEME_PRESETS } from "../../../config/themePresets";
import type { InputProps } from "../../../types/props";

const props = defineProps<InputProps<string>>();

const inputRef = useTemplateRef("inputRef");

const { onChange, getValue, setCurrentValue, setDisplayValue } = useInputBase({
  inputRef,
  value: () => props.value,
  getDOMValue,
  setDOMValue,
  onSuccessfulChange: props.onSuccessfulChange,
});

/** 当前生效的颜色（用于高亮预设色块；跟随任何来源的变更） */
const activeColor = ref(props.value);

/**
 * 预设色板：与「主题样式包」（themePresets.ts）共用同一张表。
 * 选色原则：中性、低冲击、亮/夜两底皆可用。每组两色是**配套设计**
 * （同色系深浅档），也允许跨组自由组合，但双色相混搭会重新引入视觉冲突。
 */
const PRESET_GROUPS: { name: string; colors: string[] }[] = THEME_PRESETS.map((p) => ({
  name: p.name,
  colors: [...p.colors],
}));

const PRESET_COLORS = new Set(PRESET_GROUPS.flatMap((g) => g.colors));

const isPresetColor = computed(() => PRESET_COLORS.has(activeColor.value));

function getDOMValue() {
  return inputRef.value!.value;
}

function setDOMValue(value: string) {
  inputRef.value!.value = value;
  activeColor.value = value;
}

/** 点击预设色块：写回原生 input，走与手动取色完全相同的提交链路 */
function pick(color: string) {
  setDOMValue(color);
  onChange();
  activeColor.value = color;
}

function handleNativeChange() {
  onChange();
  activeColor.value = getDOMValue();
}

function getInstance() {
  return inputRef.value!;
}

defineExpose<InputControlRef<string>>({
  getInstance,
  getValue,
  setCurrentValue,
  setDisplayValue,
});
</script>

<style>
.mcmodder-colorpicker-swatches {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 14px;
}
.mcmodder-colorpicker-group {
  display: inline-flex;
  gap: 4px;
}
.mcmodder-colorpicker-swatch {
  width: 22px;
  height: 22px;
  border-radius: var(--mcmodder-matrix-radius-sm);
  border: 1px solid var(--mcmodder-color-background);
  cursor: pointer;
  padding: 0;
}
/* 状态分两档：hover = 中性外环（不改色块本身，色块是内容），选中 = 主题色环。
   选中用 primary-dark2：primary 在日间是浅色调 #9ec1fa，对分节面只有 1.62:1。 */
.mcmodder-colorpicker-swatch:hover {
  box-shadow: 0 0 0 2px var(--mcmodder-color-background-dark3);
}
.mcmodder-colorpicker-swatch:focus {
  outline: none;
}
.mcmodder-colorpicker-swatch.is-active {
  outline: 2px solid var(--mcmodder-color-primary-dark2);
  outline-offset: 1px;
}
/* 键盘焦点覆盖选中环（同一 offset），保证「焦点在哪」永远答得出来 */
.mcmodder-colorpicker-swatch:focus-visible {
  outline: 2px solid var(--mcmodder-color-text);
  outline-offset: 1px;
}
/* 「自定义」= 页面按钮语言（30px / 6px / 12px / 发丝线），不再是一颗自成一体的 chip；
   键盘焦点只能由 :focus-within 表达——原生 input 铺满且 opacity 0，它自己的焦点环不可见 */
.mcmodder-colorpicker-custom {
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--mcmodder-color-background-dark2);
  border-radius: var(--mcmodder-matrix-radius-sm);
  background: transparent;
  color: var(--mcmodder-color-text);
  font-size: 12px;
  cursor: pointer;
  user-select: none;
  position: relative;
}
.mcmodder-colorpicker-custom:hover {
  background: var(--mcmodder-color-background);
}
.mcmodder-colorpicker-custom.is-active {
  outline: 2px solid var(--mcmodder-color-primary-dark2);
  outline-offset: 1px;
}
.mcmodder-colorpicker-custom:focus-within {
  outline: 2px solid var(--mcmodder-color-text);
  outline-offset: 1px;
}
/* 原生 input 藏进标签里（点击标签即触发），DOM 上保留以承接取值链路 */
.mcmodder-colorpicker-native {
  position: absolute;
  inset: 0;
  opacity: 0;
  width: 100%;
  height: 100%;
  cursor: pointer;
  border: none;
  padding: 0;
}
</style>
