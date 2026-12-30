<template>
  <span class="mcmodder-keybind-wrap">
    <input
      ref="inputRef"
      readonly
      class="form-control mcmodder-keybind-input"
      :aria-label="title"
      :placeholder="recording ? '请按下快捷键（Esc 取消）' : '未指定'"
      :value="content"
      @focus="onFocus"
      @keydown="onKeydown"
      @keyup="onKeyup"
      @blur="onBlur"
    />
    <button
      type="button"
      class="mcmodder-keybind-clear"
      :disabled="!hasValue"
      :aria-label="`清除${title}快捷键`"
      @click="onClear"
    >
      清除
    </button>
  </span>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, useTemplateRef } from "vue";
import { useInputBase } from "../../composables/useInputBase";
import { Utils } from "../../../Utils";
import type { InputProps } from "../../../types/props";

const MODIFIER_KEYS = ["Control", "Shift", "Alt", "Meta"] as const;

const props = defineProps<InputProps<Key>>();

const inputRef = useTemplateRef("inputRef");
const valueRef = shallowRef(props.value);

const { getInstance, getValue, setCurrentValue, setDisplayValue } = useInputBase({
  inputRef,
  value: () => props.value,
  validate,
  getDOMValue,
  setDOMValue,
  onSuccessfulChange: props.onSuccessfulChange,
});

/**
 * 按键值没有自由文本：`<input>` 上的 `value` 只是由 `valueRef` 反向渲染出的展示文案，
 * 真正的值只存在于 `valueRef`。因此取值 / 回填都必须落到它上面——
 * 若沿用底座缺省实现（读底座内部的值），`setCurrentValue` 校验并提交的会是修改前的旧值，
 * 按键修改永远写不进配置。
 */
function getDOMValue() {
  return valueRef.value;
}

function setDOMValue(value: Key) {
  // 正在按键录制时不打断当前屏幕提示，只更新备用还原值，待取消或失焦时生效
  backupValue = value;
  if (!recording.value) {
    valueRef.value = value;
  }
}

const recording = ref(false);
const previewKey = shallowRef<Key | null>(null);
let backupValue: Key = props.value;
let pendingCommit: Key | null = null;

const hasValue = computed(() => Boolean(valueRef.value?.key || valueRef.value?.keyCode));

function snapshotKeyFromEvent(e: KeyboardEvent): Key {
  const key: Key = {};
  if (e.ctrlKey) key.ctrlKey = true;
  if (e.shiftKey) key.shiftKey = true;
  if (e.altKey) key.altKey = true;
  if (e.metaKey) key.metaKey = true;
  key.key = e.key;
  if (e.keyCode) key.keyCode = e.keyCode;
  return key;
}

function snapshotModifiersFromEvent(e: KeyboardEvent): Key | null {
  if (!e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey) return null;
  const key: Key = {};
  if (e.ctrlKey) key.ctrlKey = true;
  if (e.shiftKey) key.shiftKey = true;
  if (e.altKey) key.altKey = true;
  if (e.metaKey) key.metaKey = true;
  return key;
}

function commitKey(next: Key) {
  recording.value = false;
  previewKey.value = null;
  pendingCommit = null;
  valueRef.value = next;
  setCurrentValue(next);
}

function onFocus() {
  backupValue = valueRef.value;
  previewKey.value = null;
  pendingCommit = null;
  recording.value = true;
}

function onKeydown(e: KeyboardEvent) {
  if (!recording.value) return;
  if (e.isComposing || e.key === "Process" || e.keyCode === 229) return;
  // 放行纯 Tab / Shift+Tab，避免键盘焦点死锁
  if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {
    return;
  }
  e.preventDefault();
  e.stopPropagation();

  if (e.key === "Escape") {
    recording.value = false;
    previewKey.value = null;
    pendingCommit = null;
    valueRef.value = backupValue;
    inputRef.value?.blur();
    return;
  }

  if (MODIFIER_KEYS.includes(e.key as (typeof MODIFIER_KEYS)[number])) {
    if (!pendingCommit) {
      previewKey.value = snapshotKeyFromEvent(e);
    }
    return;
  }

  const next = snapshotKeyFromEvent(e);
  previewKey.value = next;
  pendingCommit = next;
  if (e.metaKey) {
    commitKey(next);
    inputRef.value?.blur();
  }
}

function onKeyup(e: KeyboardEvent) {
  if (!recording.value) return;
  e.preventDefault();
  if (pendingCommit) {
    const next = pendingCommit;
    commitKey(next);
    inputRef.value?.blur();
    return;
  }
  previewKey.value = snapshotModifiersFromEvent(e);
}

function onBlur() {
  if (recording.value) {
    recording.value = false;
    previewKey.value = null;
    pendingCommit = null;
    valueRef.value = backupValue;
  }
}

function onClear() {
  recording.value = false;
  previewKey.value = null;
  pendingCommit = null;
  if (!hasValue.value) return;
  commitKey({});
}

const content = computed(() => {
  if (recording.value) {
    return previewKey.value ? Utils.keyToString(previewKey.value) : "";
  }
  return Utils.keyToString(valueRef.value);
});

function validate(newValue: Key) {
  return {
    isok: true,
    final: newValue,
  };
}

defineExpose<InputControlRef<Key>>({
  getInstance,
  getValue,
  setCurrentValue,
  setDisplayValue,
});
</script>

<style scoped>
.mcmodder-keybind-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.mcmodder-keybind-input {
  width: 240px;
  display: inline-block;
  text-align: center;
}

/* [readonly] 仅用于禁止自由打字，不代表禁用：恢复普通输入面底色，避免日间呈禁用灰 */
.mcmodder-keybind-input[readonly] {
  background-color: var(--mcmodder-quiet-surface);
  cursor: pointer;
}

.mcmodder-keybind-clear {
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  background: transparent;
  color: var(--mcmodder-color-text);
  font-size: 12px;
  line-height: 28px;
  cursor: pointer;
}

.mcmodder-keybind-clear:hover:not(:disabled) {
  background-color: var(--mcmodder-quiet-surface-sunken);
}

.mcmodder-keybind-clear:disabled {
  opacity: 0.45;
  cursor: default;
}

.mcmodder-keybind-clear:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--mcmodder-quiet-focus);
}
</style>
