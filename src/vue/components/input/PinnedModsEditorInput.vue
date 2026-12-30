<template>
  <div class="mcmodder-pinned-editor mcmodder-quiet">
    <p v-if="ids.length === 0" class="mcmodder-pinned-editor-empty mcmodder-quiet-empty">
      暂无置顶。可在主页「最近浏览」的卡片右上角置顶，或在下方输入模组 ID 添加。
    </p>
    <div v-else class="mcmodder-pinned-editor-rows">
      <div v-for="(modId, i) in ids" :key="modId" class="mcmodder-pinned-editor-row">
        <span class="mcmodder-pinned-editor-name" :title="String(modId)">
          {{ displayName(modId) }}
        </span>
        <span class="mcmodder-pinned-editor-id">{{ modId }}</span>
        <button
          type="button"
          class="mcmodder-pinned-editor-btn"
          title="上移"
          :disabled="i === 0"
          @click="move(i, -1)"
        >
          ↑
        </button>
        <button
          type="button"
          class="mcmodder-pinned-editor-btn"
          title="下移"
          :disabled="i === ids.length - 1"
          @click="move(i, 1)"
        >
          ↓
        </button>
        <button
          type="button"
          class="mcmodder-pinned-editor-btn mcmodder-pinned-editor-remove"
          title="删除"
          @click="remove(i)"
        >
          ✕
        </button>
      </div>
    </div>
    <div class="mcmodder-pinned-editor-add">
      <input
        v-model="addIdText"
        type="text"
        class="mcmodder-pinned-editor-addinput"
        placeholder="模组 ID（网址 /class/ID.html 中的数字）"
        @keydown.enter="add"
      />
      <button type="button" class="mcmodder-pinned-editor-addbtn" @click="add">添加</button>
    </div>
    <p v-if="hint" class="mcmodder-pinned-editor-hint">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { isPinned, parsePinnedIds, togglePinnedId } from "../../../init/pinnedMods";
import type { ConfigRepository } from "../../../config/ConfigRepository";
import type { Mcmodder } from "../../../Mcmodder";
import type { InputProps } from "../../../types/props";

const props = defineProps<
  InputProps<string> & {
    id: string;
    configs: ConfigRepository;
    parent: Mcmodder;
  }
>();

const ids = ref<number[]>(parsePinnedIds(props.value));
const names = ref<Record<number, { name?: string; loading?: boolean }>>({});
const addIdText = ref("");
const hint = ref("");
const inflight = new Set<number>();

onMounted(() => {
  for (const id of ids.value) void resolveName(id);
});

watch(
  () => props.value,
  (v) => {
    const next = parsePinnedIds(v);
    if (next.length === ids.value.length && next.every((id, idx) => id === ids.value[idx])) {
      return;
    }
    ids.value = next;
    for (const id of next) void resolveName(id);
  },
);

function displayName(id: number) {
  const entry = names.value[id];
  if (entry?.loading) return "解析中…";
  if (entry?.name) return entry.name;
  const snap = props.configs.getAllClass(id);
  return snap?.name || `模组 ${id}`;
}

/** 名称缺失时按需解析：优先 classData 快照，缺失则走 createRequest 抓取模组页并回填
 *  快照（主页卡片由此获得封面）。选择器与 Utils.parseClassDocument 同源；此处不经
 *  jQuery——center 域不保证宿主 jQuery 存在，用 DOMParser + 原生查询等效替代。 */
async function resolveName(id: number) {
  if (names.value[id]?.name || names.value[id]?.loading || inflight.has(id)) return;
  const snap = props.configs.getAllClass(id);
  if (snap?.name) {
    names.value = { ...names.value, [id]: { name: snap.name } };
    return;
  }
  names.value = { ...names.value, [id]: { loading: true } };
  inflight.add(id);
  try {
    const resp = await props.parent.web.createRequest(
      { url: `${props.parent.hostname}/class/${id}.html`, method: "GET" },
      "置顶模组名称解析",
    );
    const doc = new DOMParser().parseFromString(resp.responseText ?? "", "text/html");
    const classData = {
      id,
      name: doc.querySelector(".class-title h3")?.textContent?.trim() || String(id),
      englishName: doc.querySelector(".class-title h4")?.textContent?.trim() ?? "",
      abbr: (doc.querySelector(".class-title .short-name")?.textContent?.trim() ?? "").slice(1, -1),
      cover: doc.querySelector(".class-cover-image img")?.getAttribute("src") ?? undefined,
    };
    props.configs.setAllClass(classData, id);
    names.value = { ...names.value, [id]: { name: classData.name } };
  } catch {
    names.value = { ...names.value, [id]: { name: String(id) } };
  } finally {
    inflight.delete(id);
  }
}

function commit(next: number[]) {
  ids.value = next;
  props.onSuccessfulChange?.({ isok: true, final: next.join(",") });
  for (const id of next) void resolveName(id);
}

function add() {
  const id = Number(addIdText.value.trim());
  hint.value = "";
  if (!Number.isInteger(id) || id <= 0) {
    hint.value = "请输入有效的模组 ID（正整数）。";
    return;
  }
  if (isPinned(ids.value, id)) {
    hint.value = "该模组已在置顶列表中。";
    return;
  }
  commit(togglePinnedId(ids.value, id));
  addIdText.value = "";
}

function remove(i: number) {
  hint.value = "";
  commit(ids.value.filter((_, idx) => idx !== i));
}

function move(i: number, dir: -1 | 1) {
  const j = i + dir;
  if (j < 0 || j >= ids.value.length) return;
  hint.value = "";
  const next = [...ids.value];
  [next[i], next[j]] = [next[j], next[i]];
  commit(next);
}
</script>

<style scoped>
/* 编辑器是 setting-item 的第二个 flex 子项：占满标签列之后的整条控件列，
   列表 / 输入框 / 提示共享同一左缘；行内用 name(flex) + id(定宽右对齐) + 三钮 */
.mcmodder-pinned-editor {
  flex: 1 1 0%;
  min-width: 0;
  font-size: 13px;
  text-align: left;
}
.mcmodder-pinned-editor-empty {
  margin: 0;
}
.mcmodder-pinned-editor-rows {
  width: 100%;
  margin-bottom: 8px;
}
.mcmodder-pinned-editor-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 3px 0;
  border-bottom: 1px solid var(--mcmodder-quiet-line);
}
.mcmodder-pinned-editor-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--mcmodder-color-text);
}
.mcmodder-pinned-editor-id {
  flex: 0 0 auto;
  min-width: 3.5ch;
  color: var(--mcmodder-quiet-text-secondary);
  font-size: 12px;
  text-align: right;
}
.mcmodder-pinned-editor-btn {
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  background: transparent;
  color: var(--mcmodder-color-text-dark1);
  font-size: 12px;
  line-height: 22px;
  text-align: center;
  cursor: pointer;
}
.mcmodder-pinned-editor-btn:focus {
  outline: none;
}
.mcmodder-pinned-editor-btn:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mcmodder-quiet-focus);
}
.mcmodder-pinned-editor-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.mcmodder-pinned-editor-btn:not(:disabled):hover {
  background-color: var(--mcmodder-quiet-surface-sunken);
}
.mcmodder-pinned-editor-remove:not(:disabled):hover {
  border-color: var(--mcmodder-color-danger);
  color: var(--mcmodder-color-danger);
}
.mcmodder-pinned-editor-add {
  display: flex;
  gap: 6px;
  width: 100%;
  margin-top: 8px;
}
.mcmodder-pinned-editor-addinput {
  flex: 1 1 auto;
  min-width: 0;
  height: 30px;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  background: var(--mcmodder-quiet-surface);
  color: var(--mcmodder-color-text);
  font-size: 12px;
  padding: 0 8px;
}
.mcmodder-pinned-editor-addinput:focus {
  outline: none;
  border-color: var(--mcmodder-color-text-dark1);
}
.mcmodder-pinned-editor-addbtn {
  flex: 0 0 auto;
  height: 30px;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  background: transparent;
  color: var(--mcmodder-color-text);
  font-size: 12px;
  line-height: 28px;
  padding: 0 12px;
  cursor: pointer;
}
.mcmodder-pinned-editor-addbtn:hover {
  background-color: var(--mcmodder-quiet-surface-sunken);
}
.mcmodder-pinned-editor-addbtn:focus {
  outline: none;
}
.mcmodder-pinned-editor-addbtn:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mcmodder-quiet-focus);
}
.mcmodder-pinned-editor-hint {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--mcmodder-quiet-text-secondary);
}
</style>
