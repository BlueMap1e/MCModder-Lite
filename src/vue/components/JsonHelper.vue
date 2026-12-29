<template>
  <div class="mcmodder-jf mcmodder-quiet">
    <fieldset>
      <legend>物品 JSON 管理</legend>
      <div class="mcmodder-jf-bar">
        <DropdownMenuInput
          ref="fileDropdown"
          title="打开文件"
          :value="activeFileIndex"
          :range="fileRange"
          :on-successful-change="onFileChange"
        />
        <span class="mcmodder-jf-bar-sep" aria-hidden="true"></span>
        <button class="mcmodder-jf-btn" type="button" @click="onImportClick">从本地导入JSON</button>
        <input
          ref="fileInput"
          type="file"
          accept="application/json"
          style="display: none"
          @change="onImportFile"
        />
        <button
          class="mcmodder-jf-btn"
          type="button"
          :disabled="crawlRunning"
          :title="
            crawlRunning
              ? '爬取任务进行中——可在日志区「终止」或等待完成'
              : '按模组抓取百科资料，生成 JSON 文件'
          "
          @click="onCrawlClick"
        >
          从模组导入
        </button>
        <button class="mcmodder-jf-btn" type="button" @click="onNewFile">新建文件</button>
        <span class="mcmodder-jf-bar-sep" aria-hidden="true"></span>
        <button
          class="mcmodder-jf-btn"
          :class="{ primary: !!table?.unsaved }"
          type="button"
          :disabled="!activeFileName"
          @click="onSave"
        >
          保存修改
        </button>
        <button
          class="mcmodder-jf-btn"
          type="button"
          :disabled="!activeFileName || !!table?.unsaved"
          @click="onRename"
        >
          重命名
        </button>
        <button class="mcmodder-jf-btn" type="button" :disabled="!activeFileName" @click="onExport">
          导出当前文件
        </button>
        <button
          class="mcmodder-jf-btn danger mcmodder-jf-btn-end"
          type="button"
          :disabled="!activeFileName"
          @click="onDelete"
        >
          删除当前文件
        </button>
        <span class="mcmodder-jf-bar-break" aria-hidden="true"></span>
        <span class="mcmodder-jf-seg-group">
          <span class="mcmodder-jf-seg-label">显示</span>
          <span class="mcmodder-jf-seg" role="group" aria-label="列集" data-seg="columns">
            <button
              class="mcmodder-jf-seg-item"
              :class="{ on: !showAllColumns }"
              type="button"
              :aria-pressed="!showAllColumns"
              title="标准五列：图标 / 主要名称 / 次要名称 / 注册名 / 矿物词典"
              data-value="standard"
              @click="setColumnMode(false)"
            >
              标准列
            </button>
            <button
              class="mcmodder-jf-seg-item"
              :class="{ on: showAllColumns }"
              type="button"
              :aria-pressed="showAllColumns"
              title="全字段：补 资料 ID / 关联 / 分类 / 种类 / 元数据 / 堆叠 / 耐久 / 分支（横向滚动浏览）"
              data-value="all"
              @click="setColumnMode(true)"
            >
              更多列
            </button>
          </span>
          <span
            class="mcmodder-jf-seg"
            role="group"
            aria-label="矿物词典显示密度"
            data-seg="oredict"
          >
            <button
              class="mcmodder-jf-seg-item"
              :class="{ on: !oredictFull }"
              type="button"
              :aria-pressed="!oredictFull"
              title="每格只显示首枚徽标 + 「+n」，悬停格可看全量链接"
              data-value="compact"
              @click="setOredictFull(false)"
            >
              矿词精简
            </button>
            <button
              class="mcmodder-jf-seg-item"
              :class="{ on: oredictFull }"
              type="button"
              :aria-pressed="oredictFull"
              title="全部徽标直出（多矿词的行会被撑高）"
              data-value="full"
              @click="setOredictFull(true)"
            >
              矿词全显
            </button>
          </span>
          <span class="mcmodder-jf-seg" role="group" aria-label="单元格截断" data-seg="truncate">
            <button
              class="mcmodder-jf-seg-item"
              :class="{ on: cellTruncate }"
              type="button"
              :aria-pressed="cellTruncate"
              title="长内容以省略号截断，一屏可读；完整值双击可编辑查看"
              data-value="truncate"
              @click="setCellTruncateMode(true)"
            >
              省略截断
            </button>
            <button
              class="mcmodder-jf-seg-item"
              :class="{ on: !cellTruncate }"
              type="button"
              :aria-pressed="!cellTruncate"
              title="长内容换行铺开，不截断；表格会变宽变高，靠横向滚动承接"
              data-value="wrap"
              @click="setCellTruncateMode(false)"
            >
              完整展示
            </button>
          </span>
        </span>
        <span class="mcmodder-jf-search">
          <input
            ref="searchInput"
            :value="searchQuery"
            class="mcmodder-jf-search-input"
            :class="{ invalid: searchQuery.trim() !== '' && searchHits.length === 0 }"
            type="text"
            placeholder="搜索 ID / 名称 / 注册名 / 矿词"
            title="页内搜索：ID / 主要名称 / 次要名称 / 注册名 / 矿物词典。Enter 下一个，Shift+Enter 上一个，Esc 清空（快捷键 / 聚焦）"
            @input="onSearchInput"
            @keydown="onSearchKeydown"
          />
          <template v-if="searchQuery.trim()">
            <span class="mcmodder-jf-search-count">{{ searchCountText }}</span>
            <button
              v-if="searchHits.length"
              class="mcmodder-jf-search-nav"
              type="button"
              title="上一个命中（Shift+Enter）"
              @click="jumpToHit(searchIndex - 1)"
            >
              ‹
            </button>
            <button
              v-if="searchHits.length"
              class="mcmodder-jf-search-nav"
              type="button"
              title="下一个命中（Enter）"
              @click="jumpToHit(searchIndex + 1)"
            >
              ›
            </button>
          </template>
        </span>
      </div>
      <!-- 状态行常驻固定槽（2026-12-06 核验）：v-if 按需出现会让整个面板重排抖动；
           空文本占位同高，文本就地替换 -->
      <div class="mcmodder-jf-status" :class="{ danger: statusIsError }">
        {{ statusText }}
      </div>
      <div v-if="crawlRunning || crawlLogOpen" class="mcmodder-jf-logpanel">
        <div class="mcmodder-jf-loghead">
          <button
            class="mcmodder-jf-btn mcmodder-jf-logtoggle"
            type="button"
            :title="crawlLogCollapsed ? '展开日志内容' : '折叠日志内容（面板保留）'"
            @click="toggleCrawlLogCollapsed"
          >
            {{ crawlLogCollapsed ? "▸ 展开" : "▾ 收起" }}
          </button>
          <span class="mcmodder-jf-logtitle">爬取日志</span>
          <span v-if="crawlRunning" class="mcmodder-jf-note">{{
            crawlPaused ? "已暂停（在飞请求不受影响）" : "任务进行中，请勿关闭标签页"
          }}</span>
          <span class="mcmodder-jf-logspacer"></span>
          <button
            v-if="crawlRunning"
            class="mcmodder-jf-btn"
            type="button"
            :disabled="!crawlQueuePhase"
            :title="
              crawlQueuePhase
                ? crawlPaused
                  ? '继续派发排队的请求'
                  : '暂停派发新请求（已经发出的请求会执行完）'
                : '当前阶段（模组页 / 资料列表 / 图标下载）没有可暂停的请求队列，暂停只在推断与详查段可用'
            "
            @click="toggleCrawlPause"
          >
            {{ crawlPaused ? "继续" : "暂停" }}
          </button>
          <button
            v-if="crawlRunning"
            class="mcmodder-jf-btn"
            type="button"
            title="终止当前任务：不保存文件，已有进度写入断点备份（同模组同档位执行可接跑）"
            @click="onCrawlAbort"
          >
            终止
          </button>
          <template v-else>
            <button
              class="mcmodder-jf-btn"
              type="button"
              title="清空日志内容，面板保留"
              @click="clearCrawlLog"
            >
              清空内容
            </button>
            <button
              class="mcmodder-jf-btn"
              type="button"
              title="收起并移除日志面板"
              @click="closeCrawlLog"
            >
              关闭
            </button>
          </template>
        </div>
        <div
          v-show="!crawlLogCollapsed"
          ref="logPane"
          class="mcmodder-jf-log"
          aria-live="polite"
          @scroll="onCrawlLogScroll"
        >
          <div
            v-for="(line, i) in logLines"
            :key="i"
            class="mcmodder-jf-logline"
            :class="'mcmodder-jf-log-' + line.level"
            v-text="line.text"
          />
        </div>
      </div>
      <div v-if="!activeFileName" class="mcmodder-jf-empty">
        未打开任何 JSON 文件。从上方工具栏导入、新建，或选择一个已存储的文件。
      </div>
      <div class="mcmodder-jf-table-frame">
        <div ref="tableWrap" class="mcmodder-jf-table-wrap" @scroll.passive="onTableScroll">
          <GenericTable
            :key="showAllColumns ? 'full' : 'standard'"
            ref="table"
            :parent="parent"
            :scroll-container="tableWrap"
            :attr="{
              id: 'mcmodder-jf-table',
              class:
                (showAllColumns ? 'jf-full' : 'jf-standard') + (cellTruncate ? ' jf-truncate' : ''),
            }"
            :column-options="columnOptions"
            :edit-configs="editConfigs"
            :disable-virtual="true"
            @save="onSave"
          />
        </div>
        <button
          v-if="showBackToTop"
          class="mcmodder-jf-topbtn"
          type="button"
          title="回到表格顶部"
          @click="scrollTableToTop"
        >
          ↑ 顶部
        </button>
      </div>
    </fieldset>
    <!-- Popover 定位契约 = absolute + 文档坐标（getAbsolutePos），要求偏移父级为 body
         （PopoverController「统一挂到 body 下」同款）。jsonhelper 宿主链上 .center 等
         均 position:relative，内联挂载会把文档坐标被祖先重解释（弹层恒向下偏移
         .center 的文档位置，2026-11-29 真机报告），故 Teleport 出组件树。 -->
    <Teleport to="body">
      <Popover ref="popoverRef" v-bind="popoverProps">
        <div v-if="jfPopoverKind === 'oredict'" class="mcmodder-jf-oredict-popover">
          <a
            v-for="(entry, i) in jfPopoverEntries"
            :key="i"
            class="mcmodder-jf-oredict mcmodder-monospace"
            target="_blank"
            rel="noreferrer"
            :href="Utils.getOredictURL(entry)"
            v-text="entry"
          />
        </div>
        <div
          v-else-if="jfPopoverKind === 'text'"
          class="mcmodder-jf-text-popover"
          v-text="jfPopoverText"
        />
      </Popover>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";
import Pinyin from "pinyin-match";
import type { Mcmodder } from "../../Mcmodder";
import { Utils } from "../../Utils.ts";
import { Values } from "../../Values.ts";
import { GM_openInTab } from "$";
import {
  convertToImportableFormat,
  exportItemsNdjson,
  getUniqueRegulatedFileName,
  importFromText,
  parseItemText,
  parseOredictList,
} from "../../jsonframe/JsonFrameData.ts";
import { ItemIDBRepository } from "../../jsonframe/repository/ItemIDBRepository.ts";
import { ItemGMStorageRepository } from "../../jsonframe/repository/ItemGMStorageRepository.ts";
import { buildQueueContext, readCrawlPacing, runModImport } from "../../jsonframe/crawl";
import type { CrawlDeps } from "../../jsonframe/crawl";
import { DetailedItemListRequestQueue } from "../../jsonframe/requestqueue/DetailedItemRequestQueue.ts";
import { InferItemListRequestQueue } from "../../jsonframe/requestqueue/InferRequestQueue.ts";
import type { Logger } from "../../jsonframe/requestqueue/types.ts";
import DropdownMenuInput from "./input/DropdownMenuInput.vue";
import GenericTable from "./table/GenericTable.vue";
import Popover from "./Popover.vue";
import { usePopoverHost } from "../composables/usePopoverHost.ts";
import { TableUtils } from "../../table/Table.ts";
import type { AppRepository } from "../../jsonframe/repository/AppRepository.ts";

const props = defineProps<{ parent: Mcmodder }>();

const table = useTemplateRef("table");
const fileDropdown = useTemplateRef("fileDropdown");
const fileInput = useTemplateRef("fileInput");
const selectionList = ref<string[]>([]);
const activeFileIndex = ref(0);
const statusText = ref("");
const statusIsError = ref(false);

// 存储方式（上游 itemRepository 同构）：IndexedDB 为主容器（图标 Base64 会撑爆
// GM 配额），脚本存储为兼容回退；键缺省回落 IndexedDB（本规格默认，见设置节）。
const repo: AppRepository<Item> = props.parent.configRepository.getSettings("itemRepository")
  ? new ItemIDBRepository()
  : new ItemGMStorageRepository(props.parent.configRepository);

const activeFileName = computed({
  get() {
    if (activeFileIndex.value < 1) return "";
    return selectionList.value[activeFileIndex.value - 1];
  },
  set(newValue: string) {
    if (activeFileIndex.value < 1) return;
    selectionList.value[activeFileIndex.value - 1] = newValue;
  },
});
function setStatus(message: string, error = false) {
  statusText.value = message;
  statusIsError.value = error;
}

async function refreshSelection() {
  selectionList.value = (await repo.listFilename()).filter(Boolean);
}

/** 面板（fieldset）尺寸变化 → 重算框高：工具栏换行、状态行出现等都会改变框顶，
 *  只在 mount 时量一次会留下「框高于可用空间、页面多出一条滚动」的余量 */
let jfResizeObserver: ResizeObserver | undefined;

onMounted(async () => {
  await repo.init();
  await refreshSelection();
  document.body.addEventListener("pointerover", onBodyPointerOver);
  document.body.addEventListener("dblclick", onBodyDblclick, true);
  document.addEventListener("keydown", onWasdKeydown);
  document.addEventListener("keydown", onGlobalSlash);
  window.addEventListener("resize", updateTableHeight);
  window.addEventListener("beforeunload", onBeforeUnload);
  await nextTick();
  updateTableHeight();
  const jfRoot = document.querySelector(".mcmodder-jf");
  if (jfRoot && typeof ResizeObserver !== "undefined") {
    jfResizeObserver = new ResizeObserver(() => updateTableHeight());
    jfResizeObserver.observe(jfRoot);
  }
});

onBeforeUnmount(() => {
  document.body.removeEventListener("pointerover", onBodyPointerOver);
  document.body.removeEventListener("dblclick", onBodyDblclick, true);
  document.removeEventListener("keydown", onWasdKeydown);
  document.removeEventListener("keydown", onGlobalSlash);
  window.removeEventListener("resize", updateTableHeight);
  window.removeEventListener("beforeunload", onBeforeUnload);
  jfResizeObserver?.disconnect();
  if (scrollRaf) cancelAnimationFrame(scrollRaf);
  window.clearTimeout(jfPopoverTimer);
  cancelJfPopoverCloseFuse();
});

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (crawlRunning.value || table.value?.unsaved) {
    e.preventDefault();
    e.returnValue = "";
  }
}

async function confirmDiscardUnsaved(actionLabel: string): Promise<boolean> {
  if (!table.value?.unsaved) return true;
  const res = await swal.fire({
    type: "warning",
    title: "有未保存的改动",
    text: `当前文件有尚未保存的改动，${actionLabel}将丢失这些改动，确定继续吗？`,
    showCancelButton: true,
    confirmButtonText: "继续（丢弃改动）",
    cancelButtonText: "取消",
  });
  return !!res.value;
}

let fileLoadToken = 0;

watch(activeFileName, async (name) => {
  const token = ++fileLoadToken;
  if (!name) {
    table.value!.empty();
    return;
  }
  try {
    const rows = (await repo.read(name)) ?? [];
    if (token !== fileLoadToken) return;
    table.value!.setAllData(rows);
  } catch (error) {
    if (token !== fileLoadToken) return;
    // 存储层异常（如 IndexedDB 环境问题）在这里浮出水面，绝不静默
    console.error("[JSON导入辅助] 文件读取失败：", error);
    setStatus(`读取 ${name} 失败：${String(error)}。详情见控制台。`, true);
  }
});

async function onFileChange(info: { isok: boolean; final?: number }) {
  if (!info.isok || info.final === undefined || info.final === activeFileIndex.value) return;
  if (!(await confirmDiscardUnsaved("切换文件"))) {
    fileDropdown.value?.setCurrentValue(activeFileIndex.value);
    return;
  }
  activeFileIndex.value = info.final;
}

async function onImportClick() {
  if (!(await confirmDiscardUnsaved("导入新文件"))) return;
  fileInput.value?.click();
}

/** 从本地导入：文件文本交数据面（NDJSON 逐行解析 + 白名单纯化 + 唯一文件名落盘） */
async function onImportFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input?.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const r = await importFromText<Item>(repo, text, file.name, {
      purifyKeys: Values.importableKeys as string[],
      parse: (t) => parseItemText(t, (err) => console.error("JSON 行解析失败（首条）：", err)),
      notify: (m) => setStatus(m),
      // 大文件 + 图标时 IDB 要分片写好几秒，用状态行报进度（写入过程中的唯一反馈通道）
      onProgress: (p) => setStatus(`正在写入本地存储… ${Math.round(p * 100)}%`),
    });
    await refreshSelection();
    if (r.savedAs) {
      if (await confirmDiscardUnsaved("切换到新导入的文件")) {
        activeFileIndex.value = selectionList.value.indexOf(r.savedAs) + 1;
      } else {
        setStatus(`已导入并保存为 ${r.savedAs}（当前编辑文件未切换）。`);
      }
      if (r.fail > 0) {
        setStatus(
          `已读取并保存为 ${r.savedAs}：${r.success} 行解析成功，${r.fail} 行解析失败${
            r.skip ? `，${r.skip} 行非本类型记录已跳过` : ""
          }——失败行已跳过，详情见控制台。`,
          true,
        );
      }
    } else {
      setStatus(
        "导入失败：文件不是有效的 NDJSON（每行一个 JSON 对象）。已放弃导入，存储未受影响；详情见控制台。",
        true,
      );
    }
  } catch (error) {
    // 存储层异常（如 IndexedDB 写入问题）转译为状态行，不静默、不交给站点 Toast
    console.error("[JSON导入辅助] 导入失败：", error);
    setStatus(`导入失败：${String(error)}。已放弃导入，存储未受影响；详情见控制台。`, true);
  }
  input.value = "";
}

async function onNewFile() {
  if (!(await confirmDiscardUnsaved("新建文件"))) return;
  const name = getUniqueRegulatedFileName("Unnamed.json", selectionList.value);
  await repo.createFile(name);
  await refreshSelection();
  activeFileIndex.value = selectionList.value.indexOf(name) + 1;
  setStatus(`已创建 ${name}。`);
}

// ── 爬取链「从模组导入」（第 5 步 5b，上游 openClassSearchFrame/performClassSearch
//  同构）：向导（模组 ID + 类型 ID + 推断/图标/详查三档）→ 编排（crawl.ts）→ 结果
//  落盘并选中。进度只走面板内日志区 + 状态行（零 Toast，规格 §13-Q2）。 ──
interface LogLine {
  level: string;
  text: string;
}
const logLines = ref<LogLine[]>([]);
const logPane = useTemplateRef("logPane");
const crawlRunning = ref(false);
const crawlPaused = ref(false);
/** 队列阶段（推断/详查段）在跑：暂停只在此时真实可用——STEP 0/1 与 geticon 段无队列、
 *  无暂停钩子（上游同款）。2026-12-02 用户反馈「按钮忽隐忽现、表头跳动」：暂停钮改为
 *  **全程在场、非队列段禁用**，禁用原因由 title 承载（诚实 UI 由禁用态承担，而非隐藏）。 */
const crawlQueuePhase = ref(false);
/** 终止请求（偏离⑰）：编排层 shouldAbort 的信号源，startCrawl 每轮重置 */
const crawlAbortRequested = ref(false);
/** 日志面板三态：open（面板存在与否）/ collapsed（折叠态，破「占位 vs 消失」二选一） */
const crawlLogOpen = ref(false);
const crawlLogCollapsed = ref(false);
const crawlDeps: CrawlDeps = {
  network: {
    // silent=true：爬取失败反馈由日志区/状态行承载（零 Toast，规格 §13-Q2），
    // 不叠加网络层的站点级失败通知
    createRequest: (config, message) => props.parent.web.createRequest(config, message, true),
    hostname: props.parent.hostname,
  },
  configs: props.parent.configRepository,
  repo: repo,
};

/** 面板日志 sink：行数封顶 + 自动滚底（上游 LogPanel 同款形态，自绘实现） */
const crawlLogger: Logger = {
  log: (m) => pushCrawlLog("log", m),
  success: (m) => pushCrawlLog("success", m),
  warn: (m) => pushCrawlLog("warn", m),
  error: (m) => pushCrawlLog("error", m),
  fatal: (m) => pushCrawlLog("fatal", m),
  key: (m) => pushCrawlLog("key", m),
  scrollToBottom: () => scrollCrawlLog(),
};

/** 队列实例（推断/详查各一，上游同构——面板挂载即建、跨任务复用）：装配期创建，
 *  保证首次打开向导就能读到跨会话遗留的断点备份（懒创建下首轮 undefined，
 *  「检测到上次中断的任务」提示与丢弃钮在重载后的首次打开不显示——5b 潜伏）。
 *  暂停按钮与断点备份对齐同一实例。 */
const detailedQueue = new DetailedItemListRequestQueue(
  buildQueueContext(crawlDeps),
  "detailedRequestQueue",
  readCrawlPacing(props.parent.configRepository).maxConcurrent,
  readCrawlPacing(props.parent.configRepository).minInterval,
  crawlLogger,
);
const inferQueue = new InferItemListRequestQueue(
  buildQueueContext(crawlDeps),
  "inferRequestQueue",
  // 上游推断档固定 1000ms（比基类保守）；设置键只准更慢不准更快
  Math.max(readCrawlPacing(props.parent.configRepository).minInterval, 1000),
  crawlLogger,
);

function pushCrawlLog(level: string, text: string) {
  logLines.value.push({ level, text });
  if (logLines.value.length > 400) {
    logLines.value.splice(0, logLines.value.length - 400);
  }
  // 只在「钉住底部」时跟随；用户上翻查看历史时绝不强拉（2026-12-02 用户反馈）
  if (logStickToBottom.value) scrollCrawlLog();
}

function scrollCrawlLog() {
  void nextTick(() => {
    const pane = logPane.value;
    if (pane) pane.scrollTop = pane.scrollHeight;
  });
}

/**
 * 日志面板是否「钉住底部」：默认跟随最新一行；用户往上翻（距底变远）后置 false，
 * 新日志照常追加但不再抢滚动条；手动滚回底部（距底 < 24px 容差）自动恢复跟随。
 * 2026-12-02 用户反馈：任务运行中每来一条日志就把滚动条拉到底，等于无法回看。
 */
const logStickToBottom = ref(true);

function onCrawlLogScroll() {
  const pane = logPane.value;
  if (!pane) return;
  logStickToBottom.value = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 24;
}

/** 折叠/展开切换：展开时若仍处于跟随态，补一次滚底（折叠期间 v-show 隐藏，量不到高度） */
function toggleCrawlLogCollapsed() {
  crawlLogCollapsed.value = !crawlLogCollapsed.value;
  if (!crawlLogCollapsed.value && logStickToBottom.value) scrollCrawlLog();
}

/** 清空日志内容（面板保留）——与「关闭」（整块移除）语义分离 */
function clearCrawlLog() {
  logLines.value = [];
  logStickToBottom.value = true;
}

/** 移除日志面板（连同内容） */
function closeCrawlLog() {
  logLines.value = [];
  crawlLogOpen.value = false;
  crawlLogCollapsed.value = false;
}

function toggleCrawlPause() {
  if (!crawlRunning.value) return;
  // 任务里推断/详查两段顺序执行，任意时刻至多一个队列在跑；STEP 0/1 与 geticon 段
  // 无队列（短促或自有并发循环，上游同款无暂停），此处空收
  const active = [inferQueue, detailedQueue].filter((q) => !q.isIdle);
  if (!active.length) return;
  if (crawlPaused.value) {
    active.forEach((q) => q.resume());
    crawlPaused.value = false;
  } else {
    active.forEach((q) => q.pause());
    crawlPaused.value = true;
  }
  // 暂停态反馈走日志区头部提示（crawlRunning 提示文案随 crawlPaused 翻转），
  // 状态行留给任务结果——单一反馈通道各司其职
}

/** 终止当前任务（偏离⑰）：置位编排层 shouldAbort + 放行运行中队列（就地写终断点
 *  备份、排队请求哨兵弃单）。无确认弹窗——终止的代价只是任务停住，进度有断点备份
 *  兜底、可同模组同档接跑，按钮 title 已承载说明（破坏性动作警告属按钮自身）。 */
function onCrawlAbort() {
  if (!crawlRunning.value) return;
  crawlAbortRequested.value = true;
  [inferQueue, detailedQueue].forEach((q) => {
    if (!q.isIdle) q.abort();
  });
}

/** 向导：模组 ID + 类型 ID + 三档可选；有断点备份时附丢弃入口（继续 = 同 ID + 同档重跑）。
 *  推断/详查两备份独立在案：文案按在案者指路，丢弃按钮双清。 */
function onCrawlClick() {
  if (crawlRunning.value) return;
  const hasDetailedBackup = detailedQueue.backupManager.hasBackup();
  const hasInferBackup = inferQueue.backupManager.hasBackup();
  const backupNote = hasDetailedBackup
    ? `检测到上次中断的详查任务备份：用同一模组 ID 勾选「保存完整数据」执行即从断点接跑，无需重新抓取列表（推断档不会重跑）。`
    : hasInferBackup
      ? `检测到上次中断的推断任务备份：用同一模组 ID 勾选「访问潜在资料」执行即从断点接跑（接跑使用中断前的列表快照；模组/类型不符的遗留备份会在执行时自动丢弃）。`
      : "";
  void swal
    .fire({
      title: "从模组导入JSON",
      html: `<div class="mcmodder-jf-crawl mcmodder-quiet">
        <label class="mcmodder-jf-crawl-row">模组 ID（百科内数字 ID）
          <input class="form-control" id="mcmodder-jf-crawl-id" type="number" min="1" placeholder="例如 187" />
        </label>
        <label class="mcmodder-jf-crawl-row">资料类型 ID（留空默认 1 = 物品/方块）
          <input class="form-control" id="mcmodder-jf-crawl-type" type="number" min="1" placeholder="1" />
        </label>
        <label class="mcmodder-jf-crawl-check"><input type="checkbox" id="mcmodder-jf-crawl-infer" /> 访问潜在资料（推断隐藏资料——同一批添加的资料 ID 常夹在已知 ID 之间，区间两端交替探测；可捞到综合子资料超 100 与隐藏分类的漏网资料。逐 ID 探测，请先确认「爬取发包间隔」）</label>
        <label class="mcmodder-jf-crawl-check"><input type="checkbox" id="mcmodder-jf-crawl-geticon" /> 保存物品图标（Base64 进文件，体积显著增大）</label>
        <label class="mcmodder-jf-crawl-check"><input type="checkbox" id="mcmodder-jf-crawl-getall" /> 保存完整数据（逐个访问编辑页，请求量大——请先确认设置面板「爬取发包间隔」）</label>
        ${backupNote ? `<div class="mcmodder-jf-crawl-backup"><span id="mcmodder-jf-crawl-backup-note">${backupNote}</span><button type="button" class="mcmodder-jf-btn mcmodder-jf-crawl-discard" id="mcmodder-jf-crawl-discard">丢弃此备份</button></div>` : ""}
      </div>`,
      showCancelButton: true,
      confirmButtonText: "执行",
      cancelButtonText: "取消",
      focusConfirm: false,
      preConfirm: () => {
        const classID = Number(($("#mcmodder-jf-crawl-id").val() as string) ?? "");
        if (Number.isNaN(classID) || !classID) {
          setStatus("请输入一个合法的模组数字 ID ~", true);
          return false;
        }
        const typeRaw = ($("#mcmodder-jf-crawl-type").val() as string)?.trim() ?? "";
        const typeID = typeRaw ? Number(typeRaw) : 1;
        if (Number.isNaN(typeID) || typeID < 1) {
          setStatus("资料类型 ID 必须是正整数，请重新输入。", true);
          return false;
        }
        return {
          classID: classID,
          typeID: typeID,
          infer: ($("#mcmodder-jf-crawl-infer").prop("checked") as boolean) === true,
          geticon: ($("#mcmodder-jf-crawl-geticon").prop("checked") as boolean) === true,
          getall: ($("#mcmodder-jf-crawl-getall").prop("checked") as boolean) === true,
        };
      },
    })
    .then(
      (res: {
        value?:
          | {
              classID: number;
              typeID: number;
              infer: boolean;
              geticon: boolean;
              getall: boolean;
            }
          | boolean;
        isConfirmed?: boolean;
        dismiss?: unknown;
      }) => {
        const form = res.value;
        if (form && typeof form === "object") {
          void startCrawl(form);
        }
      },
    );
  // 丢弃断点备份：自绘钮（站点 swal 7.21.0 无 showDenyButton——那是 swal2 v9 API，
  // 5b 的丢弃入口实际从未渲染过，2026-12-01 探针 B1 钓出）。swal fire 同步渲染 DOM，
  // 此处直接绑定；双清两队列，提示块就地更新。
  $("#mcmodder-jf-crawl-discard").on("click", () => {
    let dropped = false;
    if (detailedQueue.backupManager.hasBackup()) {
      detailedQueue.backupManager.clear();
      dropped = true;
    }
    if (inferQueue.backupManager.hasBackup()) {
      inferQueue.backupManager.clear();
      dropped = true;
    }
    if (dropped) {
      $("#mcmodder-jf-crawl-backup-note").text("备份已丢弃。执行将按新任务完整抓取。");
      $("#mcmodder-jf-crawl-discard").prop("disabled", true);
      setStatus("已丢弃爬取断点备份。");
    }
  });
}

async function startCrawl(form: {
  classID: number;
  typeID: number;
  infer: boolean;
  geticon: boolean;
  getall: boolean;
}) {
  if (crawlRunning.value) return;
  const pacing = readCrawlPacing(props.parent.configRepository);
  // 实例装配期已建（见上），这里只随设置键的最新值校准节奏
  detailedQueue.maxConcurrent = pacing.maxConcurrent;
  detailedQueue.minInterval = pacing.minInterval;
  inferQueue.minInterval = Math.max(pacing.minInterval, 1000);
  crawlRunning.value = true;
  crawlPaused.value = false;
  crawlQueuePhase.value = false;
  crawlAbortRequested.value = false;
  crawlLogOpen.value = true;
  crawlLogCollapsed.value = false;
  // 新任务：日志面板回到跟随态（上一任务用户可能上翻过）
  logStickToBottom.value = true;
  const startTime = Date.now();
  crawlLogger.key("任务已创建，请等待执行结束，期间请勿关闭当前标签页。");
  try {
    const outcome = await runModImport(crawlDeps, {
      config: {
        classID: form.classID,
        typeID: form.typeID,
        infer: form.infer,
        getall: form.getall,
        geticon: form.geticon,
      },
      logger: crawlLogger,
      detailedQueue: detailedQueue,
      inferQueue: inferQueue,
      onQueuePhase: (active) => {
        crawlQueuePhase.value = active;
        if (!active) crawlPaused.value = false;
      },
      shouldAbort: () => crawlAbortRequested.value,
      existingFileNames: selectionList.value,
    });
    if (outcome) {
      await refreshSelection();
      const index = selectionList.value.indexOf(outcome.fileName);
      if (index >= 0 && !table.value?.unsaved) {
        activeFileIndex.value = index + 1;
        setStatus(
          `已导入 ${outcome.fileName}（${outcome.itemList.length} 行；模组页标注 ${outcome.maxNumber} 条，差值核对见日志）。`,
        );
      } else {
        setStatus(
          `已导入 ${outcome.fileName}（${outcome.itemList.length} 行；当前表格有未保存改动，未自动切换）。`,
        );
      }
    } else if (crawlAbortRequested.value) {
      setStatus("爬取任务已终止：未保存文件（如有断点备份，同模组同档位执行可接跑）。");
    }
  } catch (error) {
    crawlLogger.fatal(String(error));
    console.error(error);
    setStatus(`爬取任务失败：${String(error)}。详情见日志与控制台。`, true);
  } finally {
    crawlRunning.value = false;
    crawlPaused.value = false;
    crawlQueuePhase.value = false;
    // 日志面板不自动收起：任务结束恰是用户回看日志的注意力峰值（末尾汇总/报错），
    // 自动折叠 = 界面在无输入时替用户做内容决策。收起/关闭始终是用户的一次点击
    //（2026-12-01 用户 UX 复核裁定：掌控感优先）
    crawlLogger.key(`任务已结束，耗时 ${Utils.getFormattedTime(Date.now() - startTime)}。`);
  }
}

async function onSave() {
  const name = activeFileName.value;
  if (!name) return;
  if (!table.value!.unsaved) {
    setStatus("当前没有需要保存的改动。");
    return;
  }
  try {
    // 改动格数与完整行数据在 saveAll 前读取（写盘失败时保留 edited 与 unsaved 状态不丢）
    const changed = table.value!.getEditedCellCount();
    const rows = table.value!.getAllEditorData();
    await repo.write(name, rows);
    table.value!.saveAll();
    setStatus(`已保存 ${name}：改动 ${changed} 格 / 全表 ${rows.length} 行。`);
  } catch (error) {
    console.error("[JSON导入辅助] 保存失败：", error);
    setStatus(`保存 ${name} 失败：${String(error)}。详情见控制台。`, true);
  }
}

function onRename() {
  const name = activeFileName.value;
  if (!name || table.value!.unsaved) return;
  void swal.fire({
    title: "重命名当前文件",
    html: `将 <b>${Utils.escapeHTML(name)}</b> 重命名为 <input class="form-control" id="mcmodder-jf-rename-input"><div id="mcmodder-jf-rename-err" style="color:var(--mcmodder-color-danger,#d9534f);font-size:12px;margin-top:6px;"></div>`,
    showCancelButton: true,
    preConfirm: async () => {
      const errBox = $("#mcmodder-jf-rename-err");
      errBox.text("");
      const raw = ($("#mcmodder-jf-rename-input").val() as string)?.trim() ?? "";
      if (!raw) {
        errBox.text("文件名不能为空");
        return false;
      }
      const rest = selectionList.value.filter((f) => f !== name);
      const newName = getUniqueRegulatedFileName(raw, rest);
      if (newName === name) return;
      const data = (await repo.read(name)) ?? [];
      try {
        await repo.createFile(newName);
        await repo.write(newName, data);
      } catch (error) {
        await repo.deleteFile(newName).catch(() => {});
        console.error("[JSON导入辅助] 重命名写入失败：", error);
        errBox.text(`写入新文件失败：${String(error)}（原文件已保留）`);
        setStatus(`重命名 ${name} 失败：写入新文件报错，原文件未受影响。`, true);
        return false;
      }
      try {
        await repo.deleteFile(name);
      } catch (error) {
        console.error("[JSON导入辅助] 重命名删除旧文件失败：", error);
        await refreshSelection();
        const nextIndex = selectionList.value.indexOf(newName);
        if (nextIndex >= 0) activeFileIndex.value = nextIndex + 1;
        setStatus(`已保存副本 ${newName}，但删除旧文件 ${name} 失败，请手动清理。`, true);
        return;
      }
      await refreshSelection();
      const nextIndex = selectionList.value.indexOf(newName);
      if (nextIndex >= 0) {
        activeFileIndex.value = nextIndex + 1;
      } else {
        activeFileName.value = newName;
      }
      setStatus(`已重命名 ${name} → ${newName}。`);
    },
  });
  const renameInput = $("#mcmodder-jf-rename-input");
  if (renameInput.length) {
    renameInput.val(name);
    (renameInput.get(0) as HTMLInputElement | undefined)?.select();
  }
}

function onExport() {
  const name = activeFileName.value;
  if (!name) return;
  const rows = table.value!.getAllData();
  Utils.saveFile(name, exportItemsNdjson(rows));
  setStatus(`已导出 ${name}（${rows.length} 行）到浏览器下载。`);
}

function onDelete() {
  const name = activeFileName.value;
  if (!name) return;
  const rowCount = table.value!.getAllData().length;
  void swal
    .fire({
      title: "删除确认",
      text: `将删除本地存储的 ${name}（${rowCount} 行），此操作不可逆。`,
      showCancelButton: true,
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      confirmButtonColor: "var(--mcmodder-color-danger, #d9534f)",
    })
    .then(async (res: { value: boolean }) => {
      if (!res.value) return;
      // 删除失败（IDB 事务失败/配额）时文件仍在库里：不能再走后面的「重置 + 成功提示」
      // 流程，否则状态行会谎报已删除（上游 2026-12-01 `29a6e4e` 同款修法，Lite 侧此前漏了）
      try {
        await repo.deleteFile(name);
      } catch (error) {
        console.error("[JSON导入辅助] 删除文件失败：", error);
        setStatus(`删除 ${name} 失败：存储层报错，文件仍在。详情见控制台。`, true);
        return;
      }
      activeFileIndex.value = 0;
      await refreshSelection();
      setStatus(`已删除 ${name}。`);
    });
}

/** 第 6 步前门提交（规格 JSON-GUI-SPEC §15.1，上游 manualSubmitRow 同构）：行数据 →
 *  导出投影 → interact 槽 → 编辑页带参开页。脚本只开页填充、**永不代提交**——发布
 *  动作是用户在编辑页亲手保存（2026-11-30 用户红线；上游批量「提交所有改动至百科」
 *  是假按钮——批量队列在其源码中本就被注释——不移植）。 */
async function submitRowToEditor(index: number) {
  const data = table.value!.getData(index);
  const payload = JSON.stringify(convertToImportableFormat(data));
  let url: string;
  if (data.id) {
    url = `${props.parent.hostname}/item/edit/${data.id}/`;
  } else {
    // 新资料路径：模组 ID 取行上 classID，退而取文件名首段（上游 <modID>- 命名约定，
    // Lite 语料文件名通常不带——落到 swal 问询），再无则问用户
    let modID = data.classID || Number(activeFileName.value.split("-")[0]);
    if (!modID) {
      await swal.fire({
        title: "送入编辑页填充",
        html: `此行没有百科资料 ID，将在「新建资料」页填充。请输入目标模组的百科内数字 ID...<input class="form-control" id="mcmodder-jf-submit-classid">`,
        showCancelButton: true,
        confirmButtonText: "继续",
        cancelButtonText: "取消",
        preConfirm: () => {
          const input = Number(($("#mcmodder-jf-submit-classid").val() as string) ?? "");
          if (Number.isNaN(input) || !input) {
            setStatus("模组 ID 必须是正整数，请重新操作。", true);
            return false;
          }
          modID = input;
          return true;
        },
      });
    }
    if (!modID) return; // 用户取消，不落任何状态
    url = `${props.parent.hostname}/item/add/${modID}/`;
  }
  const interactID = props.parent.configRepository.setInteract(payload);
  GM_openInTab(`${url}?i=${interactID}`, { active: true });
  setStatus(`已在新标签页打开 ${url} 并载入该行数据（只填充，不自动保存）。`);
}

/** 行右键菜单条目。列集切换经 `:key` 重挂载 GenericTable 会重建内置菜单，故 watch
 *  表引用随挂载/重挂载补挂（子组件 onMounted 先于 ref 赋值，时序安全） */
function registerRowMenu() {
  table.value?.contextMenu?.addItem({
    key: "manualSubmitRow",
    text: "送入编辑页填充",
    displayRule: (e) => {
      const index = table.value!.getElementIndex(e.target);
      return !!(index >= 0 && props.parent.currentUID);
    },
    callback: (e) => submitRowToEditor(table.value!.getElementIndex(e.target)),
  });
}
watch(table, () => registerRowMenu());

// ── 表格列与行内编辑（M0 列集：爬取专属列 itemType/branch/relation 不在内）──
// 列集两档：「标准列」= 一屏可读的五列信息面；「更多列」= 全字段（含种类/元数据/
// 堆叠/耐久），横向滚动换信息密度。偏好持久化于 jfShowAllColumns（内部键）。
const allColumns: ColumnOptionsInitializer<Item> = {
  smallIcon: ["图标", TableUtils.DISPLAYRULE_IMAGE_BASE64],
  id: ["资料 ID", TableUtils.DISPLAYRULE_LINK_ITEM],
  relation: ["关联", relationDisplay],
  name: ["主要名称", Utils.getFormattedCodeDecoratedHTML],
  englishName: ["次要名称", Utils.getFormattedCodeDecoratedHTML],
  creativeTabName: ["分类", absentOrValue],
  registerName: ["注册名", TableUtils.DISPLAYRULE_MONOSPACE],
  type: ["种类", absentOrValue],
  metadata: ["元数据", metadataDisplay],
  maxStackSize: ["最大堆叠", maxStackSizeDisplay],
  maxDurability: ["最大耐久", maxDurabilityDisplay],
  OredictList: ["矿物词典", oredictBadges],
  branch: ["分支", absentOrValue],
};
const standardColumnKeys = ["smallIcon", "name", "englishName", "registerName", "OredictList"];

const showAllColumns = ref(props.parent.configRepository.getSettings("jfShowAllColumns") === true);
const fileRange = computed(() => {
  return Object.fromEntries([
    [0, "选择一个JSON文件"],
    ...selectionList.value.map((filename, index) => [index + 1, filename]),
  ]) as Record<number, string>;
});

/** 列集切换通过 :key 重挂载完成（GenericTable 的列配置在挂载时定格）；
 *  数据行在翻转前捕获、重挂载后回填，避免表格清空。 */
async function toggleColumns() {
  if (table.value!.unsaved) {
    setStatus("切换列集前请先保存改动。", true);
    return;
  }
  const rows = table.value!.getAllData();
  showAllColumns.value = !showAllColumns.value;
  props.parent.configRepository.setSettings("jfShowAllColumns", showAllColumns.value);
  await nextTick();
  table.value?.setAllData(rows);
}

const columnOptions = computed<ColumnOptionsInitializer<Item>>(() => {
  const keys: string[] = showAllColumns.value ? Object.keys(allColumns) : standardColumnKeys;
  return Object.fromEntries(
    keys.map((key) => [key, allColumns[key as keyof Item]]),
  ) as ColumnOptionsInitializer<Item>;
});

// ── 矿词渐进披露（2026-11-29 二次裁定）：原子化徽标独占行，多矿词条目把行高纵向
// 撑爆，信息密度真机实证不可接受。默认精简 = 首枚徽标 + 「+n」计数片，余量经悬停
// 弹层直出（一等公民通道——Popover 机件，非已废的原生 title 气泡）；工具栏
// 「矿词全显/精简」切换，内部键 jfOredictFull 持久化。oredictFull 在 GenericTable
// 的渲染效应内被读取（renderUnit → oredictBadges），切换即全表徽标重算，无需重挂。 */
const oredictFull = ref(props.parent.configRepository.getSettings("jfOredictFull") === true);
function toggleOredictFull() {
  oredictFull.value = !oredictFull.value;
  props.parent.configRepository.setSettings("jfOredictFull", oredictFull.value);
}

/** 单元格截断开关（内部键 jfCellTruncate 持久化，缺省开 = 两套列集的既定密度）：
 *  截断 = 省略号一屏可读；完整展示 = 换行铺开、横向滚动承接。关联/矿词列恒豁免。 */
const cellTruncate = ref(props.parent.configRepository.getSettings("jfCellTruncate") !== false);
function toggleCellTruncate() {
  cellTruncate.value = !cellTruncate.value;
  props.parent.configRepository.setSettings("jfCellTruncate", cellTruncate.value);
}

/* ─── 分段控件入口（2026-12-02 用户反馈「三个钮三种口径」后重做）─────────────────
 * 三组都是「两个命名模式之间选」，不是开关，故用分段：两档都可见、当前档高亮
 * （`.mcmodder-jf-seg-item.on`）、文案固定不随状态变化。点当前档是**无操作**——
 * 否则「点已是该模式的档」会误触发一次切换（列集那条还会白重挂一次表格）。 */
async function setColumnMode(allColumnsMode: boolean) {
  if (allColumnsMode === showAllColumns.value) return;
  await toggleColumns();
}

function setOredictFull(full: boolean) {
  if (full === oredictFull.value) return;
  toggleOredictFull();
}

function setCellTruncateMode(truncate: boolean) {
  if (truncate === cellTruncate.value) return;
  toggleCellTruncate();
}

// ── WASD 滚动（2026-12-01 用户提案，设置键 jfWasdScroll 缺省关——公开发布面不制
// 造冲击，2026-12-01 用户裁定；自己开一次即持久）：左手 WASD + 右手
// 鼠标的双 手协同——W/S 页面纵滚、A/D 表格横滚（「更多列」的横向浏览），方向键行为
// 不受影响，按住连发是 keydown 原生行为。闸门三道：焦点在可编辑元素（打字优先）、
// swal 弹层在开（背后的表格不偷滚）、设置关。本页为整页劫持的自绘 GUI，裸字母
// WASD 无任何站点/浏览器绑定，冲突面为零（AGENTS 快捷键纪律已核）。 ──
const wasdScroll = ref(props.parent.configRepository.getSettings("jfWasdScroll") === true);
const tableWrap = useTemplateRef("tableWrap");

function onWasdKeydown(e: KeyboardEvent) {
  if (!wasdScroll.value) return;
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      target.isContentEditable)
  ) {
    return;
  }
  if (document.querySelector(".swal2-container")) return;
  const step = () => {
    switch (e.key.toLowerCase()) {
      case "w":
        // 2026-12-02 工作区化：页面本身不再滚动，纵滚目标是表格滚动框
        return tableWrap.value?.scrollBy({ top: -120 });
      case "s":
        return tableWrap.value?.scrollBy({ top: 120 });
      case "a":
        return tableWrap.value?.scrollBy({ left: -180 });
      case "d":
        return tableWrap.value?.scrollBy({ left: 180 });
      default:
        return undefined;
    }
  };
  step();
}

// ── 工作区骨架（2026-12-02 P0，规格 Repos\JSON-TABLE-WORKSPACE-SPEC.md）——表格装进
// 固定高度的滚动框：表头钉在框顶（CSS sticky）、工具栏留在框外常驻、页面本身不再滚动。
// 高度按「视口 − 框顶 − 16」实时算（站点导航/日志面板/状态行都会改变框顶），下限 240px
// ——窗口极矮时宁可让页面滚，也不把表格挤成一条缝。 ──
const showBackToTop = ref(false);

/** 滚动处理经 rAF 合并：一帧内的多次滚动事件只量一次布局、只写一次状态 */
let scrollRaf = 0;
function onTableScroll() {
  if (scrollRaf) return;
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    const wrap = tableWrap.value;
    if (!wrap) return;
    showBackToTop.value = wrap.scrollTop > 400;
    syncOverlayScrollbarClass();
    // 悬停弹层是 absolute + 文档坐标定位，锚点随内容移动后位置即失效——一滚就收，
    // 比让它追着锚点跑更稳（弹层覆盖的是「看一眼」场景，不是「边滚边看」）
    dismissJfPopover();
  });
}

function scrollTableToTop() {
  tableWrap.value?.scrollTo({ top: 0, behavior: "smooth" });
}

function updateTableHeight() {
  const wrap = tableWrap.value;
  if (!wrap) return;
  const top = wrap.getBoundingClientRect().top;
  // 底部留 40px：抵消 fieldset 与 .center 的下边距，否则整页会多出一条滚动
  const height = Math.max(240, Math.min(window.innerHeight - top - 40, window.innerHeight - 120));
  wrap.style.maxHeight = `${Math.round(height)}px`;
  syncOverlayScrollbarClass();
}

/**
 * 覆盖式滚动条（Firefox/Zen 默认形态）画在内容之上，会压过粘性表头右缘——给滚动框
 * 留 12px 内边距避让；经典占位滚动条（offsetWidth − clientWidth > 0）本身不重叠，不加，
 * 免得白留一条缝。溢出状态随文件/数据变化，滚动时也顺带重算（纯 class 切换，便宜）。
 */
function syncOverlayScrollbarClass() {
  const wrap = tableWrap.value;
  if (!wrap) return;
  const overflowing = wrap.scrollHeight > wrap.clientHeight + 1;
  const overlay = wrap.offsetWidth - wrap.clientWidth <= 1;
  wrap.classList.toggle("mcmodder-jf-overlay-scroll", overflowing && overlay);
}

// 日志面板开合、状态行出现/消失、列集切换都会改变框顶或框内高度语义 → 重算
watch([crawlLogOpen, crawlLogCollapsed, statusText, showAllColumns], () => {
  void nextTick(updateTableHeight);
});

// ── 页内搜索（P1，2026-12-02，规格 §3）：跳转式，不改数据、不过滤行 ──
const searchQuery = ref("");
/** 命中行索引（升序）；空 = 无搜索 */
const searchHits = ref<number[]>([]);
/** 当前命中在 searchHits 里的下标；-1 = 尚未跳转 */
const searchIndex = ref(-1);
const searchInput = useTemplateRef("searchInput");
/** 拼音匹配 opt-in（面板键 jfSearchPinyin，默认关；2026-12-02 用户裁定） */
const searchPinyin = ref(props.parent.configRepository.getSettings("jfSearchPinyin") === true);
const searchCountText = computed(() =>
  searchQuery.value.trim()
    ? `${searchHits.value.length ? searchIndex.value + 1 : 0}/${searchHits.value.length}`
    : "",
);
const SEARCH_FIELDS: (keyof Item)[] = ["id", "name", "englishName", "registerName", "OredictList"];

function rowMatchesQuery(row: Item, q: string) {
  for (const key of SEARCH_FIELDS) {
    const raw = row[key];
    if (raw === undefined || raw === null || raw === "") continue;
    const text = String(raw);
    if (text.toLowerCase().includes(q)) return true;
    if (searchPinyin.value && Pinyin.match(text, q)) return true;
  }
  return false;
}

function clearSearchMarks() {
  document
    .querySelectorAll(
      "#mcmodder-jf-table .mcmodder-jf-hit, #mcmodder-jf-table .mcmodder-jf-hit-current",
    )
    .forEach((el) => el.classList.remove("mcmodder-jf-hit", "mcmodder-jf-hit-current"));
}

function runSearch() {
  clearSearchMarks();
  searchHits.value = [];
  searchIndex.value = -1;
  const q = searchQuery.value.trim().toLowerCase();
  if (!q || !table.value) return;
  const hits: number[] = [];
  table.value.getAllData().forEach((row, i) => {
    if (rowMatchesQuery(row, q)) hits.push(i);
  });
  searchHits.value = hits;
  hits.forEach((i) => {
    document
      .querySelector(`#mcmodder-jf-table tbody tr[data-index="${i}"]`)
      ?.classList.add("mcmodder-jf-hit");
  });
  if (hits.length) jumpToHit(0);
}

/** 跳转到第 target 个命中（循环）；行定位走 GenericTable.scrollTo——P0 起容器感知 */
function jumpToHit(target: number) {
  const n = searchHits.value.length;
  if (!n) return;
  searchIndex.value = ((target % n) + n) % n;
  const index = searchHits.value[searchIndex.value]!;
  table.value?.scrollTo(index);
  document
    .querySelectorAll("#mcmodder-jf-table .mcmodder-jf-hit-current")
    .forEach((el) => el.classList.remove("mcmodder-jf-hit-current"));
  document
    .querySelector(`#mcmodder-jf-table tbody tr[data-index="${index}"]`)
    ?.classList.add("mcmodder-jf-hit-current");
}

function onSearchInput(e: Event) {
  searchQuery.value = (e.target as HTMLInputElement).value;
  runSearch();
}

function onSearchKeydown(e: KeyboardEvent) {
  if (e.key === "Enter") {
    e.preventDefault();
    if (searchHits.value.length) jumpToHit(searchIndex.value + (e.shiftKey ? -1 : 1));
  } else if (e.key === "Escape") {
    e.preventDefault();
    resetSearch();
    searchInput.value?.blur();
  }
}

function resetSearch() {
  searchQuery.value = "";
  searchHits.value = [];
  searchIndex.value = -1;
  clearSearchMarks();
}

/** 全局 `/` 聚焦搜索框：焦点在可编辑元素 / 弹窗打开时不劫持（快捷键纪律同 WASD） */
function onGlobalSlash(e: KeyboardEvent) {
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      target.isContentEditable)
  ) {
    return;
  }
  if (document.querySelector(".swal2-container")) return;
  e.preventDefault();
  searchInput.value?.focus();
}

// 换文件 / 换列集（重挂载）后搜索状态与高亮都失效，统一复位
watch([activeFileName, showAllColumns], () => resetSearch());

function parseOredictEntries(data: string) {
  return parseOredictList(data); // 数据面单源（4e31a74 容错解析：缺括号/逗号后空格均可）
}

/** 缺席标记 ∅：全部数据列统一的缺席语言（2026-12-01 用户裁定——此前元数据/矿物词典
 *  空值经 DISPLAYRULE_NUMBER null + rawContent 回落呈空白，与种类/最大耐久的 ∅ 不一致）。
 *  必须**直接产出 ∅ HTML** 而非返 null：渲染机器对 null 会 `?? rawContent` 回落原始值上屏。 */
const EMPTY_MARK = '<span class="text-muted">∅</span>';

/** 值缺席（undefined/null/空串）→ ∅；其余原样（含 0——显式写出的 0 是数据，如实展示） */
function absentOrValue(v: unknown) {
  return v === undefined || v === null || v === "" ? EMPTY_MARK : (v as string);
}

/** 最大堆叠：0 ≡ 不适用（综合父资料等非具体物品行；Minecraft 堆叠下限为 1）≡ 缺席
 *  → ∅，与最大耐久同款裁定（显示层归 ∅，数据/导出字节不动，2026-12-01 用户裁定）。 */
function maxStackSizeDisplay(v: number | undefined) {
  return v ? Number(v).toLocaleString() : EMPTY_MARK;
}

/** 最大耐久：0 ≡ 不可损耗 ≡ 字段缺席（Minecraft 语义），显示层归入 ∅——数据与导出
 *  字节不动（LMS 导出器给全部物品写显式 0，2026-11-29 用户裁定）。 */
function maxDurabilityDisplay(v: number | undefined) {
  return v ? Number(v).toLocaleString() : EMPTY_MARK;
}

/** 元数据：缺席 → ∅；导出器显式写出的 0 如实展示（数字 0 是数据） */
function metadataDisplay(v: number | string | undefined) {
  return v === undefined || v === null || v === "" ? EMPTY_MARK : String(v);
}

/** 关联列（纯展示多字段综合，上游 relation 列逐字移植）：标记词 = 主题 accent 色
 *  （2026-12-01 用户裁定——上游固定色 #15f/#f51 在自定义主题下会打架，Lite 走主题
 *  响应式 accent；合并/综合的区分语义在文字本身）；跳转 = 表内 goto（GenericTable
 *  的 mcmodder-table-goto 委托：定位到父/子行并滚动），非外链；父资料 = 加粗 +
 *  计数弱化（text-muted 站点词汇）；无关联 → ∅。
 *  注意 TableDisplayRule 签名 (unit, row)：多字段综合取第二参的行对象 */
function relationDisplay(_unit: unknown, row: Partial<Item>) {
  const goto = (id: number | undefined) =>
    `<a href="javascript:void(0)" class="mcmodder-table-goto" data-goto-key="id" data-goto-value="${id}">${id}</a>`;
  if (row.generalParent) {
    return `<span class="mcmodder-general"><strong>综合父资料</strong></span> <span class="text-muted">(${row.generalNum ?? "?"})</span>`;
  }
  if (row.generalTo) {
    return `<span class="mcmodder-general">综合</span>至 ${goto(row.generalTo)}`;
  }
  if (row.jumpTo) {
    return `<span class="mcmodder-jump">合并</span>至 ${goto(row.jumpTo)}`;
  }
  return EMPTY_MARK;
}

/** 矿物词典徽标：仅识别方括号包裹的旧形态（"c:a,c:b" 直出文本，上游同款）。
 *  两档展示：精简（默认）= 首枚 + 「+n」，余量悬停弹层；全显 = 全条目直出。
 *  每个徽标包成 `.mcmodder-jf-oredict-unit`：单元整体换行（全显档多枚之间可折行），
 *  徽标内部永不折行、超宽走省略号——2026-12-02 用户反馈「更多列下「+n」独占一行、
 *  长词条被逐字切碎」，布局契约由该单元的 CSS 承担。 */
function oredictUnitHTML(inner: string) {
  return `<span class="mcmodder-jf-oredict-unit">${inner}</span>`;
}

function oredictBadges(data: string | undefined) {
  if (!data || data.charAt(0) !== "[") return data || EMPTY_MARK;
  const entries = parseOredictEntries(data);
  if (oredictFull.value || entries.length <= 1) {
    return entries.map((entry) => oredictUnitHTML(Utils.oredictBadgeHTML(entry))).join("");
  }
  return oredictUnitHTML(
    Utils.oredictBadgeHTML(entries[0]) +
      `<span class="mcmodder-jf-oredict-more">+${entries.length - 1}</span>`,
  );
}

// 悬停弹层（body 级委托，行重渲染不丢监听；pointerover 单事件覆盖全部进出路径），
// 两类内容一个宿主：① 矿词格（精简档）→ 折叠余量徽标弹层；② 其余数据格 → 省略号
// 真截断时浮出原始值完整文本（更多列的窄列与窄窗标准列同受益；完整值原设计走
// 双击编辑可见——为看一眼进编辑态代价失衡，2026-11-29 真机报告）。
// 200ms 开启延迟防扫表乱飞；关闭走 300ms 引信（首次踩出弹层+锚点区域才上膛，
// 回到区域内即解除）——锚点→弹层的 4px margin 过缝与「移入弹层去滚动」都需要
// 这道宽限，否则长列表的内部滚动条永远够不着（2026-11-29 真机报告）。
// 300ms 与 PopoverController 悬停机器同参。
const {
  visible: jfPopoverVisible,
  popoverProps,
  applyOption,
  close: closeJfPopover,
  getPopoverElement,
} = usePopoverHost({ maxHeight: 320 });
const jfPopoverKind = ref<"" | "oredict" | "text">("");
const jfPopoverEntries = ref<string[]>([]);
const jfPopoverText = ref("");
let jfPopoverTimer: number | undefined;
let jfPopoverCloseFuse: number | undefined;

function cancelJfPopoverCloseFuse() {
  window.clearTimeout(jfPopoverCloseFuse);
  jfPopoverCloseFuse = undefined;
}

function dismissJfPopover() {
  window.clearTimeout(jfPopoverTimer);
  cancelJfPopoverCloseFuse();
  if (jfPopoverVisible.value) {
    closeJfPopover();
    jfPopoverKind.value = "";
  }
}

/** 解算某格的弹层内容（写入 kind/entries/text），无可弹内容返回 null。
 *  矿词格：精简档的折叠余量；其余格：省略号真截断（scrollWidth 门）时浮出原始值
 *  完整文本——未截断格不打扰，data: 载荷（图标 base64）跳过。 */
function resolveJfPopoverContent(td: HTMLElement): "oredict" | "text" | null {
  const index = Number(td.closest("tr")?.getAttribute("data-index"));
  if (Number.isNaN(index)) return null;
  const data = table.value!.getRowData(index)?.content;
  if (!data) return null;
  if (td.dataset.key === "OredictList") {
    const raw = data.OredictList;
    if (typeof raw !== "string" || raw.charAt(0) !== "[") return null;
    const entries = parseOredictEntries(raw);
    if (!entries.length) return null;
    // 两路触发共用同一弹层：① 精简档的折叠余量（>1 条）；② 真截断——单条目长词条，
    // 或全显档里某个徽标被省略号裁掉（2026-12-02 徽标单元化后新增的形态）
    const folded = !oredictFull.value && entries.length > 1;
    const clipped = [...td.querySelectorAll<HTMLElement>("a.mcmodder-jf-oredict")].some(
      (a) => a.scrollWidth > a.clientWidth + 1,
    );
    if (!folded && !clipped) return null;
    jfPopoverEntries.value = entries;
    jfPopoverKind.value = "oredict";
    return "oredict";
  }
  const inner = td.querySelector<HTMLElement>(":scope > div");
  if (!inner || inner.scrollWidth <= inner.clientWidth + 1) return null;
  const raw = (data as unknown as Record<string, unknown>)[td.dataset.key ?? ""];
  if (raw === undefined || raw === null || raw === "") return null;
  const text = String(raw);
  if (!text || text.startsWith("data:")) return null; // 图标 base64 等非文本载荷
  jfPopoverText.value = text;
  jfPopoverKind.value = "text";
  return "text";
}

function onBodyPointerOver(e: PointerEvent) {
  const target = e.target as HTMLElement;
  // 弹层内部（含滚动条与链接）：取消待开的换格与关闭引信，保持现状——长列表
  // 内部滚动因此可达
  if (getPopoverElement()?.contains(target)) {
    window.clearTimeout(jfPopoverTimer);
    cancelJfPopoverCloseFuse();
    return;
  }
  // 正在编辑的单元格：立即让位（此处无过渡需求）
  if (target.closest?.(".mcmodder-table-input")) {
    dismissJfPopover();
    return;
  }
  const td = target.closest?.("td[data-key]") as HTMLElement | null;
  // 非数据格（工具栏/表头/边距等）：取消待开，300ms 关闭引信上膛
  //（首次踩出弹层+锚点区域才上膛，区内反复路过不重置）
  if (!td) {
    window.clearTimeout(jfPopoverTimer);
    if (jfPopoverCloseFuse === undefined) {
      jfPopoverCloseFuse = window.setTimeout(() => {
        jfPopoverCloseFuse = undefined;
        dismissJfPopover();
      }, 300);
    }
    return;
  }
  // 数据格：解除引信
  cancelJfPopoverCloseFuse();
  if (popoverProps.anchorElement === td && jfPopoverVisible.value) return; // 同格内移动
  // 换格：旧弹层暂留不闪断，200ms 后原位换锚换内容；若期间移入旧弹层会被取消
  //（锚点→弹层过缝时 pointerover 短暂落在下一行格上，正是靠这道取消保住原弹层）
  window.clearTimeout(jfPopoverTimer);
  jfPopoverTimer = window.setTimeout(() => {
    if (!resolveJfPopoverContent(td)) {
      dismissJfPopover(); // 目标格无弹层内容：旧弹层收场
      return;
    }
    applyOption({ anchorElement: td });
    jfPopoverVisible.value = true;
  }, 200);
}

function onBodyDblclick() {
  dismissJfPopover(); // 双击进入编辑：弹层让位
}

const editConfigs: EditOptionsInitializer<Item> = {
  id: { type: "number" },
  itemType: { type: "number", optional: true },
  classID: { type: "number" },
  classAbbr: null,
  className: null,
  classEname: null,
  registerName: { type: "text", optional: true },
  metadata: { type: "number", optional: true },
  smallIcon: { type: "text", optional: true },
  largeIcon: { type: "text", optional: true },
  name: { type: "text" },
  englishName: { type: "text", optional: true },
  creativeTabName: { type: "text", optional: true },
  branch: null,
  type: { type: "text", optional: true },
  jumpTo: null,
  jumpParent: null,
  generalTo: null,
  generalParent: null,
  generalNum: null,
  OredictList: { type: "text", optional: true },
  harvestTools: null,
  maxStackSize: { type: "number", optional: true },
  maxDurability: { type: "number", optional: true },
  content: null,
};
</script>

<style lang="css">
/* 布局类零配色：mcmodder-jf-* 只承载间距/对齐/宽度；颜色继承站点词汇与 base.css
   夜间表（规格 §5.3）。表格行观感逐字继承 VersionHelper 的 #mcmodder-version-menu
   段，实例 id 换为本表。 */
/* 工作区骨架（2026-12-02 P0）：frame 提供定位上下文（回顶部钮不随内容滚走），
   wrap 同时承担纵横两向滚动；高度由 JS 按视口写入 inline max-height（见 updateTableHeight）。 */
.mcmodder-jf-table-frame {
  position: relative;
}
.mcmodder-jf-table-wrap {
  overflow: auto;
}
.mcmodder-jf-table-wrap table {
  width: 100%;
  /* fixed 布局：列宽由表头声明、内容在格内折行——横向滚动从机制上不可能
     （auto 布局下 td 的 max-width 被 Firefox 无视，长注册名/徽标链曾撑爆整表） */
  table-layout: fixed;
}
/* base.css 给 .mcmodder-table 的 overflow:hidden 会让 Chromium 把 sticky 表头钉在
   表格自身（不随外层滚动框生效，双引擎实测）——JSON 表改为 visible，作用域限定本表 */
#mcmodder-jf-table table.mcmodder-table {
  overflow: visible;
}
/* 中文表头（元数据/最大堆叠/最大耐久）列窄时不允许逐字竖排；表头钉在滚动框顶部。
   底色必须不透明（2026-12-02 用户裁定优先可读性）——行滚到表头下不会透出；
   collapse 布局下 sticky 表头的下边框会被滚走，用内阴影替代 */
#mcmodder-jf-table thead th {
  position: sticky;
  top: 0;
  z-index: 3;
  /* 表头垫到与行高齐平（约 44px）：行高 45px > 表头高度时，被遮住的行会在表头
     下缘露出半截文字，看起来像「双表头」——表头与行高齐平后只露行底边 */
  padding: 12px 8px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  color: var(--mcmodder-quiet-text-secondary);
  background: var(--mcmodder-color-background, #fff);
  background: color-mix(
    in srgb,
    var(--mcmodder-color-background, #fff) 94%,
    var(--mcmodder-color-text, #000) 6%
  );
  box-shadow: inset 0 -1px 0 var(--mcmodder-quiet-line);
}
/* 回顶部：框内右下浮动（工具栏塞不下，2026-12-02 用户裁定），滚动超过 400px 才出现 */
.mcmodder-jf-topbtn {
  position: absolute;
  right: 18px;
  bottom: 16px;
  z-index: 4;
  padding: 5px 10px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--mcmodder-color-text);
  background: var(--mcmodder-color-background, #fff);
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  box-shadow: 0 1px 4px var(--mcmodder-color-box-shadow, rgba(0, 0, 0, 0.25));
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.mcmodder-jf-topbtn:hover {
  background: var(--mcmodder-quiet-surface-sunken);
}
/* 键盘聚焦保留 2px 中性内环（与工具栏平钮同一套契约） */
.mcmodder-jf-search-nav:focus,
.mcmodder-jf-topbtn:focus {
  outline: none !important;
}
.mcmodder-jf-search-nav:focus-visible,
.mcmodder-jf-topbtn:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mcmodder-quiet-focus) !important;
}
/* 页内搜索（P1）：自绘输入框（不套站点 .form-control，夜间可控）+ 命中计数；
   命中行两档底色——全部命中淡、当前命中深（只影响显示，不动数据） */
.mcmodder-jf-search {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.mcmodder-jf-search-input {
  width: 210px;
  height: 30px;
  padding: 0 8px;
  font-size: 13px;
  line-height: 1.4;
  color: inherit;
  background: var(--mcmodder-quiet-surface);
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  outline: none;
}
.mcmodder-jf-search-input:focus {
  border-color: var(--mcmodder-color-text-dark1);
}
.mcmodder-jf-search-input.invalid {
  border-color: var(--mcmodder-color-danger);
}
.mcmodder-jf-search-count {
  min-width: 34px;
  font-size: 12px;
  color: var(--mcmodder-quiet-text-secondary);
  white-space: nowrap;
}
/* 命中跳转钮：把「Enter 轮转」这条隐藏机制显性化（2026-12-02 用户反馈「靠猜」） */
.mcmodder-jf-search-nav {
  height: 30px;
  padding: 0 8px;
  font-size: 13px;
  line-height: 1;
  color: inherit;
  background: transparent;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.mcmodder-jf-search-nav:hover {
  background: var(--mcmodder-quiet-surface-sunken);
}
/* 覆盖式滚动条避让（见 syncOverlayScrollbarClass）：只在实际溢出且滚动条不占位时生效 */
.mcmodder-jf-table-wrap.mcmodder-jf-overlay-scroll {
  padding-right: 12px;
}
/* 工作区页级收紧（仅 /json，标记由 JsonHelperInit 加到 <html>）：站点给面包屑留了
   64px 上边距、页脚又把页面撑出视口——收紧后整页正好一屏，滚动全部收进表格框 */
html.mcmodder-json-page .common-nav {
  margin-top: 12px;
}
html.mcmodder-json-page footer {
  display: none;
}
#mcmodder-jf-table tbody tr.mcmodder-jf-hit td {
  background-color: var(--mcmodder-color-primary-transparent1, rgba(74, 144, 217, 0.12));
}
#mcmodder-jf-table tbody tr.mcmodder-jf-hit-current td {
  background-color: var(--mcmodder-color-primary-transparent2, rgba(74, 144, 217, 0.3));
}
#mcmodder-jf-table tbody td {
  padding: 6px 8px;
  line-height: 1.55;
  border-bottom: 1px solid var(--mcmodder-matrix-line-muted);
}
/* 单元格截断形态：由工具栏「省略截断/完整展示」钮控制的 jf-truncate 类承载（内部键
   jfCellTruncate 持久化，默认开 = 两套列集的既定密度）。截断时长内容裁切显示、完整
   值经双击编辑可见；完整态换行铺开、横向滚动承接。关联列**恒豁免**——截断把跳转
   目标 ID 截掉 = 信息归零（2026-12-01 用户裁定）；矿物词典列本就徽标换行，同样豁免。
   基线规则显式 normal：base.css 的 UEditor 系表格 nowrap 继承不破完整态 */
#mcmodder-jf-table tbody td[data-key] > div {
  white-space: normal;
}
#mcmodder-jf-table.jf-truncate tbody td[data-key] > div {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 豁免规则带同款 .jf-truncate 前缀：特异性追平截断规则且源序在后，稳赢（不带前缀
   会被截断规则压过——2026-12-01 夜间截图实锤） */
#mcmodder-jf-table.jf-truncate tbody td[data-key="OredictList"] > div,
#mcmodder-jf-table.jf-truncate tbody td[data-key="relation"] > div {
  white-space: normal;
}
/* 关系标记词 = 主题 accent（2026-12-01 用户裁定：不引上游固定色，主题响应式）；
   类名沿用上游 mcmodder-jump/general 便于后续上游面对照 */
.mcmodder-jump,
.mcmodder-general {
  color: var(--mcmodder-color-accent, #4a90d9);
}
/* 标准列（五列）宽度分配：图标固定像素，余量让给英文次名与注册名，矿词自适应 */
#mcmodder-jf-table.jf-standard thead th:nth-child(1) {
  width: 56px;
}
#mcmodder-jf-table.jf-standard thead th:nth-child(2) {
  width: 20%;
}
#mcmodder-jf-table.jf-standard thead th:nth-child(3) {
  width: 27%;
}
#mcmodder-jf-table.jf-standard thead th:nth-child(4) {
  width: 31%;
}
/* 全列（十三列，5b 起含爬取面 关联/分类/分支——字段自爬取落地起入库，展示列补齐
   2026-12-01 用户裁定「为 UI 砍功能不对」）：短列固定像素并居中，余量让给名称/注册名/矿词 */
#mcmodder-jf-table.jf-full {
  min-width: 1420px;
}
#mcmodder-jf-table.jf-full thead th:nth-child(1) {
  width: 56px;
}
#mcmodder-jf-table.jf-full thead th:nth-child(2) {
  width: 72px;
}
#mcmodder-jf-table.jf-full thead th:nth-child(3) {
  width: 64px;
}
#mcmodder-jf-table.jf-full thead th:nth-child(4) {
  width: 12%;
}
#mcmodder-jf-table.jf-full thead th:nth-child(5) {
  width: 14%;
}
#mcmodder-jf-table.jf-full thead th:nth-child(6) {
  width: 80px;
}
#mcmodder-jf-table.jf-full thead th:nth-child(7) {
  width: 16%;
}
#mcmodder-jf-table.jf-full thead th:nth-child(8) {
  width: 64px;
}
#mcmodder-jf-table.jf-full thead th:nth-child(9) {
  width: 68px;
}
#mcmodder-jf-table.jf-full thead th:nth-child(10) {
  width: 76px;
}
#mcmodder-jf-table.jf-full thead th:nth-child(11) {
  width: 76px;
}
/* 第 12 列（矿物词典）不写宽度，自动吃进剩余空间 */
#mcmodder-jf-table.jf-full thead th:nth-child(13) {
  width: 80px;
}
#mcmodder-jf-table tbody tr:hover > td {
  background-color: var(--mcmodder-quiet-surface-sunken);
}
/* JSON 表对齐：长文本列左对齐，短列/图标/数字列居中，避免右对齐与左对齐在边界贴脸 */
#mcmodder-jf-table tbody td,
#mcmodder-jf-table thead th {
  text-align: left;
}
#mcmodder-jf-table tbody td[data-key="smallIcon"],
#mcmodder-jf-table tbody td[data-key="id"],
#mcmodder-jf-table tbody td[data-key="relation"],
#mcmodder-jf-table tbody td[data-key="creativeTabName"],
#mcmodder-jf-table tbody td[data-key="type"],
#mcmodder-jf-table tbody td[data-key="metadata"],
#mcmodder-jf-table tbody td[data-key="maxStackSize"],
#mcmodder-jf-table tbody td[data-key="maxDurability"],
#mcmodder-jf-table tbody td[data-key="branch"] {
  text-align: center;
}
#mcmodder-jf-table tbody td[data-key="id"],
#mcmodder-jf-table tbody td[data-key="metadata"],
#mcmodder-jf-table tbody td[data-key="maxStackSize"],
#mcmodder-jf-table tbody td[data-key="maxDurability"] {
  font-variant-numeric: tabular-nums;
}
#mcmodder-jf-table.jf-standard thead th:nth-child(1),
#mcmodder-jf-table.jf-full thead th:nth-child(1),
#mcmodder-jf-table.jf-full thead th:nth-child(2),
#mcmodder-jf-table.jf-full thead th:nth-child(3),
#mcmodder-jf-table.jf-full thead th:nth-child(6),
#mcmodder-jf-table.jf-full thead th:nth-child(8),
#mcmodder-jf-table.jf-full thead th:nth-child(9),
#mcmodder-jf-table.jf-full thead th:nth-child(10),
#mcmodder-jf-table.jf-full thead th:nth-child(11),
#mcmodder-jf-table.jf-full thead th:nth-child(13) {
  text-align: center;
}
.mcmodder-jf-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.mcmodder-jf-bar-sep {
  width: 1px;
  align-self: stretch;
  margin: 4px 2px;
  background: var(--mcmodder-quiet-line);
}
/* 自绘控件词汇（规格 §14-1 预授权折中，2026-11-29 真机裁定触发）：统一到 quiet L2
   6px 圆角 / 30px 高度 / 12px 字号 / 1px 发丝线。 */
.mcmodder-jf-btn {
  appearance: none;
  background: transparent;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  color: var(--mcmodder-color-text);
  font-size: 12px;
  height: 30px;
  line-height: 1;
  padding: 0 12px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;
}
.mcmodder-jf-btn.primary {
  border-color: var(--mcmodder-quiet-state);
  color: var(--mcmodder-quiet-state);
}
.mcmodder-jf-btn-end {
  margin-left: auto;
}
/* 文件下拉（DropdownMenuInput，Lite 组件）：在工具栏作用域内做同族平钮覆写 */
.mcmodder-jf-bar span.mcmodder-dropdown-container {
  flex: 0 1 280px;
  min-width: 150px;
  max-width: 100%;
  margin: 0;
}
.mcmodder-jf-bar span.mcmodder-dropdown-container > input.mcmodder-dropdown-button {
  appearance: none;
  background: var(--mcmodder-quiet-surface);
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  color: var(--mcmodder-color-text);
  font-size: 13px;
  height: 30px;
  line-height: 1;
  padding: 0 12px;
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease;
}
.mcmodder-jf-bar span.mcmodder-dropdown-container > input.mcmodder-dropdown-button:hover {
  background: var(--mcmodder-quiet-surface) !important;
  border-color: color-mix(in srgb, var(--mcmodder-color-text) 30%, transparent) !important;
}
.mcmodder-jf-btn:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--mcmodder-color-text) 8%, transparent);
  border-color: color-mix(in srgb, var(--mcmodder-color-text) 30%, transparent);
}
.mcmodder-jf-btn.primary:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--mcmodder-quiet-state) 12%, transparent);
  border-color: var(--mcmodder-quiet-state);
}
.mcmodder-jf-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.mcmodder-jf-btn.danger {
  color: var(--mcmodder-color-text);
  border-color: var(--mcmodder-quiet-line);
}
.mcmodder-jf-btn.danger:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--mcmodder-color-danger) 12%, transparent);
  color: var(--mcmodder-color-danger);
  border-color: var(--mcmodder-color-danger);
}
.mcmodder-jf-note {
  margin-left: auto;
  font-size: 12px;
  color: var(--mcmodder-quiet-text-secondary);
  font-weight: normal;
  white-space: nowrap;
}
/* 大标题下多给一点呼吸（站点 legend 自带 margin-bottom 8px 衬 24px 标题偏贴，
   2026-11-29 几何实测） */
.mcmodder-jf legend {
  margin-bottom: 12px;
}
.mcmodder-jf-status {
  /* 常驻固定槽：min-height 锁住单行文本高度，空态与有话可说时几何一致（消 CLS） */
  min-height: 18px;
  line-height: 18px;
  padding: 4px 8px;
  margin: 4px 0;
  font-size: 13px;
  opacity: 0.9;
}
.mcmodder-jf-status.danger {
  color: var(--mcmodder-color-danger);
  opacity: 1;
}
.mcmodder-jf-empty {
  padding: 18px 8px;
  text-align: center;
  color: var(--mcmodder-quiet-text-secondary);
}
.mcmodder-jf-disabled {
  padding: 24px;
  text-align: center;
}
/* 徽标单元（2026-12-02 用户反馈两则：更多列下「+n」独占一行、长词条被逐字切碎）：
   每个徽标（精简档含「+n」计数片）包成 inline-flex 单元——单元整体换行，徽标内部
   永不折行、超宽走省略号；max-width:100% 让超长词条收在格内。仅当单元整体也排不下
   时才换行，绝不会出现「+n」被挤到下一行的形态。看全走悬停弹层（见
   resolveJfPopoverContent：折叠余量与真截断两种情形共用同一弹层）。 */
.mcmodder-jf-oredict-unit {
  display: inline-flex;
  align-items: baseline;
  max-width: 100%;
  gap: 2px;
  margin-right: 4px;
}
.mcmodder-jf-oredict-unit > .mcmodder-jf-oredict {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow-wrap: normal;
  margin-right: 0;
}
/* 精简档「+n」计数片：纯信息提示（余量经悬停弹层展开，片本身无交互无 title）；
   单元内不收缩、不换行，恒跟在当前徽标后 */
.mcmodder-jf-oredict-unit > .mcmodder-jf-oredict-more {
  flex: none;
  white-space: nowrap;
  margin-left: 0;
}
.mcmodder-jf-oredict-more {
  opacity: 0.7;
  margin-left: 2px;
  font-size: 12px;
}
/* 爬取日志面板（5b 定稿）：独立分层块——凹陷底 + 全边框 + 主题色头线（用户裁定可
   适度用主题色）；可折叠（折叠态只剩面板头一行），任务结束自动收起。行级配色只标
   异常面（danger 继承状态行词汇），其余等级靠字重区分。 */
.mcmodder-jf-logpanel {
  margin: 8px 0;
  border: 1px solid var(--mcmodder-quiet-line);
  border-left: 3px solid var(--mcmodder-quiet-state);
  border-radius: var(--mcmodder-matrix-radius-md);
  background: var(--mcmodder-quiet-surface-sunken);
}
.mcmodder-jf-loghead {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
}
.mcmodder-jf-logspacer {
  flex: 1;
}
.mcmodder-jf-logtitle {
  font-size: 13px;
  font-weight: 600;
}
.mcmodder-jf-logtoggle {
  height: 26px;
  padding: 0 8px;
}
.mcmodder-jf-log {
  max-height: 220px;
  overflow-y: auto;
  margin: 0 8px 8px;
  padding: 6px 8px;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  background: var(--mcmodder-color-background, transparent);
}
.mcmodder-jf-logline {
  white-space: pre-wrap;
}
.mcmodder-jf-log-error,
.mcmodder-jf-log-fatal {
  color: var(--mcmodder-color-danger);
}
.mcmodder-jf-log-key {
  font-weight: 600;
}
/* 向导弹层（swal 容器挂 body 下、游离组件树，此处规则为全局作用域）：表单配色
   显式声明——站点夜间 form-control 规则只覆盖 .input-group 域，向导输入不落在
   其中，浏览器默认样式会在夜间弹出层上穿帮（2026-12-01 用户报告）。 */
.mcmodder-jf-crawl {
  text-align: left;
  font-size: 13px;
  color-scheme: light;
}
html.dark .mcmodder-jf-crawl {
  color-scheme: dark;
}
.mcmodder-jf-crawl-row {
  display: block;
  margin-bottom: 10px;
}
.mcmodder-jf-crawl-row input {
  margin-top: 4px;
  width: 100%;
}
/* 夜间输入 = 与弹层同面（transparent 深底）+ dark3 细边：容器语汇是「沉底」而非
   「抬升」（抬升留给按钮/链接——2026-12-01 用户裁定）；三件套与工具页表单夜间
   规则（base.css 工具页段）同款。聚焦辉光（站点 bootstrap 光晕）压掉，以边框
   主题色示焦。 */
html.dark .mcmodder-jf-crawl input.form-control {
  background-color: var(--mcmodder-quiet-surface);
  color: var(--mcmodder-color-text);
  border-color: var(--mcmodder-quiet-line);
}
html.dark .mcmodder-jf-crawl input.form-control:focus {
  border-color: var(--mcmodder-color-text-dark1);
  box-shadow: none;
}
/* 复选框走原生 accent-color（主题色，昼夜同源；UA 盒模型随 color-scheme 翻转） */
.mcmodder-jf-crawl input[type="checkbox"] {
  accent-color: var(--mcmodder-quiet-state);
}
.mcmodder-jf-crawl-check {
  display: block;
  margin: 8px 0;
}
.mcmodder-jf-crawl-backup {
  margin-top: 10px;
  padding: 6px 8px;
  font-size: 12px;
  color: var(--mcmodder-quiet-text-secondary);
  border-left: 3px solid var(--mcmodder-quiet-line);
}
/* 备份丢弃自绘钮（站点 swal 7.21.0 无 deny 按钮，见 onCrawlClick 注）：块内行尾小钮 */
.mcmodder-jf-crawl-discard {
  display: inline-block;
  margin: 6px 0 0;
  font-size: 12px;
  padding: 2px 10px;
}
/* 站点层 :focus 描边反制（2026-11-29 真机报告：站点规则 outline 5px auto 系在
   鼠标点击后常驻——outline-style auto 由引擎各自渲染，Chrome 双线 / Firefox 点状
   毛边）。鼠标动线上属噪声一律去描边；键盘导航（:focus-visible，鼠标点击不匹配）
   保留 1px 实线焦点框。!important 同强度反制（站点工具类选择器常带 !important）；
   两条 !important 特异性打平时按序取胜，:focus-visible 置后保证键盘路径胜出。
   下拉触发器（.mcmodder-dropdown-button）是 readonly <input>——输入族元素恒匹配
   :focus-visible（规范启发式，鼠标点击也匹配），无法借此区分动线，故只走去描边、
   不参与键盘焦点框：其聚焦态由展开的候选列表自证 */
.mcmodder-jf-btn:focus,
.mcmodder-jf .btn.mcmodder-dropdown-button:focus {
  outline: none !important;
}
.mcmodder-jf-btn:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mcmodder-quiet-focus) !important;
}

/* 分段控件（2026-12-02）：一组互斥的**视图模式**选择——两档都可见、当前档实心高亮、
   文案固定（不随状态换词，因此不会引起工具栏宽度跳动）。口径：按钮文字只描述「模式名」，
   状态交给 .on 与 aria-pressed；单按钮翻转式的「目标态/当前态」混淆由此根除。 */
/* 显式换行标记：把「显示类」控件与「文件操作」分开两行（2026-12-02 用户裁定：
   宁可重排也不压字——压到两字会丢掉语义与区分度）。flex-basis:100% 撑满一行即换行。 */
.mcmodder-jf-bar-break {
  flex-basis: 100%;
  height: 0;
}

.mcmodder-jf-seg-group {
  display: inline-flex;
  align-items: center;
  gap: 0;
  flex-wrap: wrap;
}

/* 组间留白（组内两档是连体，组间必须看得出来是三个控件） */
.mcmodder-jf-seg + .mcmodder-jf-seg {
  margin-left: 10px;
}

.mcmodder-jf-seg-label {
  margin-right: 6px;
  font-size: 12px;
  color: var(--mcmodder-quiet-text-secondary);
}

.mcmodder-jf-seg {
  display: inline-flex;
  align-items: stretch;
}

.mcmodder-jf-seg-item {
  position: relative;
  appearance: none;
  background: transparent;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: 0;
  color: var(--mcmodder-quiet-text-secondary);
  font-size: 12px;
  height: 30px;
  line-height: 1;
  padding: 0 10px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

/* 连体：相邻档共享一条边线，只有两端切 6px 圆角 */
.mcmodder-jf-seg-item + .mcmodder-jf-seg-item {
  border-left: none;
}

.mcmodder-jf-seg-item:first-child {
  border-radius: var(--mcmodder-matrix-radius-sm) 0 0 var(--mcmodder-matrix-radius-sm);
}

.mcmodder-jf-seg-item:last-child {
  border-radius: 0 var(--mcmodder-matrix-radius-sm) var(--mcmodder-matrix-radius-sm) 0;
}

.mcmodder-jf-seg-item:hover:not(.on) {
  background: var(--mcmodder-quiet-surface-sunken);
  color: var(--mcmodder-color-text);
}

.mcmodder-jf-seg-item.on {
  background: var(--mcmodder-quiet-surface-sunken);
  color: var(--mcmodder-color-text);
  cursor: default;
}

/* 居中短滑块指示条：左右内缩 10px 避开 6px 圆角，贴底边（bottom: 0）拉大与文字底线的呼吸感 */
.mcmodder-jf-seg-item.on::after {
  content: "";
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  border-radius: var(--mcmodder-matrix-radius-sm);
  background: var(--mcmodder-quiet-state);
}

/* 站点 :focus 5px 描边反制 + 键盘焦点环（与 mcmodder-jf-btn 同款，成套不可漏） */
.mcmodder-jf-seg-item:focus {
  outline: none !important;
}

.mcmodder-jf-seg-item:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mcmodder-quiet-focus) !important;
}
/* 矿词弹层内容：全量条目纵排链接，超高滚动（宿主限高 320）；长词条在弹层内可折行，
   不撑破 220px 下限宽度 */
.mcmodder-jf-oredict-popover {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 8px;
  min-width: 220px;
  overflow-y: auto;
}
.mcmodder-jf-oredict-popover a.mcmodder-jf-oredict {
  max-width: 100%;
  overflow-wrap: anywhere;
}
/* 文本弹层：截断格的完整值（更多列窄列/窄窗标准列的省略号格悬停浮出） */
.mcmodder-jf-text-popover {
  padding: 8px 10px;
  max-width: 480px;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  font-size: 13px;
  line-height: 1.55;
}
</style>
