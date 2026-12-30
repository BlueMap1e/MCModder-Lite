<template>
  <div ref="container" class="mcmodder-themepack">
    <button
      v-for="p in THEME_PRESETS"
      :key="p.id"
      type="button"
      class="mcmodder-themepack-card"
      :class="{ 'is-active': activeId === p.id }"
      :title="`${p.name}（${p.colors[0]} / ${p.colors[1]}）`"
      @click="pick(p)"
    >
      <span class="mcmodder-themepack-chip" :style="{ background: chip(p.colors) }" />
      <span class="mcmodder-themepack-name">{{ p.name }}</span>
    </button>
    <!-- 自定义：只负责展开细调模式（开放主/副配色取色器），不改颜色 -->
    <button
      type="button"
      class="mcmodder-themepack-card"
      :class="{ 'is-active': activeId === 'custom' }"
      title="自定义（开放主配色 / 副配色细调）"
      @click="pickCustom"
    >
      <span class="mcmodder-themepack-chip" :style="{ background: chip(currentColors) }" />
      <span class="mcmodder-themepack-name mcmodder-themepack-name-custom">
        <svg
          class="mcmodder-themepack-custom-icon"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M2 4h3M8 4h6M5 2.5v3M2 8h7M12 8h2M9 6.5v3M2 12h4M9 12h5M6 10.5v3" />
        </svg>
        自定义
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useInputBase } from "../../composables/useInputBase";
import { THEME_PRESETS, matchThemePreset, type ThemePreset } from "../../../config/themePresets";
import type { InputProps } from "../../../types/props";
import type { ConfigRepository } from "../../../config/ConfigRepository";

interface Props extends InputProps<string> {
  configs: ConfigRepository;
}

const props = defineProps<Props>();

const inputRef = useTemplateRef("container");

const { onChange, getValue, setCurrentValue, setDisplayValue } = useInputBase({
  inputRef,
  value: () => props.value,
  getDOMValue,
  setDOMValue,
  onSuccessfulChange: props.onSuccessfulChange,
});

/** 当前生效的主/副配色（跟随任何来源的变更，实时渲染「自定义」卡片上的预览条） */
const currentColors = computed(() => [
  props.configs.getSettings("themeColor1") ?? "#3b82f6",
  props.configs.getSettings("themeColor2") ?? "#1e40af",
]);

/** 高亮：优先看存储值（「自定义」是显式选择的模式，手调颜色时保持高亮）；
 *  未存 custom 时按当前颜色反查预设（颜色是唯一事实源），匹配不上回落到存储值 */
const activeId = computed(() => {
  if (props.value === "custom") return "custom";
  return (
    matchThemePreset(currentColors.value[0], currentColors.value[1])?.id ??
    (THEME_PRESETS.some((p) => p.id === props.value) ? props.value : "graphite")
  );
});

function chip(colors: readonly string[]) {
  return `linear-gradient(90deg, ${colors[0]} 0%, ${colors[0]} 45%, ${colors[1]} 55%, ${colors[1]} 100%)`;
}

/** 点击样式包：一次性写入主/副配色（提交后收起自定义细调），并记录包 id */
function pick(p: ThemePreset) {
  props.configs.setSettings("themeColor1", p.colors[0]);
  props.configs.setSettings("themeColor2", p.colors[1]);
  if (props.configs.getSettings("themeCustomColors")) {
    props.configs.setSettings("themeCustomColors", false);
  }
  setDOMValue(p.id);
  onChange();
}

/** 点击自定义：切换细调模式（展开 ⇄ 收起），不改颜色。
 *  切换依据是存储位本身（themeCustomColors），而非高亮态——收起后卡片仍高亮
 *  （表示当前处于自定义配色），此时再点应重新展开。
 *  展开时主/副配色取色器可见（持久化，下次进入保持）；收起时颜色保持不变 */
function pickCustom() {
  const expand = !props.configs.getSettings("themeCustomColors");
  props.configs.setSettings("themeCustomColors", expand);
  setDOMValue("custom");
  onChange();
}

function getDOMValue() {
  return inputRef.value!.getAttribute("data-value") ?? "";
}

function setDOMValue(value: string) {
  inputRef.value!.setAttribute("data-value", value);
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
.mcmodder-themepack {
  display: inline-flex;
  align-items: stretch;
  flex-wrap: wrap;
  gap: 8px;
}

/* quiet（2026-12-13）：卡片 = 发丝线 + 内容，不再填深灰面。日间 6 块 #cccccc 比
   分节面（#f2f2f2）深两档，读成「压下去的一排槽」，还压过卡片自己的渐变条；
   夜间那张面又比分节亮，方向一正一反。改成透明 + 发丝线后，两种模式都是
   「内容浮在面上」，hover 才给一档底面。
   选中 = 加深一档的主题色（日间 #0c61e9 / 夜间 #8ab5f9）：primary 在日间是浅色
   调 #9ec1fa，对卡片面只有 1.14:1，等于看不见（2026-12-13 实测）。 */
.mcmodder-themepack-card {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  background: transparent;
  cursor: pointer;
  color: var(--mcmodder-color-text-dark1);
}

.mcmodder-themepack-card:hover {
  background: var(--mcmodder-color-background);
}

.mcmodder-themepack-card:focus {
  outline: none;
}

.mcmodder-themepack-card.is-active {
  border-color: var(--mcmodder-color-primary-dark2);
  box-shadow: 0 0 0 1px var(--mcmodder-color-primary-dark2);
}

/* 键盘焦点在本语言里是中性内环；放在选中规则之后，两者同时生效时焦点仍然可见 */
.mcmodder-themepack-card:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mcmodder-color-text);
}

.mcmodder-themepack-chip {
  width: 72px;
  height: 18px;
  border-radius: var(--mcmodder-matrix-radius-sm);
}

.mcmodder-themepack-name {
  font-size: 12px;
  line-height: 1.2;
}

.mcmodder-themepack-name-custom {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.mcmodder-themepack-custom-icon {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
}
</style>
