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
/* Matrix：折叠态零横线，展开态亮起表头带 + 2px 状态竖条 + 静音底线收尾（与设置分节同款） */
.mcmodder-collapsible-container {
  border: 0;
  border-radius: var(--mcmodder-matrix-radius-md);
  margin: 0;
  transition:
    border-color 0.18s ease,
    padding-bottom 0.18s ease,
    margin-bottom 0.18s ease;
}

.mcmodder-collapsible-container.expanded:not(:last-child) {
  border-bottom: 1px solid var(--mcmodder-matrix-line-muted);
  padding-bottom: 8px;
  margin-bottom: 8px;
}

.mcmodder-collapsible-header {
  position: relative;
  padding: 10px 12px;
  border-radius: var(--mcmodder-matrix-radius-sm);
  color: var(--mcmodder-color-text);
  background-image: none;
  font-size: 14px;
  cursor: var(--mcmodder-cursor-hand);
  -webkit-user-select: none;
  user-select: none;
  transition:
    background-color 0.18s ease,
    box-shadow 0.18s ease,
    padding-left 0.18s ease;
}

.mcmodder-collapsible-container.expanded > .mcmodder-collapsible-header {
  border-radius: var(--mcmodder-matrix-radius-sm);
  background-color: var(--mcmodder-matrix-surface-head);
  box-shadow: inset 2px 0 0 var(--mcmodder-quiet-state);
  padding-left: 14px;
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
  background-color: var(--mcmodder-matrix-surface-hover);
}

.mcmodder-collapsible-container.expanded > .mcmodder-collapsible-header:hover {
  background-color: color-mix(in srgb, var(--mcmodder-color-text) 8%, transparent);
}

.mcmodder-collapsible-content-inner {
  padding: 12px;
}
</style>
