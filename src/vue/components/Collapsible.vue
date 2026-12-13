<template>
  <div class="mcmodder-collapsible-container" :class="{ expanded: classExpanded }">
    <div
      type="button"
      class="mcmodder-collapsible-header"
      :aria-expanded="classExpanded"
      @click="onCollapsibleClick"
    >
      <slot name="header" />
    </div>
    <div
      class="mcmodder-collapsible-content mcmodder-interpolate-container"
      :class="{ collapsed: !classExpanded }"
    >
      <div class="mcmodder-collapsible-content-inner">
        <slot name="content" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";

interface Props {
  onClick?: (e: PointerEvent) => void;
}

const props = defineProps<Props>();

const classExpanded = ref(false);

function onCollapsibleClick(e: PointerEvent) {
  classExpanded.value = !classExpanded.value;
  props.onClick?.(e);
}
</script>

<style>
/* quiet（2026-12-13）：资源管理里的折叠条原来用主题色边框 + 渐变头，
   是全页最响的一块；改成「发丝线 + 面」的同一套语言。 */
.mcmodder-collapsible-container {
  border: 1px solid var(--mcmodder-color-background-dark2);
  border-radius: 8px;
  margin: 6px 0;
}

.mcmodder-collapsible-header {
  position: relative;
  padding: 10px 12px;
  border-radius: 8px;
  color: var(--mcmodder-color-text);
  background-image: none;
  font-size: 14px;
  cursor: var(--mcmodder-cursor-hand);
  -webkit-user-select: none;
  user-select: none;
}

.mcmodder-collapsible-container.expanded .mcmodder-collapsible-header {
  border-radius: 8px 8px 0 0;
}

.mcmodder-collapsible-header::after {
  position: absolute;
  content: "\f0d7";
  font-family: "FontAwesome";
  right: var(--mcmodder-width-padding-2);
  transition: transform 0.3s;
  z-index: 1;
  top: 50%;
  transform: translateY(-50%);
  transform-origin: center;
  pointer-events: none;
}

.mcmodder-collapsible-container.expanded .mcmodder-collapsible-header::after {
  transform: translateY(-50%) rotate(-180deg);
}

.mcmodder-collapsible-header:hover {
  background-image: none;
  background-color: var(--mcmodder-color-background-dark1);
}

.mcmodder-collapsible-content-inner {
  padding: 12px;
  border-top: 1px solid var(--mcmodder-color-background-dark2);
}
</style>
