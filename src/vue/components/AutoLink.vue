<template>
  <div class="edit-autolink-frame mcmodder-quiet">
    <form>
      <div class="input-group edit-autolink-search">
        <input
          ref="keyInput"
          class="form-control"
          name="key"
          value=""
          placeholder="搜索模组与资料..."
          maxlength="255"
          autocomplete="off"
          @click="onInputClick"
        />
        <button
          ref="submitButton"
          class="btn btn-dark"
          type="submit"
          :class="{ disabled: isPending }"
          :disabled="isPending"
          @click="onSearchButtonClick"
        >
          搜索
        </button>
      </div>
    </form>
    <p class="tips">
      可用空格分割多个关键词，如“工业 电路”、“原版 甘蔗”等，最多
      {{ AUTOLINK_KEYWORD_MAXLENGTH.toLocaleString() }}
      个关键词。
    </p>
    <div
      v-show="showResultFrame"
      ref="resultFrame"
      class="edit-autolink-list"
      :class="{ 'alt-held': altHeld }"
    >
      <ul v-show="!isPending">
        <li v-if="noSourceSelected" class="empty">请至少勾选一个搜索来源。</li>
        <li v-else-if="searchResultEntries.length === 0" class="empty">
          没有找到与“ {{ searchText }} ”有关的内容。
        </li>
        <div v-else class="title">搜索结果:</div>
        <li
          v-for="(entry, index) in searchResultEntries"
          :key="`${entry.type}-${entry.data.id}`"
          :data-shortcut-num="index < 10 ? (index + 1) % 10 : undefined"
          :class="getOptionClassList(index, entry.searchTag)"
        >
          <span v-if="index < 10" class="item-shortcut" aria-hidden="true">
            {{ (index + 1) % 10 }}
          </span>
          <AutoLinkClassOption
            v-if="entry.type === 'class' || entry.type === 'modpack'"
            :parent="parent"
            :entry="entry"
            :index="index"
            @click="onClick"
          />
          <AutoLinkItemOption
            v-else-if="entry.type === 'item'"
            :parent="parent"
            :entry="entry"
            :index="index"
            @click="onClick"
          />
          <AutoLinkAuthorOption
            v-else-if="entry.type === 'author'"
            :parent="parent"
            :entry="entry"
            :index="index"
            @click="onClick"
          />
          <AutoLinkOredictOption
            v-else-if="entry.type === 'oredict'"
            :parent="parent"
            :entry="entry"
            :index="index"
            @click="onClick"
          />
        </li>
      </ul>
      <div v-show="isPending" class="mcmodder-loading-container">
        <div class="mcmodder-loading" />
      </div>
    </div>
    <div v-show="showResultFrame" class="title">链接文本:</div>
    <div v-show="showResultFrame" class="edit-autolink-style">
      <template v-for="(text, index) in styles" :key="index">
        <div v-show="!(index === 0 && shouldHideSelectedContentStyle)" class="radio">
          <input
            :id="`edit-autolink-style-text-${index}`"
            v-model.number="style"
            name="edit-autolink-style-text"
            :value="index"
            type="radio"
          />
          <label :for="`edit-autolink-style-text-${index}`">{{ text }}</label>
        </div>
      </template>
      <br />
      <CheckboxInput
        id="edit-autolink-style-space"
        ref="insertSpace"
        title="在链接前后加空格"
        with-label
        :value="configs.getSettings('autolinkStyleSpace') ?? false"
        :on-successful-change="(info) => configs.setSettings('autolinkStyleSpace', info.final)"
      />
    </div>
    <div class="edit-autolink-footer">
      <div v-if="localItemCount" class="edit-autolink-source">
        <CheckboxInput
          id="edit-autolink-source-local"
          ref="sourceInputLocal"
          title="本地搜索"
          with-label
          :value="localSourceEnabled"
          :on-successful-change="(info) => updateSearchSource('local', info)"
        />
        <CheckboxInput
          id="edit-autolink-source-online"
          ref="sourceInputOnline"
          title="联机搜索"
          with-label
          :value="onlineSourceEnabled"
          :on-successful-change="(info) => updateSearchSource('online', info)"
        />
      </div>
      <div class="edit-autolink-manage">
        <a
          class="edit-autolink-manage-link"
          :href="jsonHelperUrl"
          target="_blank"
          rel="noreferrer"
          title="前往「JSON 导入辅助」抓取、编辑或管理用于本地搜索的物品库"
        >
          前往 JSON 导入辅助（本地搜索库） ↗
        </a>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 自动链接弹窗组件：对百科原生编辑器「自动链接」功能的全面重写。
 *
 * # 功能
 * 根据用户选中的内容或手动输入的关键词，生成指向百科内相应资料的链接文本插入编辑器。
 * 搜索支持两种来源（由底部「本地搜索 / 联机搜索」复选框控制，对应配置
 * `autolinkSourceLocal` / `autolinkSourceOnline`）：
 *
 * - **联机搜索**：POST `/object/UEAutolink/`，效果与接口都和原生功能几乎完全一致，
 *   结果可包含模组、整合包、个人作者、开发团队等类型；
 * - **本地搜索**：在 `itemRepository`（GM Storage / IndexedDB 两种形态，见
 *   `jsonframe/repository/`）已保存的文件上按关键词打分筛选，只包含有百科编号的物品条目
 *   （模组、整合包、个人作者与开发团队不会出现，这些只在联机搜索时返回）。
 *   本地数据统一在「JSON 导入辅助」（`/json`）页面抓取或管理；本地库为空时搜索固定联机。
 *
 * # 交互改进（相比原生）
 * - 方向键 ↑/↓ 与 Alt+数字 快捷键选择结果；
 * - 等待后端返回期间展示「加载中」动画（isPending）；
 * - 更智能的推荐算法（见 `evaluateKeywords` / `evaluateItemMatchRate`）：
 *   按多个字段加权打分，与当前正在编辑资料同模组（isModMatches）、为前置/附属模组
 *   （isModDependenceMatches / isModExpansionMatches）或原版物品（isModVanilla）的条目得分更高。
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  shallowRef,
  triggerRef,
  useTemplateRef,
  watch,
} from "vue";
import type { Mcmodder } from "../../Mcmodder";
import CheckboxInput from "./input/CheckboxInput.vue";
import { Utils } from "../../Utils.ts";
import { Values } from "../../Values.ts";
import AutoLinkItemOption from "./autolink/AutoLinkItemOption.vue";
import AutoLinkAuthorOption from "./autolink/AutoLinkAuthorOption.vue";
import AutoLinkOredictOption from "./autolink/AutoLinkOredictOption.vue";
import AutoLinkClassOption from "./autolink/AutoLinkClassOption.vue";
import { evaluateItemMatchRate, type AutoLinkPageContext } from "./autolink/autolinkScoring.ts";
import { ItemIDBRepository } from "../../jsonframe/repository/ItemIDBRepository.ts";
import type { ItemRepository } from "../../jsonframe/repository/ItemRepository.ts";
import { ItemGMStorageRepository } from "../../jsonframe/repository/ItemGMStorageRepository.ts";
import type { UEditor } from "../../ueditor/UEditor";

/** 允许手动输入的关键词数量上限（空格分隔） */
const AUTOLINK_KEYWORD_MAXLENGTH = 10;

/** 链接文本的三种样式选项（对应 `style` 的 0/1/2） */
const styles = ["选中的文本", "一半名称 (仅主要名称)", "完整名称 (主要名称+次要名称)"] as const;

interface Props {
  editor: UEditor;
}

const { editor } = defineProps<Props>();
/** 宿主编译器实例上的组合根（因挂载时机晚于注入，用 shallowRef 承接） */
const parent = shallowRef<Mcmodder>(editor.parent);
const configs = computed(() => parent.value.configRepository);
const jsonHelperUrl = computed(() => `${parent.value.hostname}/json`);

/** 本地条目仓储单例缓存：按 `itemRepository` 切换时先等待初始化完成再关闭旧实例 */
let activeRepo: ItemRepository<number | string> | undefined;
let activeRepoType: 0 | 1 | undefined;
let activeInitPromise: Promise<ItemRepository<number | string>> | undefined;

async function getInitializedRepo(): Promise<ItemRepository<number | string>> {
  const targetType: 0 | 1 = configs.value.getSettings("itemRepository") ? 1 : 0;
  if (activeRepo && activeRepoType === targetType && activeInitPromise) {
    return activeInitPromise;
  }
  const prevInit = activeInitPromise;
  const prevRepo = activeRepo;
  const nextRepo =
    targetType === 1 ? new ItemIDBRepository() : new ItemGMStorageRepository(configs.value);
  activeRepo = nextRepo;
  activeRepoType = targetType;
  const initPromise = (async () => {
    if (prevRepo && prevInit) {
      await prevInit.catch(() => undefined);
      await prevRepo.close?.();
    }
    await nextRepo.init();
    return nextRepo;
  })();
  activeInitPromise = initPromise;
  return initPromise;
}

onBeforeUnmount(() => {
  stopModalKeyTracking();
  const repoToClose = activeRepo;
  const initToWait = activeInitPromise;
  activeRepo = undefined;
  activeRepoType = undefined;
  activeInitPromise = undefined;
  if (repoToClose) {
    void (initToWait ? initToWait.catch(() => undefined) : Promise.resolve()).then(() =>
      repoToClose.close?.(),
    );
  }
});

/** 本地库读出的全部物品条目（跨文件合并、过滤掉无 id 的条目） */
const localItems = shallowRef<Item[]>([]);

/** 当前选用的仓储形态（与 `itemRepository` 配置联动的响应式副本） */
const repoIndex = configs.value.getSettingsRef("itemRepository", 0 as 0 | 1);

/** 本地库条目总数；为 0 时强制走联机搜索 */
const localItemCount = ref(0);
let reloadToken = 0;
let reloadPromise: Promise<void> = Promise.resolve();

/** 按共享仓储的文件列表重建 localItems：跨文件读取检索面、合并并过滤掉无 id 的条目 */
function reloadLocalItems(): Promise<void> {
  const token = ++reloadToken;
  const run = (async () => {
    const repo = await getInitializedRepo();
    const filenames = await repo.listFilename();
    const allItems = await Promise.all(filenames.map((filename) => repo.readSearchText(filename)));
    if (token !== reloadToken) return;
    localItems.value.length = 0;
    allItems.forEach((items) => localItems.value.push(...items.filter((item) => item.id)));
    localItemCount.value = localItems.value.length;
    triggerRef(localItems);
  })();
  reloadPromise = run;
  return run;
}

watch(repoIndex, () => void reloadLocalItems(), {
  immediate: true,
});

const localSourceEnabled = ref(configs.value.getSettings("autolinkSourceLocal") ?? true);
const onlineSourceEnabled = ref(configs.value.getSettings("autolinkSourceOnline") ?? true);

function updateSearchSource(source: "local" | "online", info: { final?: boolean }) {
  const checked = Boolean(info.final);
  if (source === "local") {
    localSourceEnabled.value = checked;
    configs.value.setSettings("autolinkSourceLocal", checked);
  } else {
    onlineSourceEnabled.value = checked;
    configs.value.setSettings("autolinkSourceOnline", checked);
  }
  if (searchText.value) onSearch();
}

const keyInput = useTemplateRef("keyInput");
const submitButton = useTemplateRef("submitButton");
const insertSpace = useTemplateRef("insertSpace");
const sourceInputLocal = useTemplateRef("sourceInputLocal");
const sourceInputOnline = useTemplateRef("sourceInputOnline");
const resultFrame = useTemplateRef("resultFrame");

/**
 * 链接文本样式（0/1/2，对应 `styles`）。
 * 打开弹窗且有选中文本时默认 0（但允许用户切到 1/2 并持久化 `preferredAutolinkStyle`）。
 */
const style = ref(1);
watch(style, (newValue) => {
  if (newValue === 1 || newValue === 2) {
    configs.value.setSettings("preferredAutolinkStyle", newValue);
  }
});
/** 当前高亮的候选项下标（-1 表示未选中） */
const selected = ref(-1);
/** 是否正在等待搜索请求返回（模板据此展示「加载中」动画） */
const isPending = ref(false);
/** 无选中文本时隐藏「选中的文本」这一样式项，并回退到 `preferredAutolinkStyle` */
const shouldHideSelectedContentStyle = ref(true);
/** 可展示的搜索结果列表 */
const searchResultEntries = shallowRef<AutoLinkEntries>([]);

/** Alt+数字 快捷跳转的防抖标记，避免连击 */
let shortcutPending = false;

/** 两个搜索来源均未勾选时的提示开关 */
const noSourceSelected = ref(false);
let searchToken = 0;

/** 结果框是否显示：有搜索词、有结果或未选来源提示时显示 */
const showResultFrame = computed(() => {
  return Boolean(
    searchKeywords.value.length || searchResultEntries.value.length || noSourceSelected.value,
  );
});

/** 搜索框原文（未分词） */
const searchText = ref("");
/** 按空格切分后的关键词数组（封顶 `AUTOLINK_KEYWORD_MAXLENGTH` 个） */
const searchKeywords = shallowRef<string[]>([]);

// 从页面导航读取当前正在编辑资料所属模组的全名，并解析出名称/英文名，
// 供本地搜索时判断「同模组」加权
const pageClassFullName = $(".common-nav li").eq(4).text().trim();
const { className: pageClassName, classEname: pageClassEname } =
  Utils.parseClassFullName(pageClassFullName);

function getPageClassContext(): AutoLinkPageContext {
  const rawClassID = typeof nClassID !== "undefined" ? Number(nClassID) : Number.NaN;
  return {
    classID: Number.isFinite(rawClassID) ? rawClassID : undefined,
    className: pageClassName,
    classEname: pageClassEname,
  };
}

watch(
  () => editor,
  () => (parent.value = editor.parent),
);

function onSearchButtonClick(e: Event) {
  e.preventDefault();
  onSearch();
}

/**
 * 点击某条搜索结果：按当前样式拼出链接文本（可带前后空格），插入编辑器并关闭弹窗
 *
 * @param type 条目类型
 * @param id 条目编号
 * @param textHalf 条目的一半名称，在模式为“一半名称”时作为最终结果插入编辑器
 * @param textFull 条目的完整名称，在模式为“完整名称”时作为最终结果插入编辑器
 */
function onClick(type: AutoLinkEntryType, id: string, textHalf: string, textFull: string) {
  const appendSpace = insertSpace.value!.getValue();
  let content = "";
  switch (style.value) {
    case 0:
      content = getEditorSelectedContent().textContent ?? "";
      break;
    case 1:
      content = textHalf;
      break;
    case 2:
      content = textFull;
      break;
  }
  stopModalKeyTracking();
  swal.close();

  let link: string;
  if (type === "oredict") link = `${parent.value.hostname}/${type}/${id}-1.html`;
  else link = `${parent.value.hostname}/${type}/${id}.html`;

  // 条目名可能来自导入的 JSON，选区文本来自用户正文：一律转义后再拼 HTML。
  // 链接再走一遍 safeURL，异常协议退化为纯文本（不再产出 <a>）。
  const safeLink = Utils.safeURL(link);
  const safeText = Utils.escapeHTML(content);
  let res = safeLink
    ? `<a href="${Utils.escapeHTML(safeLink)}" target="_blank" title="${safeText}">${safeText}</a>`
    : safeText;
  if (appendSpace) res = `&nbsp;${res}&nbsp;`;
  editor.editor.execCommand("insertHtml", res);
}

function onInputClick() {
  selected.value = -1;
}

function scrollSelectedOptionIntoView() {
  void nextTick(() => {
    resultFrame.value?.querySelector("li.selected")?.scrollIntoView({ block: "nearest" });
  });
}

function clickSelectedOption() {
  ($(resultFrame.value!).find(".selected a").get(0) as HTMLAnchorElement | undefined)?.click();
}

function handleShortcutKey(e: KeyboardEvent) {
  if (!e.altKey || !searchResultEntries.value.length || shortcutPending) return false;
  const code = e.key;
  const matchCode = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
  const num =
    code.length === 1 && code >= "0" && code <= "9"
      ? code.charCodeAt(0) - 48
      : matchCode
        ? Number(matchCode[1])
        : -1;
  if (num < 0 || num > 9) return false;
  e.preventDefault();
  e.stopPropagation();
  const li = resultFrame.value?.querySelector<HTMLLIElement>(`li[data-shortcut-num="${num}"]`);
  const anchor = li?.querySelector<HTMLAnchorElement>("a");
  if (!li || !anchor) return true;
  Utils.highlight($(anchor), "greenyellow", 200);
  shortcutPending = true;
  setTimeout(() => {
    // 调 DOM 原生 .click() 才能触发 Vue @click（jQuery 1.7 .click() 会跳过 <a>）
    anchor.click();
    shortcutPending = false;
  }, 200);
  return true;
}

/**
 * 弹窗键盘交互（与 Alt 标号显示共用同一弹窗级作用域，不依赖特定控件聚焦）：
 * - Alt+1~9/0：无论当前焦点在输入框、复选框或空白区，直接触发对应序号结果；
 * - ↑/↓：在非单选框组聚焦时循环移动高亮候选项；
 * - Enter：在搜索框内提交搜索或确认选中项；在其他非交互节点上确认选中项。
 */
function handleModalKeydown(e: KeyboardEvent) {
  if (e.isComposing || e.key === "Process" || e.keyCode === 229) return;
  if (e.key === "Escape") return;
  if (handleShortcutKey(e)) return;

  const target = e.target;
  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    if (target instanceof HTMLInputElement && target.type === "radio") return;
    e.preventDefault();
    e.stopPropagation();
    const total = searchResultEntries.value.length;
    if (e.key === "ArrowUp") {
      selected.value = selected.value <= -1 ? total - 1 : selected.value - 1;
    } else {
      selected.value = selected.value >= total - 1 ? -1 : selected.value + 1;
    }
    scrollSelectedOptionIntoView();
    return;
  }
  if (e.key === "Enter") {
    if (target === keyInput.value) {
      e.preventDefault();
      if (selected.value === -1) {
        submitButton.value!.click();
      } else {
        clickSelectedOption();
      }
      return;
    }
    if (
      selected.value >= 0 &&
      !(
        target instanceof HTMLButtonElement ||
        target instanceof HTMLAnchorElement ||
        target instanceof HTMLInputElement
      )
    ) {
      e.preventDefault();
      e.stopPropagation();
      clickSelectedOption();
    }
  }
}

/** 取编辑器当前选中的内容片段 */
function getEditorSelectedContent() {
  return editor.editor.selection.getRange().cloneContents();
}

/** 读取搜索框输入，切分成关键词数组后发起搜索；完成/出错都会复位 isPending */
function onSearch() {
  const token = ++searchToken;
  isPending.value = true;
  selected.value = -1;
  searchText.value = keyInput.value!.value.trim();
  searchKeywords.value = searchText.value
    .split(/\s+/)
    .slice(0, AUTOLINK_KEYWORD_MAXLENGTH)
    .filter((e) => e); // 原生最大长度为4
  performSearch(token)
    .catch((e) => {
      if (token === searchToken) Utils.commonMsg(e, false);
    })
    .finally(() => {
      if (token === searchToken) isPending.value = false;
    });
}

/** 本地搜索：对全部本地物品条目按关键词打分，返回条目数组（只在有本地库时调用） */
async function performLocalSearch() {
  const pageContext = getPageClassContext();
  return localItems.value.map((item) =>
    evaluateItemMatchRate(item, undefined, searchKeywords.value, pageContext, configs.value),
  );
}

/** 联机搜索：POST `/object/UEAutolink/`，解析返回的 HTML 列表为条目数组；后端报错时提示并返回空 */
async function performOnlineSearch() {
  let resp = await parent.value.web.createRequest(
    {
      url: `${parent.value.hostname}/object/UEAutolink/`,
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "X-Requested-With": "XMLHttpRequest",
        Origin: parent.value.hostname,
        Referer: parent.value.href,
        Priority: "u=0",
        Pragma: "no-cache",
        "Cache-Control": "no-cache",
      },
      data: $.param({
        classID: typeof nClassID !== "undefined" ? nClassID : "",
        key: searchText.value,
      }),
    },
    "自动链接联机搜索",
  );
  let data = JSON.parse(resp.responseText);
  if (data.state) {
    Utils.commonMsg(Values.errorMessage[data.state], false);
    return [];
  }
  return parseOnlineSearchResult(data.html);
}

/**
 * 解析联机结果中的物品条目：从 `<img>` + `<a>` 还原 Item 字段，并按关键词打分
 *
 * @param index 该元素在联机结果中的出现次序
 * @param element 元素自身
 * */
function parseOnlineSearchItemResult(
  index: number,
  element: Element,
): AutoLinkItemEntry | undefined {
  const img = element.childNodes.item(0);
  const link = element.childNodes.item(1) as HTMLAnchorElement;
  if (!(img && link)) return;

  const dataType = link.dataset.type;
  if (dataType !== "item") return; // TODO: 支持其他类型的搜索结果

  const id = Number(link.dataset.id);
  const name = link.dataset.textHalf || "";
  const ename = name ? link.dataset.textFull?.slice(name.length + 2, -1) : undefined;

  const text = link.textContent ?? "";
  let splitIndexOf = text.indexOf(" - ");
  const creativeTabName = splitIndexOf >= 0 ? text.slice(0, splitIndexOf) : "";

  const title = link.title ?? "";
  const nameIndexOf = title.indexOf(name);
  const afterName = nameIndexOf >= 0 ? title.slice(nameIndexOf + name.length) : title;
  const classTextFull = afterName.split(" - ")[1] ?? "";
  let className = "",
    classEname: string | undefined,
    classAbbr: string | undefined;
  if (classTextFull) {
    if (classTextFull.charAt(0) === "[") {
      splitIndexOf = classTextFull.indexOf("]");
      if (splitIndexOf !== -1) {
        classAbbr = classTextFull.slice(1, splitIndexOf);
        className = classTextFull.slice(splitIndexOf + 2);
      } else {
        className = classTextFull;
      }
    } else {
      className = classTextFull;
    }
    splitIndexOf = className.lastIndexOf(" (");
    if (splitIndexOf !== -1) {
      classEname = className.slice(splitIndexOf + 2, -1);
      className = className.slice(0, splitIndexOf);
    }
  }

  const rawClassID = classTextFull
    ? Number(parent.value.configRepository.getClassIDByClassName(classTextFull))
    : Number.NaN;
  const classID = Number.isFinite(rawClassID) ? rawClassID : Number.NaN;
  const typeName = title ? title.split(" - ")[0] : "";
  let typeID = 0;
  const matchedTypeList = parent.value.itemTypeList?.filter(
    (entry) => (entry.classID === classID || entry.classID === 0) && entry.text === typeName,
  );
  if (matchedTypeList && matchedTypeList.length) {
    typeID = matchedTypeList[0].typeID;
  }

  const item: Item = {
    id: id,
    itemType: typeID,
    name: name,
    englishName: ename,
    classID: classID,
    classAbbr: classAbbr,
    className: className,
    classEname: classEname,
    creativeTabName: creativeTabName,
  };

  return evaluateItemMatchRate(
    item,
    (30 - index) / 6,
    searchKeywords.value,
    getPageClassContext(),
    configs.value,
  );
}

/**
 * 解析联机结果中的模组/整合包条目（class / modpack）
 *
 * @param index 该元素在联机结果中的出现次序
 * @param link 元素自身
 * @param type 条目类型
 * */
function parseOnlineSearchClassResult(
  index: number,
  link: HTMLAnchorElement,
  type: "class" | "modpack",
): AutoLinkClassEntry {
  const text = link.dataset.textFull;
  const classID = Number(link.dataset.id);
  const { className, classEname, classAbbr } = Utils.parseClassFullName(text || "");
  const classData: Class = {
    id: classID,
    name: className,
    englishName: classEname,
    abbr: classAbbr,
  };
  return {
    type: type,
    data: classData,
    searchTag: {
      matchScore: (30 - index) / 3,
    },
  };
}

/** 解析联机结果中的个人作者/开发团队条目 */
function parseOnlineSearchAuthorResult(
  index: number,
  link: HTMLAnchorElement,
  type: "author",
): AutoLinkAuthorEntry | undefined {
  const text = link.textContent ?? "";
  const textHalf = link.dataset.textHalf;
  const textFull = link.dataset.textFull;
  const id = Number(link.dataset.id);
  if (!textHalf || !textFull) return;
  const alias = textHalf === textFull ? textHalf : textFull.slice(textHalf.length + 3);
  let isTeam: boolean;
  if (text.startsWith("个人作者")) isTeam = false;
  else if (text.startsWith("开发团队")) isTeam = true;
  else return;
  const author: Author = {
    id: id,
    name: textHalf,
    alias: alias,
    isTeam: isTeam,
  };
  return {
    type: type,
    data: author,
    searchTag: {
      matchScore: (30 - index) / 3,
    },
  };
}

/**
 * 解析联机结果中的非物品条目（模组/整合包/作者），按其 `data-type` 分流
 *
 * @param index 联机结果中该元素的出现次序
 * @param element 元素自身
 */
function parseOnlineSearchNonItemResult(
  index: number,
  element: Element,
): AutoLinkClassEntry | AutoLinkAuthorEntry | undefined {
  const link = element.childNodes.item(0) as HTMLAnchorElement;
  if (!link || link.nodeType !== Node.ELEMENT_NODE) return;
  const type = link.dataset.type;
  if (type === "class" || type === "modpack")
    return parseOnlineSearchClassResult(index, link, type);
  else if (type === "author") return parseOnlineSearchAuthorResult(index, link, type);
}

/** 解析联机搜索返回的 HTML（使用离线 DOMParser 避免脚本注入）：提取 `.edit-autolink-list li` */
function parseOnlineSearchResult(raw: string) {
  const doc = new DOMParser().parseFromString(raw, "text/html");
  const listItems = Array.from(doc.querySelectorAll(".edit-autolink-list li"));
  const searchResult: AutoLinkEntries = [];
  if (listItems[0]?.classList.contains("empty")) return [];
  listItems.forEach((element, index) => {
    const childNodes = element.childNodes;
    let result;
    if (childNodes.length === 1) result = parseOnlineSearchNonItemResult(index, element);
    else result = parseOnlineSearchItemResult(index, element);
    if (result) searchResult.push(result);
  });

  return searchResult;
}

/** 本地 + 联机结果合并时按类型分桶去重的 ID 集合 */
const searchResultIDSet = {
  item: new Set(),
  class: new Set(),
  modpack: new Set(),
  author: new Set(),
  oredict: new Set(),
} as Record<AutoLinkEntryType, Set<string | number>>;

/**
 * 搜索主流程：
 * 1. 等待共享仓储就绪，依据本地库是否有数据决定搜索来源（无本地数据则固定联机）；
 * 2. 清空上次结果；输入为空则直接返回；两个来源均未勾选时置提示并返回；
 * 3. 并行发起本地/联机搜索，合并结果并按类型去重（联机结果在后，覆盖不了先入的本地条目）；
 * 4. 搜索词以 `#` 开头时附带一条矿物词典/物品标签条目；
 * 5. 过滤掉零分条目，按 `matchScore` 降序排列。
 */
async function performSearch(token: number) {
  await reloadPromise;
  if (token !== searchToken) return;

  let searchLocal: boolean, searchOnline: boolean;
  if (!localItemCount.value) {
    searchLocal = false;
    searchOnline = true;
  } else {
    searchLocal = sourceInputLocal.value?.getValue() ?? localSourceEnabled.value;
    searchOnline = sourceInputOnline.value?.getValue() ?? onlineSourceEnabled.value;
  }

  searchResultEntries.value.length = 0;
  noSourceSelected.value = false;

  if (!searchText.value || !searchText.value.length) {
    triggerRef(searchResultEntries);
    return;
  }

  if (!searchLocal && !searchOnline) {
    noSourceSelected.value = true;
    triggerRef(searchResultEntries);
    return;
  }

  const searchPromises: Promise<AutoLinkEntries>[] = [];

  // 本地搜索
  if (searchLocal && searchKeywords.value) {
    searchPromises.push(performLocalSearch());
  }

  // 联网搜索
  if (searchOnline) {
    searchPromises.push(performOnlineSearch());
  }

  // 批量请求并对 ID 去重
  Object.values(searchResultIDSet).forEach((set) => set.clear());
  const searchResultsList = await Promise.all(searchPromises);
  if (token !== searchToken) return;

  searchResultsList.forEach((results) => {
    results.forEach((result) => {
      const type = result.type;
      const id = result.data.id;
      const set = searchResultIDSet[type];
      if (!set.has(id)) {
        set.add(id);
        searchResultEntries.value.push(result);
      }
    });
  });

  // 矿物词典/物品标签附加
  if (searchText.value.charAt(0) === "#") {
    searchResultEntries.value.push({
      type: "oredict",
      data: {
        id: searchText.value.slice(1),
      },
      searchTag: {
        matchScore: 100,
      },
    } as AutoLinkOredictEntry);
  }

  // 整合搜索结果
  searchResultEntries.value = searchResultEntries.value
    .filter((e) => e.searchTag.matchScore > 0)
    .sort((a, b) => {
      return b.searchTag.matchScore - a.searchTag.matchScore;
    });
}

/** 命中标记 → CSS 类名，用于给搜索结果列表项挂不同标签样式 */
const searchTagClassMap = {
  isAbsoluteMatches: "searchtag-absolute-matches",
  isModDependenceMatches: "searchtag-mod-dependence-matches",
  isModExpansionMatches: "searchtag-mod-expansion-matches",
  isModMatches: "searchtag-mod-matches",
  isModVanilla: "searchtag-vanilla",
} satisfies Record<keyof Omit<AutoLinkSearchTag, "matchScore" | "ranges">, string>;

/**
 * 由条目的命中标记计算其 `<li>` 的 class 列表（命中标签 + 选中态）
 *
 * @param index 条目在搜索结果中的出现次序
 * @param searchTag 条目的命中标记
 */
function getOptionClassList(index: number, searchTag: AutoLinkSearchTag) {
  const result = (Object.entries(searchTag) as [keyof typeof searchTag, boolean][])
    .filter(([key, value]) => key !== "matchScore" && value)
    .map(([key, _value]) => searchTagClassMap[key as Exclude<typeof key, "matchScore" | "ranges">]);
  if (index === selected.value) {
    result.push("selected");
  }
  return result;
}

/** 是否按住 Alt 键（仅在按住期间于左侧浮现 1~9、0 快捷编号） */
const altHeld = ref(false);
let modalKeyAbort: AbortController | undefined;

function isAutoLinkModalActive() {
  const modal =
    keyInput.value?.closest(".swal2-modal") ??
    document.querySelector(".swal2-modal.mcmodder-autolink-modal");
  return Boolean(modal && modal.isConnected && !modal.classList.contains("swal2-hide"));
}

function stopModalKeyTracking() {
  altHeld.value = false;
  modalKeyAbort?.abort();
  modalKeyAbort = undefined;
}

function startModalKeyTracking() {
  stopModalKeyTracking();
  const controller = new AbortController();
  modalKeyAbort = controller;
  const { signal } = controller;
  window.addEventListener(
    "keydown",
    (ev) => {
      if (!isAutoLinkModalActive()) {
        stopModalKeyTracking();
        return;
      }
      if (ev.key === "Alt" || ev.altKey) {
        altHeld.value = true;
      }
      handleModalKeydown(ev);
    },
    { capture: true, signal },
  );
  window.addEventListener(
    "keyup",
    (ev) => {
      if (ev.key === "Alt" || !ev.altKey) {
        altHeld.value = false;
      }
      if (!isAutoLinkModalActive()) {
        stopModalKeyTracking();
      }
    },
    { capture: true, signal },
  );
  window.addEventListener("blur", () => stopModalKeyTracking(), { signal });
}

/** 弹窗打开时由 `AdvancedUEditor.showAutoLinkList` 调用：聚焦搜索框，若编辑器有选中文本则以之为关键词自动搜索 */
function init() {
  $(resultFrame.value!).find(".mcmodder-mark-greenyellow").removeClass("mcmodder-mark-greenyellow");
  startModalKeyTracking();
  void reloadLocalItems();
  keyInput.value!.focus();
  const selectedText = getEditorSelectedContent()?.textContent ?? "";
  const hasSelection = selectedText.length > 0;
  shouldHideSelectedContentStyle.value = !hasSelection;
  if (hasSelection) {
    style.value = 0;
    keyInput.value!.value = selectedText;
    submitButton.value!.click();
  } else {
    const savedStyle = Number(configs.value.getSettings("preferredAutolinkStyle"));
    style.value = savedStyle === 1 || savedStyle === 2 ? savedStyle : 1;
  }
}

/** 交由 createModal 阻止弹窗内按键向宿主外层冒泡（具体快捷键由 startModalKeyTracking 统一承接） */
const interceptEvents = {
  keydown: () => {},
} as const;

defineExpose({
  init,
  interceptEvents,
});
</script>

<style scoped>
/* 列表项图标位于 AutoLink*Option 子组件内，需穿透作用域 */
.edit-autolink-frame :deep(i) {
  margin-right: 3px;
}

.edit-autolink-frame .title {
  color: var(--mcmodder-color-text);
  text-shadow: 1px 1px 1px var(--mcmodder-color-text-shadow);
}

.edit-autolink-frame .tips {
  color: var(--mcmodder-quiet-text-secondary);
}

.edit-autolink-list {
  min-height: 100px;
  max-height: 400px;
  overflow: auto;
  position: relative;
}

.edit-autolink-list .mcmodder-loading-container {
  top: 0;
  width: 100%;
  height: 100%;
  position: absolute;
}

.edit-autolink-footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}

.edit-autolink-source {
  text-align: center;
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
  font-size: 15px;
}

.edit-autolink-manage {
  text-align: center;
}

.edit-autolink-manage-link {
  color: var(--mcmodder-color-link);
  text-decoration: none;
  font-size: 13px;
}

.edit-autolink-manage-link:hover {
  text-decoration: underline;
}

.edit-autolink-list li {
  position: relative;
  cursor: var(--mcmodder-cursor-hand);
}

.edit-autolink-list li > :deep(div) {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px;
}

.edit-autolink-list li > :deep(div > img.item-img) {
  flex-shrink: 0;
}

.edit-autolink-list li > :deep(div > a) {
  flex: 1;
  min-width: 0;
}

.edit-autolink-list li > .item-shortcut {
  position: absolute;
  left: 6px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 4px;
  border-radius: 3px;
  border: 1px solid var(--mcmodder-quiet-line);
  background-color: var(--mcmodder-quiet-surface);
  color: var(--mcmodder-color-text);
  font-family: var(--mcmodder-font-monospace);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  user-select: none;
  z-index: 2;
  transition:
    opacity 0.12s ease,
    visibility 0.12s ease;
}

.edit-autolink-list.alt-held li > .item-shortcut {
  opacity: 1;
  visibility: visible;
}

.edit-autolink-list li:not(.empty):not(.limit):hover,
.edit-autolink-list li:not(.empty):not(.limit).selected:hover {
  background-color: var(--mcmodder-quiet-surface-sunken);
}

.edit-autolink-list li:not(.empty):not(.limit).selected {
  background-color: var(--mcmodder-quiet-surface-sunken);
  box-shadow: inset 2px 0 0 var(--mcmodder-quiet-state);
}
</style>

<style>
/* 自动链接宿主弹窗外壳宽度（非 scoped，作用于 SweetAlert2 外框） */
.swal2-popup.mcmodder-autolink-modal {
  width: min(720px, 92vw);
}
</style>
