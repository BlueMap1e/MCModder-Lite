<template>
  <div class="center-block-settings">
    <div ref="settingsContentRef" class="center-block-settings-content">
      <!-- 顶部工具栏：标题 + 搜索 + 全部展开 + 导入导出，sticky 在站点顶栏之下。
           滚动到任何位置都能搜；状态/提示行随之滚走（低频信息不占常驻高度）。 -->
      <div ref="toolbarRef" class="center-setting-toolbar" :class="{ 'is-stuck': isToolbarStuck }">
        <div class="center-setting-head-row">
          <div class="center-block-head">
            <span class="mcmodder-title-new">MCModder-Lite 设置</span>
            <span class="text">版本 v{{ Values.mcmodderVersion }}</span>
          </div>
          <button
            v-show="!isSearching"
            type="button"
            class="btn btn-sm btn-default mcmodder-setting-foldall"
            @click="toggleAllSections"
          >
            {{ allSectionsExpanded ? "全部收起" : "全部展开" }}
          </button>
          <button type="button" class="btn btn-sm btn-default" @click="onExportSettings">
            导出设置
          </button>
          <button type="button" class="btn btn-sm btn-default" @click="onPickSettingsFile">
            导入设置
          </button>
        </div>
        <div class="center-setting-port-row">
          <input
            ref="searchInputRef"
            class="form-control center-setting-search-input"
            placeholder="搜索配置项.."
            @input="onSearchInput"
          />
          <span
            v-if="portStatus"
            class="center-setting-port-status"
            :class="{ danger: portStatusIsError }"
          >
            {{ portStatus }}
          </span>
          <template v-if="pendingImport">
            <span class="center-setting-port-confirm">
              将覆盖 {{ pendingImport.applied }} 项设置（忽略
              {{ pendingImport.skippedUnknown }} 个未知键）：
            </span>
            <button type="button" class="btn btn-sm btn-danger" @click="applyPendingImport">
              确认导入
            </button>
            <button type="button" class="btn btn-sm btn-default" @click="cancelPendingImport">
              取消
            </button>
          </template>
          <span class="center-setting-apply-hint">提示：多数设置修改后需刷新页面才会生效。</span>
          <input
            ref="settingsFileInputRef"
            type="file"
            accept=".json,application/json"
            class="center-setting-port-file"
            @change="onSettingsFileChange"
          />
        </div>
      </div>

      <p
        class="center-setting-search-empty text-muted mcmodder-interpolate-container"
        :class="{ collapsed: !(isSearching && !hasVisibleSetting) }"
      >
        <span>没有找到与“{{ searchText.trim() }}”相关的配置项...</span>
      </p>

      <div
        v-for="category in settings"
        :key="category.id"
        class="center-block-category-container mcmodder-interpolate-container"
        :class="{ collapsed: !hasVisibleSettingInCategory(category) }"
        :data-category="category.id"
      >
        <div class="center-block-category">
          <div class="center-block-category-label" v-text="category.label" />
          <div
            v-for="section in category.sections"
            :key="section.id"
            class="center-block-section-container center-content mcmodder-interpolate-container"
            :class="{
              collapsed: !hasVisibleSettingInSection(section),
              folded: isSectionFolded(section),
            }"
            :data-section="section.id"
          >
            <div class="center-block-section">
              <button
                type="button"
                class="center-block-section-label"
                :title="isSearching ? undefined : '点击展开 / 收起本节'"
                :aria-expanded="!isSectionFolded(section)"
                :aria-controls="`settings-section-${section.id}`"
                :disabled="isSearching"
                @click="toggleSection(section)"
              >
                {{ section.label
                }}<span class="center-block-section-count">（{{ visibleCount(section) }}）</span>
              </button>
              <div :id="`settings-section-${section.id}`" class="center-block-section-body">
                <template v-for="key in section.settings" :key="key.id">
                  <div
                    class="center-block-setting-container mcmodder-interpolate-container"
                    :class="{ collapsed: !isSettingVisible(key.id) }"
                  >
                    <ConfigInteractor
                      :id="key.id"
                      :cfgutils="cfgutils"
                      :configs="configs"
                      :parent="parent"
                      :matched-ranges="matchedRanges.get(key.id)"
                    >
                    </ConfigInteractor>
                  </div>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="center-block-head">
        <span class="mcmodder-title-new">资源管理</span>
      </div>

      <div class="center-content mcmodder-storage">
        <ul>
          <li v-for="cfgProps in configResourceInteractorProps" :key="cfgProps.id">
            <ConfigResourceInteractor v-bind="cfgProps" />
          </li>
          <li v-for="cfgProps in configResourceFileListInteractorProps" :key="cfgProps.id">
            <ConfigResourceFileListInteractor v-bind="cfgProps" />
          </li>
        </ul>
      </div>
    </div>
    <div class="center-block-settings-sidebar">
      <div class="mcmodder-menutree">
        <ul class="mcmodder-menutree-category">
          <li
            v-for="category in settings"
            :key="category.id"
            class="mcmodder-interpolate-container"
            :class="{ collapsed: !hasVisibleSettingInCategory(category) }"
          >
            <div>
              <button
                type="button"
                class="mcmodder-menutree-link mcmodder-menutree-link-category"
                @click="goto('category', category.id)"
                v-text="category.label"
              ></button>
              <ul class="mcmodder-menutree-section">
                <li
                  v-for="section in category.sections"
                  :key="section.id"
                  class="mcmodder-interpolate-container"
                  :class="{ collapsed: !hasVisibleSettingInSection(section) }"
                >
                  <button
                    type="button"
                    class="mcmodder-menutree-link mcmodder-menutree-link-section"
                    :class="{ active: activeSectionId === section.id }"
                    :aria-current="activeSectionId === section.id ? 'true' : undefined"
                    @click="goto('section', section.id)"
                    v-text="section.label"
                  ></button>
                </li>
              </ul>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";
import type { Mcmodder } from "../../Mcmodder";
import { Values } from "../../Values";
import { TableUtils } from "../../table/Table.ts";
import ConfigInteractor from "./config/ConfigInteractor.vue";
import ConfigResourceInteractor from "./config/ConfigResourceInteractor.vue";
import ConfigResourceFileListInteractor from "./config/ConfigResourceFileListInteractor.vue";
import type { ConfigMatchRanges } from "../../types/props";
import type {
  ConfigResourceFileListInteractorProps,
  ConfigResourceInteractorProps,
} from "../../types/props";
import { settings } from "../../loader/ConfigLoader.ts";
import { Utils } from "../../Utils";
import {
  buildSettingsFile,
  parseSettingsFile,
  planSettingsImport,
  type SettingsImportPlan,
  type SettingsSchema,
} from "../../config/SettingsPort";
import Pinyin from "pinyin-match";

interface Props {
  parent: Mcmodder;
}

const props = defineProps<Props>();
const configs = computed(() => props.parent.configRepository);
const cfgutils = props.parent.cfgutils;

const ctx = computed<ConfigVisibilityContext>(() => ({
  configs: configs.value,
  permission: props.parent.configRepository.getProfile("permission"),
  mobile: props.parent.isMobileClient,
}));

const configVisibility = computed(() => {
  const result: Partial<Record<ConfigurableSettings["id"], boolean>> = {};
  Object.entries(cfgutils.options).forEach(([key, option]) => {
    result[key as ConfigurableSettings["id"]] =
      "visible" in option ? (option.visible(ctx.value) ?? false) : true;
  });
  return result;
});

/** 设置项检索框的输入内容 */
const searchText = ref("");
const searchInputRef = useTemplateRef("searchInputRef");
const settingsContentRef = useTemplateRef("settingsContentRef");
/** sticky 工具栏：高度参与滚动几何（goto / 观察器观察线），运行时量 */
const toolbarRef = useTemplateRef("toolbarRef");

/* ─── 设置导出 / 导入（2026-12-02）────────────────────────────────────────────
 * 纯前端：文件由本机生成、本机读回，不经过网络。导入是两段式——选文件只做解析与
 * 校验，面板就地列出「将覆盖 N 项」并等一次「确认导入」，不弹模态（破坏性提示挂在
 * 动作自身）。规则细节（导出哪些键、如何校验/夹取）全在 `SettingsPort.ts`。
 * ------------------------------------------------------------------------- */

/** 面板 schema 扁平化：导入时按控件类型校验取值（设置表是静态常量，构建一次即可） */
const settingsSchema: SettingsSchema = (() => {
  const map: SettingsSchema = {};
  for (const category of settings) {
    for (const section of category.sections) {
      for (const entry of section.settings) {
        map[entry.id] = { type: entry.type, range: "range" in entry ? entry.range : undefined };
      }
    }
  }
  return map;
})();

const settingsFileInputRef = useTemplateRef("settingsFileInputRef");
const portStatus = ref("");
const portStatusIsError = ref(false);
/** 已解析、等待用户确认的导入计划（null = 没有待确认的导入） */
const pendingImport = ref<SettingsImportPlan | null>(null);

function setPortStatus(text: string, error = false) {
  portStatus.value = text;
  portStatusIsError.value = error;
}

function onExportSettings() {
  const file = buildSettingsFile(configs.value.getAllSettings());
  const count = Object.keys(file.settings).length;
  if (!count) {
    setPortStatus("当前没有任何已保存的设置项可导出。", true);
    return;
  }
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `mcmodder-lite-settings-${stamp}.json`;
  Utils.saveFile(fileName, `${JSON.stringify(file, null, 2)}\n`);
  setPortStatus(`已导出 ${count} 项设置为 ${fileName}。`);
}

function onPickSettingsFile() {
  pendingImport.value = null;
  setPortStatus("");
  settingsFileInputRef.value?.click();
}

async function onSettingsFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  // 清空 value，才能再次选择同一个文件（否则 change 不再触发）
  input.value = "";
  pendingImport.value = null;
  if (!file) return;
  let text: string;
  try {
    text = await file.text();
  } catch {
    setPortStatus("读取文件失败，请重试。", true);
    return;
  }
  const parsed = parseSettingsFile(text);
  if ("error" in parsed) {
    setPortStatus(parsed.error, true);
    return;
  }
  const plan = planSettingsImport(parsed.file, configs.value.getAllSettings(), settingsSchema);
  if (!plan.applied) {
    setPortStatus(
      `文件里没有可导入的设置项：忽略 ${plan.skippedUnknown} 个未知键，拒绝 ${plan.rejected.length} 个类型不符的键。`,
      true,
    );
    return;
  }
  pendingImport.value = plan;
  const rejectedNote = plan.rejected.length
    ? `，另有 ${plan.rejected.length} 项因类型不符被拒`
    : "";
  setPortStatus(
    `已读取 ${plan.applied} 项待导入的设置（忽略 ${plan.skippedUnknown} 个未知键${rejectedNote}）。`,
  );
}

function cancelPendingImport() {
  pendingImport.value = null;
  setPortStatus("已取消导入。");
}

function applyPendingImport() {
  const plan = pendingImport.value;
  if (!plan) return;
  const written = configs.value.replaceSettings(plan.patch);
  pendingImport.value = null;
  const rejectedNote = plan.rejected.length ? `，${plan.rejected.length} 项因类型不符被忽略` : "";
  setPortStatus(`已导入 ${written} 项设置${rejectedNote}。刷新页面后生效。`);
}

/**
 * 检索框输入即时生效：每次内容变化都全量重算一次匹配（设置项数量很少，无需增量优化）。
 * 监听 `input` 而非 `keydown`，以便粘贴、中文输入法等非按键途径的改动同样被捕获。
 */
function onSearchInput(e: InputEvent) {
  if (e.isComposing) {
    return;
  }
  searchText.value = searchInputRef.value?.value ?? "";
}

/** 是否正在进行检索（输入有实际内容时才是；纯空白视为未检索） */
const isSearching = computed(() => !!searchText.value.trim());

/**
 * 检索命中区间表：配置项 id -> 该配置项标题/介绍中的命中区间。
 *
 * 匹配字段只有标题 `title` 与介绍 `description`（介绍的排版标签在匹配前先行剔除，
 * 以保持区间与渲染时的纯文本流对齐），大小写不敏感且支持拼音；不做打分与排序，
 * 保留 `settings` 中的原有次序。输入为空时返回空表，即下方全部照常展示。
 */
const matchedRanges = computed(() => {
  const map = new Map<ConfigurableSettings["id"], ConfigMatchRanges>();
  const keywords = searchText.value.toLowerCase().trim().split(/\s+/);
  if (!keywords) {
    return map;
  }
  settings.forEach((category) =>
    category.sections.forEach((section) =>
      section.settings.forEach((item) => {
        const ranges: ConfigMatchRanges = {};
        keywords.forEach((keyword) => {
          const title = Pinyin.match(item.title, keyword);
          if (title) {
            title[1]++; // 闭区间改成左闭右开
            if (ranges.title === undefined) {
              ranges.title = [title];
            } else {
              ranges.title.push(title);
            }
          }
          const description = Pinyin.match(item.description.replace(/<[^>]*>/g, ""), keyword);
          if (description) {
            description[1]++; // 闭区间改成左闭右开
            if (ranges.description === undefined) {
              ranges.description = [description];
            } else {
              ranges.description.push(description);
            }
          }
        });
        if (ranges.title || ranges.description) {
          map.set(item.id, ranges);
        }
      }),
    ),
  );
  return map;
});

/** 检索时命中的配置项；未检索时一律视为命中 */
const isConfigMatched = (key: ConfigurableSettings["id"]) =>
  !isSearching.value || matchedRanges.value.has(key);

type SettingsCategory = (typeof settings)[number];
type SettingsSection = SettingsCategory["sections"][number];

/**
 * 配置项是否实际显示：用户组/移动端可见性与检索命中均满足时才显示。
 *
 * 整棵设置树（分类 -> 分区 -> 配置项，含侧边目录树）始终完整渲染在 DOM 中，
 * 显隐一律交给模板上的 `v-show`：这样检索或权限变化时无需重建整棵树，
 * IntersectionObserver 的观察目标也能保持稳定。
 */
const isSettingVisible = (key: ConfigurableSettings["id"]) =>
  !!configVisibility.value[key] && isConfigMatched(key);

/** 分区内是否存在需要显示的配置项 */
const hasVisibleSettingInSection = (section: SettingsSection) =>
  section.settings.some((item) => isSettingVisible(item.id));

/** 分类内是否存在需要显示的分区 */
const hasVisibleSettingInCategory = (category: SettingsCategory) =>
  category.sections.some(hasVisibleSettingInSection);

/**
 * 分区折叠（渐进披露）：默认全部收起，仅显示节名与条目数；点击节名、侧边目录
 * 树或「全部展开」按钮可展开。展开状态持久化到 GM 存储（无面板行的内部键），
 * 下次进入沿用上次偏好；检索期间所有分区一律展开，清空检索后回到偏好状态。
 */
const EXPANDED_SECTIONS_KEY = "settingsExpandedSections";

function readExpandedSections(): Set<string> {
  const stored = configs.value.getSettings(EXPANDED_SECTIONS_KEY);
  return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === "string") : []);
}

const expandedSections = ref(readExpandedSections());

/** 把当前展开集合写回存储（只存 id，分区被改名/删除后残留的 id 无害） */
function persistExpandedSections() {
  configs.value.setSettings(EXPANDED_SECTIONS_KEY, [...expandedSections.value]);
}

const isSectionFolded = (section: SettingsSection) =>
  !isSearching.value && !expandedSections.value.has(section.id);
/** 分区内当前可见（权限/移动端满足且检索命中）的条目数，随检索实时变化 */
const visibleCount = (section: SettingsSection) =>
  section.settings.filter((item) => isSettingVisible(item.id)).length;
function toggleSection(section: SettingsSection) {
  if (expandedSections.value.has(section.id)) {
    expandedSections.value.delete(section.id);
  } else {
    expandedSections.value.add(section.id);
  }
  persistExpandedSections();
}

/** 全部分区的 id：含当前权限/检索下不可见的，避免「全部展开」漏掉隐藏项 */
const allSectionIds = settings.flatMap((category) =>
  category.sections.map((section) => section.id),
);
const allSectionsExpanded = computed(
  () => allSectionIds.length > 0 && allSectionIds.every((id) => expandedSections.value.has(id)),
);

/** 「全部展开 / 全部收起」：一次性切换所有分区并落盘 */
function toggleAllSections() {
  if (allSectionsExpanded.value) {
    expandedSections.value.clear();
  } else {
    allSectionIds.forEach((id) => expandedSections.value.add(id));
  }
  persistExpandedSections();
}

/** 整棵树是否至少有一个配置项需要显示（检索无任何命中时为 false） */
const hasVisibleSetting = computed(() => settings.some(hasVisibleSettingInCategory));

const configResourceInteractorProps: ConfigResourceInteractorProps<
  keyof AppStorage,
  object,
  TableAcceptable
>[] = [
  {
    parent: props.parent,
    id: "modDependences_v2",
    name: "已记录的模组前置信息",
    columnOptions: {
      id: ["模组编号", TableUtils.DISPLAYRULE_LINK_CLASS],
      children: ["记录内容", TableUtils.DISPLAYRULE_LINK_CLASS_ARRAY],
    },
    dataParser: (key, item) => ({
      id: Number(key),
      children: item as number[],
    }),
  } satisfies ConfigResourceInteractorProps<
    "modDependences_v2",
    Record<string, number[]>,
    ClassRelation
  >,
  {
    parent: props.parent,
    id: "modExpansions_v2",
    name: "已记录的模组拓展信息",
    columnOptions: {
      id: ["模组编号", TableUtils.DISPLAYRULE_LINK_CENTER],
      children: ["记录内容", TableUtils.DISPLAYRULE_LINK_CLASS_ARRAY],
    },
    dataParser: (key, item) => ({
      id: Number(key),
      children: item as number[],
    }),
  } satisfies ConfigResourceInteractorProps<
    "modExpansions_v2",
    Record<string, number[]>,
    ClassRelation
  >,
] as const;

const configResourceFileListInteractorProps = [
  {
    parent: props.parent,
    id: "mcmodderJsonStorage",
    name: "已保存的物品 JSON 文件（仅脚本存储）",
  } satisfies ConfigResourceFileListInteractorProps<"mcmodderJsonStorage">,
  {
    parent: props.parent,
    id: "mcmodderRecipeJsonStorage",
    name: "已保存的合成表 JSON 文件（仅脚本存储）",
  } satisfies ConfigResourceFileListInteractorProps<"mcmodderRecipeJsonStorage">,
] as const;

/**
 * 视口顶端被常驻 chrome 占掉的高度：站点 fixed 顶栏 + sticky 工具栏。
 * 工具栏高度运行时量（窄窗会换行），所以不能用常量。
 */
function stickyChromeHeight() {
  return Values.headerContainerHeight + (toolbarRef.value?.offsetHeight ?? 0);
}

function goto(type: "category" | "section", id: string) {
  // 目录树点进折叠中的分区：先展开再滚动，否则目标只有一条节名横条；
  // 由目录树展开同样落盘（否则「展开状态会被记住」在纯目录树浏览时失效）
  if (type === "section" && !expandedSections.value.has(id)) {
    expandedSections.value.add(id);
    persistExpandedSections();
  }
  void nextTick(() => {
    const target = $(settingsContentRef.value!).find(`[data-${type}=${id}]`);
    const el = target.get(0);
    if (!el) return;
    // scrollIntoView 只支持 "start"/"center"/"end"，故手动滚到「顶栏 + 工具栏下沿」
    const top = el.getBoundingClientRect().top + window.scrollY - stickyChromeHeight() - 8;
    window.scrollTo({ top, behavior: "smooth" });
  });
}

/**
 * 目录树高亮：滚动到某一分区时，给侧边栏相应的链接加上 `active`。
 *
 * 由 IntersectionObserver 监听每个 `.center-block-section-container` 与视口的相交情况：
 * - 观察范围自上端收回 `Values.headerContainerHeight`（本站 50px 高的 fixed 顶栏），
 *   即分区顶部被顶栏遮住时才算「已进入」；
 * - 相交中的分区按 DOM 顺序取第一个，因此多个分区同屏时只高亮最靠上的那个；
 * - 分区之间存在间距，可能出现「无一相交」的空档，此时退化为「最后一个已完整滚过观察线的分区」，
 *   避免高亮在两屏交界处反复闪烁；设置区域之上（尚未滚动到）则不高亮。
 */
const activeSectionId = ref<string | null>(null);
const isToolbarStuck = ref(false);

function updateToolbarStuck() {
  const el = toolbarRef.value;
  if (!el || !el.offsetParent || window.scrollY <= 0) {
    isToolbarStuck.value = false;
    return;
  }
  isToolbarStuck.value = el.getBoundingClientRect().top <= Values.headerContainerHeight + 1;
}

let treeObserver: IntersectionObserver | null = null;
/**
 * 当前观察器「重算高亮」的入口。IntersectionObserver 只在相交比例**跨阈值**时回调，
 * 平滑滚动停下的最后几像素不一定触发——那样高亮会停在倒数第二节（2026-12-13 实测：
 * 从目录树跳「表格」，高亮落在「审查」）。所以额外挂一个 rAF 节流的 scroll 监听兜底。
 */
let refreshActive: (() => void) | null = null;

/**
 * 按 `settings` 的原有顺序收集当前需要被观察的分区（检索、用户组等会改变可见性，需重新收集）。
 *
 * 注意 `data-section` 挂在 `.center-block-section-container` 上而非内层的 `.center-block-section` 上，
 * 且折叠动画也只压缩容器自身的高度，故观察目标必须是容器本身。
 *
 * 只收集「有可见配置项」的分区：被折叠的分区高度为 0，若仍参与计算会把高亮错置到空分区上。
 * 分区可见意味着其所属分类同样可见，因此无需再判断分类。
 */
function collectObservedSections() {
  const root = settingsContentRef.value;
  if (!root) return [];
  const sections: { el: HTMLElement; id: string }[] = [];
  settings.forEach((category) =>
    category.sections.forEach((section) => {
      if (!hasVisibleSettingInSection(section)) return;
      const el = root.querySelector<HTMLElement>(
        `.center-block-section-container[data-section="${section.id}"]`,
      );
      if (el) sections.push({ el, id: section.id });
    }),
  );
  return sections;
}

function setupTreeObserver() {
  treeObserver?.disconnect();
  treeObserver = null;
  refreshActive = null;
  activeSectionId.value = null;

  const sections = collectObservedSections();
  if (!sections.length) {
    return;
  }

  /**
   * 按当前滚动位置重算高亮（分区集合已按 DOM 顺序排好，直接顺序取值）。
   *
   * 相交判断不依赖 IntersectionObserver 交回的 entries，而是统一用视口坐标算：
   * 观察线位于顶栏下沿，分区越过该线（或仍有一部分露在其下）即算「相交」。
   */
  const update = () => {
    // 观察线 = 顶栏 + sticky 工具栏的下沿（工具栏高度随窄窗换行变化，实时量）
    const topEdge = stickyChromeHeight();
    /**
     * 2px 容差：`goto` 把目标落在观察线下方 8px，上一节的底边正好压在线上；
     * 平滑滚动停在亚像素位置时（122.4 > 122）上一节会以 0.4px 的「相交」抢走高亮
     * ——实测从目录树跳「表格」，高亮停在「审查」（2026-12-13）。
     */
    const line = topEdge + 2;
    const intersecting = sections.filter(({ el }) => {
      const rect = el.getBoundingClientRect();
      return rect.bottom > line && rect.top < window.innerHeight;
    });
    if (intersecting.length) {
      // 多个分区同屏时只高亮最靠上的那个
      activeSectionId.value = intersecting[0].id;
      return;
    }

    // 空档期：高亮最后一个已完整滚过观察线的分区
    const passed = sections.filter(({ el }) => el.getBoundingClientRect().bottom <= line);
    activeSectionId.value = passed.length ? passed[passed.length - 1].id : null;
  };

  treeObserver = new IntersectionObserver(update, {
    // 把顶栏 + 工具栏的高度从观察区域顶端挖掉，命中判断与 goto 的目标位置保持一致
    rootMargin: `-${stickyChromeHeight()}px 0px 0px 0px`,
    threshold: [0, 0.01, 0.99],
  });
  sections.forEach(({ el }) => treeObserver!.observe(el));
  refreshActive = update;
  update(); // 观察器的首次回调要等下一帧，先按当前滚动位置高亮一次
}

/** 可见分区集合的指纹：任一分区因检索/权限变化显隐时都需要重新建立观察 */
const visibleSectionIds = computed(() =>
  settings.flatMap((c) => c.sections.filter(hasVisibleSettingInSection).map((s) => s.id)).join(","),
);

/** rAF 节流的滚动兜底：只在下一帧重算一次高亮，成本 = 一次分区矩形遍历 */
let scrollRaf = 0;
function onScroll() {
  // 面板被站点切走时（display:none）不做无用的矩形遍历
  if (!settingsContentRef.value?.offsetParent) return;
  if (scrollRaf) return;
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    refreshActive?.();
    updateToolbarStuck();
  });
}

/**
 * 窄窗下工具栏会换行、`stickyChromeHeight()` 随之变化：重建观察器让 `rootMargin`
 * 跟上（高亮判定与 goto 都按同一套偏移，偏一处就会错位）。
 */
function onResize() {
  void nextTick(setupTreeObserver);
}

onMounted(() => {
  setupTreeObserver();
  updateToolbarStuck();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
});
watch(visibleSectionIds, () => nextTick(setupTreeObserver));
onBeforeUnmount(() => {
  treeObserver?.disconnect();
  window.removeEventListener("scroll", onScroll);
  window.removeEventListener("resize", onResize);
  if (scrollRaf) cancelAnimationFrame(scrollRaf);
  refreshActive = null;
});
</script>

<style lang="css">
/* 状态 / 确认 / 提示行：低频信息，跟着工具栏走但不 sticky（不占常驻高度）。
   导入确认与状态文字都在这里，出现时只在工具栏下方一行内换行。 */
.center-setting-port-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  min-height: 0;
}

.center-setting-port-status,
.center-setting-port-confirm {
  font-size: 12px;
  color: var(--mcmodder-color-text-dark2);
}

.center-setting-port-confirm,
.center-setting-port-status.danger {
  color: var(--mcmodder-color-danger);
}

/* 隐藏的真实文件输入：由「导入设置」按钮代为触发 */
.center-setting-port-file {
  display: none;
}

.center-block-category {
  display: flex;
  flex-direction: column;
  padding-bottom: 12px;
}

/* quiet：分类是眉标，不是标题——24px + 虚线会和面板标题抢同一层。
   颜色用 text-dark1 而不是 dark2：眉毛可以小，但不能读不动（壁纸底上 15px
   的 9b9b9b 要凑近看；2026-12-13 真机）。 */
.center-block-category-label {
  margin: 4px 0 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--mcmodder-color-background-dark2);
  color: var(--mcmodder-color-text-dark1);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.5;
}

/* quiet：面替代线。折叠契约（.mcmodder-interpolate-container.collapsed > * 归零
   块级几何）由 base-lite 那条规则兜底——这里的 padding 特异性更低，会被照常清零。
   padding 必须对称：折叠态卡片里只剩标题，非对称留白会让标题偏上。 */
.center-block-section {
  padding: 6px 12px;
  border: 0;
  border-radius: 10px;
  background: var(--mcmodder-color-background-dark1);
  display: flex;
  flex-direction: column;
  width: 100%;
  overflow-x: auto;
}

.center-block-section-label {
  display: flex;
  align-items: center;
  gap: 0.4em;
  width: 100%;
  min-height: 30px;
  margin: 0;
  padding: 4px 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mcmodder-color-text);
  font: inherit;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.5;
  text-align: left;
  cursor: pointer;
  user-select: none;
  transition: background-color 0.15s ease;
}

/* 状态层与面同向：日间卡面是 background-dark1，hover 再深一档；
   夜间卡面是提亮面，由 base-night 那条改成提亮（不能共用同一个 token）。 */
.center-block-section-label:not(:disabled):hover {
  background: var(--mcmodder-color-background-dark2);
}

.center-block-section-label:focus {
  outline: none;
}

.center-block-section-label:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mcmodder-color-text);
}

.center-block-section-label:disabled {
  cursor: default;
}

.center-block-section-label::before {
  content: "▸";
  color: var(--mcmodder-color-text-dark3);
  font-size: 16px;
  font-weight: normal;
  line-height: 1;
}

.center-block-section-container:not(.folded) .center-block-section-label::before {
  content: "▾";
}

.center-block-section-count {
  font-size: 12px;
  color: var(--mcmodder-color-text-dark3);
  font-weight: normal;
}

/* 渐进披露：收起的分区只保留节名横条（条目容器整体隐藏，节名仍可点击展开） */
.center-block-section-container.folded .center-block-section-body,
.center-block-section-container.folded .center-block-setting-container {
  display: none;
}

.center-block-section-body {
  padding-bottom: 12px;
}

.center-block-section .center-setting-block {
  margin-bottom: 0;
  overflow-clip-margin: 5px;
}

.center-block-section-container {
  margin-top: 8px;
}

/* 行间距 24px（> 行高 20.8px）：设置项之间必须有一个比行高（20.8px）更有存在感的呼吸，
   否则长说明会让连续几行糊成一段（2026-12-13 真机「缺少分界感」）。
   展开态底部留白放在 .center-block-section-body 上，避免被隐藏的子项
   （.mcmodder-interpolate-container.collapsed 只归零 margin-top）叠出多份空隙。 */
.center-block-setting-container {
  margin-top: 24px;
  width: 100%;
  overflow-x: auto;
}

/* 顶部工具栏：标题 + 搜索 + 全部展开 + 导入导出，sticky 在站点顶栏（fixed 50px）之下。
   背景用卡片自己的半透明色再叠一层：滚动内容从底下过时被压暗 + 模糊，文字仍可读；
   不放纯色是因为卡片本身是 80% 半透明，纯色在壁纸上会显成一条色带。
   站点顶栏高度是运行时读的（Values.headerContainerHeight），这里只能钉 50px，
   与目录树 sticky top 60px 是同一处耦合。 */
.center-setting-toolbar {
  position: sticky;
  top: 50px;
  z-index: 10;
  padding: 8px 0 6px;
  background: var(--mcmodder-color-background-transparent);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid transparent;
  transition: border-bottom-color 0.15s ease;
}

.center-setting-toolbar.is-stuck {
  border-bottom-color: var(--mcmodder-color-background-dark2);
}

.center-setting-head-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.center-setting-head-row .center-block-head {
  display: flex;
  align-items: baseline;
  flex: 0 0 auto;
  margin: 0 auto 0 0;
}

/* 搜索框在第二行左侧吃掉适度宽度，右侧留给提示与导入状态 */
.center-setting-search-input {
  flex: 1 1 240px;
  min-width: 180px;
  max-width: 380px;
  height: 30px;
  border-color: var(--mcmodder-color-background-dark2);
  border-radius: 6px;
  font-size: 13px;
}

.center-setting-head-row .btn {
  flex: 0 0 auto;
}

/* quiet：本页所有按钮统一为「1px 发丝线 + 6px 圆角」，压掉全局 .btn 的渐变胶囊。
   覆盖面从「搜索行/导入导出行」提到整个面板——页内同时出现两种按钮语言比页与页
   不一致更刺眼；页面是迁移期的语言单位。.btn:not(.btn-link) 与全局同形，靠
   #center-setting-frame 多一层类胜出。 */
/* 同一个语言覆盖「设置面板 + 它自己弹出的两个浮层」——图池的导入/压缩面板是
   Teleport 到 body 的，不在面板 DOM 里，只能显式列出来。:is() 的特异性按最外层
   那个类算，与逐条写等价。 */
:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress)
  .btn:not(.btn-link) {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--mcmodder-color-background-dark2);
  border-radius: 6px;
  background-color: transparent;
  background-image: none;
  color: var(--mcmodder-color-text);
  font-size: 12px;
}

/* 全局 .btn:hover 的特异性是 5（三层 :not 链），普通选择器压不住；悬停是状态，显式接管 */
:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress)
  .btn:not(.btn-link):hover {
  background-color: var(--mcmodder-color-background-dark1) !important;
  background-image: none !important;
  color: var(--mcmodder-color-text) !important;
}

/* 危险动作用语义色，只把「红胶囊」换成「红描边」 */
:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress)
  .btn.btn-danger:not(.btn-link) {
  border-color: var(--mcmodder-color-danger);
  color: var(--mcmodder-color-danger);
}

/* 焦点：站点给按钮的是「蓝色文字 + 蓝色外发光」。本页统一成中性内描边环，
   与节标题、目录树的 focus-visible 同一语言；鼠标聚焦不画环，键盘聚焦才画。 */
:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress)
  .btn:not(.btn-link):focus {
  outline: none;
  color: var(--mcmodder-color-text) !important;
  box-shadow: none !important;
}

:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress)
  .btn:not(.btn-link):focus-visible {
  color: var(--mcmodder-color-text) !important;
  box-shadow: inset 0 0 0 2px var(--mcmodder-color-text) !important;
}

:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress)
  .btn.btn-danger:not(.btn-link):focus,
:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress)
  .btn.btn-danger:not(.btn-link):focus-visible {
  color: var(--mcmodder-color-danger) !important;
}

/* 下拉在语义上是字段，不是按钮——它恰好渲染成 .btn。给它和输入框同一材料：
   填充面 + 6px 圆角；悬停只提亮边框，不换底色（否则夜里会变成「按下去」）。
   同时覆盖设置中心原生标签页（个性设置等）的 bootstrap-select .dropdown-toggle。 */
:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress)
  :is(.btn.mcmodder-dropdown-button, .btn.dropdown-toggle) {
  background-color: var(--mcmodder-color-background-transparent);
  font-size: 13px;
}

:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress)
  :is(.btn.mcmodder-dropdown-button, .btn.dropdown-toggle):hover {
  background-color: var(--mcmodder-color-background-transparent) !important;
  border-color: var(--mcmodder-color-background-dark3) !important;
}

/* 原生 bootstrap-select 按钮内嵌 .filter-option，被 30px 定高 + 0 上下内边距压扁后
   文字会顶到上缘；改用 flex 垂直居中，并让文字保持单行省略。 */
#center-setting-frame .btn.dropdown-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

#center-setting-frame .btn.dropdown-toggle .filter-option {
  position: static;
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 0;
  height: auto;
  padding: 0;
  text-align: left;
}

#center-setting-frame .btn.dropdown-toggle .filter-option-inner,
#center-setting-frame .btn.dropdown-toggle .filter-option-inner-inner {
  width: 100%;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 设置中心原生下拉菜单统一成 quiet popover 语言（只作用域在 #center-setting-frame，
   不动全站其他页面的 .dropdown-menu）。bootstrap-select 会在外层 div 和内层 ul
   同时挂 .dropdown-menu，内层带 .inner 必须归零，否则会出现双边框。 */
#center-setting-frame .dropdown-menu:not(.inner) {
  padding: 2px;
  background: var(--mcmodder-color-background-transparent) !important;
  border: 1px solid var(--mcmodder-color-background-dark2);
  backdrop-filter: blur(10px);
  box-shadow: 0px 4px 12px var(--mcmodder-color-box-shadow);
  border-radius: 8px;
  color: var(--mcmodder-color-text);
}

#center-setting-frame .dropdown-menu.inner {
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent !important;
  backdrop-filter: none;
  box-shadow: none;
}

#center-setting-frame .dropdown-menu .dropdown-item {
  position: relative;
  padding: 4px 10px 4px 12px;
  border-radius: 6px;
  font-size: 14px;
  color: var(--mcmodder-color-text);
  background: transparent;
}

#center-setting-frame .dropdown-menu .dropdown-item.active {
  background: transparent;
  color: var(--mcmodder-color-text);
}

#center-setting-frame .dropdown-menu .dropdown-item.active::before {
  content: "";
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 15px;
  border-radius: 999px;
  background-color: var(--mcmodder-color-primary-dark2);
}

#center-setting-frame .dropdown-menu .dropdown-item:hover,
#center-setting-frame .dropdown-menu .dropdown-item:focus {
  background-color: var(--mcmodder-color-background-dark1);
  background-image: none;
  color: var(--mcmodder-color-text);
}

/* 字段统一：6px 圆角 + 30px 高（输入框原来是站点令牌的 16px / 38px，和按钮、下拉不一致）。
   textarea 不受影响——只钉 input。 */
:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress) .form-control {
  border-radius: 6px;
}

:is(#center-setting-frame, .mcmodder-imagelist-import, .mcmodder-imagelist-compress)
  input.form-control {
  height: 30px;
}

/* 字段与滑杆的聚焦：站点给的是主题色边框 + 外发光，本页统一成「边框提亮、不加光晕」，
   与按钮的中性内环同一语言。 */
#center-setting-frame .form-control:focus {
  border-color: var(--mcmodder-color-text-dark1);
  box-shadow: none;
}

#center-setting-frame .mcmodder-slider-tap.focus {
  box-shadow: 0 0 0 3px var(--mcmodder-color-background-dark3);
}
.center-setting-search-empty {
  font-size: 14px;
}

/* 刷新提示是「要读的信息」，不是元数据：dark3 在面板底上约 3.5:1，低于正文可读线。
   它现在与状态/确认共用一行：有内容时贴右，换行时自然落到下一行。 */
.center-setting-apply-hint {
  margin: 0 0 0 auto;
  color: var(--mcmodder-color-text-dark2);
  font-size: 12.5px;
}

.center-block-settings {
  display: flex;
  flex-direction: row;
  gap: 28px;
}

.center-block-settings-authbinder {
  display: flex;
  align-items: center;
  gap: var(--mcmodder-width-padding-3);
}

.center-block-settings-configloader {
  padding-bottom: 5px; /* 让阴影可以完全显示（ */
}

.center-block-settings-content {
  flex: 1;
  min-width: 0;
}

.center-block-settings-sidebar {
  flex: 0 0 220px;
}

.mcmodder-menutree {
  padding: 0;
  line-height: 1.5;
  max-height: calc(100vh - 70px);
  overflow-y: auto;
  position: sticky;
  top: 60px;
}

@media (max-width: 899px) {
  .center-block-settings-sidebar {
    display: none;
  }
}

.mcmodder-menutree-section {
  padding-left: 20px;
}

/* 组间距：大类之间留出呼吸，但第一组不加上边距 */
.mcmodder-menutree-category > li + li {
  margin-top: 14px;
}

.mcmodder-menutree-link {
  position: relative;
  display: block;
  width: 100%;
  margin: 0;
  padding: 3px 8px 3px 10px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--mcmodder-color-text-dark2);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.5;
  text-align: left;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

.mcmodder-menutree-link:hover {
  color: var(--mcmodder-color-text);
  background: var(--mcmodder-color-background-dark1);
}

/* 激活 = 左侧垂直短滑块 + 中性文字，与站点顶栏水平短滑块同一套语言；
   不用 inset box-shadow，避免被 border-radius 4px 切弯成括号状。
   颜色用 primary-dark2 而不是 primary：primary 在日间是浅色调 #9ec1fa，对白底只有
   1.6:1，等于看不见；dark2 日间加深（#0c61e9）、夜间提亮（#8ab5f9），与面同向。 */
.mcmodder-menutree-link.active {
  background: transparent;
  color: var(--mcmodder-color-text);
  font-weight: 600;
}

.mcmodder-menutree-link.active::before {
  content: "";
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 15px;
  border-radius: 999px;
  background-color: var(--mcmodder-color-primary-dark2);
}

/* 鼠标焦点去掉 UA 默认框；键盘焦点在整行内画自绘环 */
.mcmodder-menutree-link:focus {
  outline: none;
}

.mcmodder-menutree-link:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mcmodder-color-text);
}

/* 大类：更大更重、主文字色；只作为分组入口，不再有选中态 */
.mcmodder-menutree-link-category {
  color: var(--mcmodder-color-text);
  font-size: 13px;
  font-weight: 600;
}

.mcmodder-menutree-link-category:hover {
  color: var(--mcmodder-color-text);
  background: var(--mcmodder-color-background-dark1);
}

/* 检索命中高亮：跟随主题配色，避免浏览器默认的黄色 mark 在夜间模式下刺眼 */
.center-block-section mark {
  padding: 0;
  color: var(--mcmodder-color-accent-dark2);
  background: inherit;
  font-weight: bold;
}

/* 页脚（站点全站导航 + 备案信息）在设置页是纯噪声：它给这页再垫 493px 滚动，
   自身高度又落在设置列下方，最后一段把右侧 ToC 顶走。与 /json（html.mcmodder-json-page）
   和表格 Tab 紧凑（html.mcmodder-tab-compact）同一处置；那两处是页面性质，这里是
   center 的一个 tab，用被点亮的菜单项门控——切回「个性设置」等站点面板时页脚立刻回来，
   没有全局改动。
   2026-12-13 用户裁定：页脚使用频率极低、不影响任何设置流程，不设开关（无 opt-in）。 */
body:has(.center-sub-menu a[data-menu-select="9"].active) footer {
  display: none;
}

/* quiet：面板标题回归排版层级，去掉渐变条（渐变母题留给品牌位置，不在标题上）。
   2026-12-13 起标题并进 sticky 工具栏：18px 才装得下一行（22px 会把搜索框挤走）。 */
#center-setting-frame .mcmodder-title-new {
  font-size: 18px;
  font-weight: 600;
}

#center-setting-frame .mcmodder-title-new::after {
  display: none;
}

#center-setting-frame .center-block-head .text {
  margin-left: 10px;
  color: var(--mcmodder-color-text-dark3);
  font-size: 12px;
}

/* quiet：设置行正文 14px、说明 13px / text-dark1——12.5px + 站点 text-muted
   在壁纸底上要盯（2026-12-13 真机反馈「对比不明显、略微吃力」） */
.center-setting-block .setting-item {
  font-size: 14px;
}

.center-setting-block p.text-muted {
  /* base-shared 的 .text-muted 用 !important 钉成 button 色（#99aabb），
     壁纸底上偏虚；面板内提一档到 text-dark1。 */
  margin-top: 4px;
  color: var(--mcmodder-color-text-dark1) !important;
  font-size: 13px;
  line-height: 1.6;
}
/* 页标题的下划线由 mcmodderUIBase 的 .center-block-head .title 提供（4px 主题色）。
   这条规则是页面级的，所以归页面组件，不进常驻的 base-lite——base-lite 只放跨页原语。
   只作用于「当前激活、且装着本面板」的 tab 面板：面板在 SPA 切路由时不销毁（只 height:0），
   单靠 :has(#center-setting-frame) 会误伤主页等其他路由的标题。
   组件 CSS 实际是全局注入的，所以这条的选择器照常生效。 */
.center-page.tab-pane.active:has(#center-setting-frame) .center-block-head .title {
  text-decoration: none;
}

.mcmodder-storage {
  padding-bottom: 10px;
}

.mcmodder-storage .size {
  position: absolute;
  right: 28px;
  color: var(--mcmodder-color-text-dark2);
  font-weight: normal;
  font-size: 12px;
}
</style>
