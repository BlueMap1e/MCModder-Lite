<template>
  <div class="center-setting-block" :class="{ 'mcmodder-setting-sub': isSub }">
    <div class="setting-item">
      <span v-if="type !== 'checkbox'">
        <MatchedText :text="titleText" :ranges="matchedRanges?.title" />
      </span>
      <CheckboxInput
        v-if="type === 'checkbox'"
        :id="domId"
        :title="title"
        :title-ranges="matchedRanges?.title"
        :value="value as boolean"
        :on-successful-change="onConfigSuccessfulChange"
        :with-label="true"
      />
      <TextInput
        v-else-if="type === 'text'"
        :title="title"
        :value="value as string"
        :on-successful-change="onConfigSuccessfulChange"
      />
      <ColorpickerInput
        v-else-if="type === 'colorpicker'"
        :title="title"
        :value="value as string"
        :on-successful-change="onConfigSuccessfulChange"
      />
      <ThemePackInput
        v-else-if="type === 'themepack'"
        :title="title"
        :value="value as string"
        :configs="configs"
        :on-successful-change="onConfigSuccessfulChange"
      />
      <NumberInput
        v-else-if="type === 'number'"
        :title="title"
        :value="value as number"
        :on-successful-change="onConfigSuccessfulChange"
        :range="range"
      />
      <SliderInput
        v-else-if="type === 'slider'"
        :title="title"
        :value="value as number"
        :on-successful-change="onConfigSuccessfulChange"
        :range="finiteRange!"
      />
      <DropdownMenuInput
        v-else-if="type === 'dropdownMenu'"
        :title="title"
        :value="value as number"
        :on-successful-change="onConfigSuccessfulChange"
        :range="valueSet!"
      />
      <KeybindInput
        v-else-if="type === 'keybind'"
        :title="title"
        :value="value as Key"
        :on-successful-change="onConfigSuccessfulChange"
      />
      <BackgroundPoolInput
        v-else-if="type === 'backgroundPool'"
        :id="domId"
        :configs="configs"
        :parent="parent"
        :title="title"
        :value="value as number"
        :on-successful-change="onConfigSuccessfulChange"
      />
      <PinnedModsEditorInput
        v-else-if="type === 'pinnedModsEditor'"
        :id="domId"
        :configs="configs"
        :parent="parent"
        :title="title"
        :value="value as string"
        :on-successful-change="onConfigSuccessfulChange"
      />
      <slot name="afterInput" />
    </div>
    <!-- 设置项描述内含 <del>/<code>/<a> 等排版标签，无法用纯文本渲染；内容来自 ConfigLoader 自身的静态配置，已过 sanitizeHTML -->
    <!-- 排版标签本身不参与匹配也不占位，故逐段渲染：标签段原样输出，文本段交给 MatchedText 高亮 -->
    <p class="text-muted">
      <template v-for="(segment, index) in descriptionSegments" :key="index">
        <!-- eslint-disable-next-line vue/no-v-html -- 片段取自已清洗的整段描述，此处按原样输出排版标签 -->
        <span v-if="segment.isTag" v-html="segment.text" />
        <MatchedText
          v-else
          :text="segment.text"
          :ranges="clipRanges(segment, matchedRanges?.description)"
        />
      </template>
    </p>
    <slot name="afterItem" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef } from "vue";
import { ConfigUtils } from "../../../config/ConfigUtils";
import { Utils } from "../../../Utils";
import { THEME_PRESETS } from "../../../config/themePresets";
import CheckboxInput from "../input/CheckboxInput.vue";
import TextInput from "../input/TextInput.vue";
import ColorpickerInput from "../input/ColorpickerInput.vue";
import ThemePackInput from "../input/ThemePackInput.vue";
import NumberInput from "../input/NumberInput.vue";
import SliderInput from "../input/SliderInput.vue";
import DropdownMenuInput from "../input/DropdownMenuInput.vue";
import KeybindInput from "../input/KeybindInput.vue";
import BackgroundPoolInput from "../input/BackgroundPoolInput.vue";
import PinnedModsEditorInput from "../input/PinnedModsEditorInput.vue";
import { useSanitizedHTML } from "../../composables/useSanitizedHTML";
import type { ConfigRepository } from "../../../config/ConfigRepository.ts";
import type { ConfigMatchRanges } from "../../../types/props";
import type { Mcmodder } from "../../../Mcmodder";
import MatchedText from "../MatchedText";

interface Props {
  id: ConfigurableSettings["id"];
  cfgutils: ConfigUtils;
  configs: ConfigRepository;
  /** 宿主实例：背景图池要经 `parent.web.createRequest` 下载外链图片 */
  parent: Mcmodder;
  matchedRanges?: ConfigMatchRanges;
}

const props = withDefaults(defineProps<Props>(), {
  matchedRanges: undefined,
});
const configOption = shallowRef(props.cfgutils.options[props.id]);
const type = ref<Readonly<InputType>>(configOption.value.type);
// 子选项标记：ConfigurableSettings 是注册字面量的派生联合，只有注册带 sub 的条目
// 类型上才有该属性，联合访问必须收敛断言（ConfigLoader 的 tabFillFocusQty，2026-12-06）
const isSub = computed(() => !!(configOption.value as { sub?: boolean }).sub);
const title = computed(() => configOption.value.title);

/** DOM id 一律加 mcmodder 前缀：配置 id 是通用词（如 blockAds），裸用会被
 *  广告拦截扩展的元素隐藏规则（uBlock Origin 等）按 id 命中，整个控件被
 *  display:none（Firefox + uBO 实测复现，Chromium 无该过滤所以探针测不出）。 */
const domId = computed(() => `mcmodder-setting-${props.id}`);
/** 标题（含紧跟其后的冒号与两侧空格）；命中区间相对标题本体，故结尾附加内容不影响高亮位置 */
const titleText = computed(() => `${title.value}: `);
const value = props.configs.getSettingsWritableRef(props.id);
// computed(() => configs.getSettings(id) ?? configOption.value.value);

const opt = computed(() => {
  const data = configOption.value;
  const type = data.type;
  switch (type) {
    case "checkbox":
      return {};
    case "text":
      return {};
    case "colorpicker":
      return {};
    case "number":
      return { range: data.range as InputValueNumericRange };
    case "slider":
      return { finiteRange: data.range as InputValueFiniteNumericRange };
    case "dropdownMenu": {
      const valueSet = { ...data.range } as InputValueSet;
      const defaultValue = data.value as number;
      if (typeof valueSet[defaultValue] === "string") {
        valueSet[defaultValue] += " (默认)";
      } else {
        valueSet[defaultValue].text += " (默认)";
      }
      return { valueSet };
    }
    case "keybind":
      return {};
    case "backgroundPool":
      return {};
    case "pinnedModsEditor":
      return {};
  }
  throw new Error("未支持的设置控件类型（InputType），请检查 ConfigLoader 的 type 字段");
});
const range = computed(() => opt.value.range);
const finiteRange = computed(() => opt.value.finiteRange);
const valueSet = computed(() => opt.value.valueSet);

/**
 * 保存成功：**刻意静默**（2026-12-13 用户裁定）。
 *
 * 原实现每次保存成功都 `Utils.commonMsg(...)` 弹一条站点 toast；站点那条是
 * `iziToast` topCenter、3 秒寿命、无同族合并，于是「3 秒内改 10 项」= 屏幕上
 * 同时叠 10 条 54px 横条（实测 8 条即占掉 487px 半屏），把设置页整个盖住。
 *
 * 静默的依据：控件本身即是反馈（勾选/滑杆/颜色实时生效），页面顶部另有「多数设置
 * 修改后需刷新页面才会生效」的提示；成功确认没有新信息，属于打断式噪声。
 * **失败仍然提示**：`useInputBase` 的校验失败路径照旧 `commonMsg(msg, false)`。
 * 页面级动作（导入/导出、图池批量）保留各自的状态行/toast——它们有总量、低频。
 */
function onConfigSuccessfulChange(resp: InputValidInfo<typeof value.value>) {
  if (resp.final !== undefined) {
    value.value = resp.final;
  }
}

/**
 * 默认值 → 面板可读文案。
 * 主题样式包存的是内部 id（`graphite` 等），必须换回面板上的中文名；
 * 其余类型沿用原来的类型化显示。
 */
function formatDefaultValue(type: string, value: unknown): string {
  if (type === "themepack") {
    if (value === "custom") return "自定义";
    const id = String(value);
    return THEME_PRESETS.find((preset) => preset.id === id)?.name ?? id;
  }
  if (typeof value === "boolean") return value ? "开启" : "关闭";
  if (typeof value === "number") return value.toLocaleString();
  if (value !== null && typeof value === "object") return Utils.keyToString(value as Key);
  return String(value || "空");
}

const description = computed(() => {
  const option = configOption.value;
  if (option.type === "dropdownMenu") {
    return configOption.value.description;
  }
  let list = [];
  let val = option.value;
  if (val != null) list.push(`默认：${formatDefaultValue(option.type, val)}`);
  const range = ("range" in option ? option.range : [null, null]) as InputValueNumericRange;
  let l = range[0],
    r = range[1];
  let tl = l?.toLocaleString(),
    tr = r?.toLocaleString();
  if (l !== null && r !== null) list.push(`允许范围：${tl} ~ ${tr}`);
  else if (l !== null) list.push(`最小值：${tl}`);
  else if (r !== null) list.push(`最大值：${tr}`);
  let appendix = list.length ? `（${list.join("；")}）` : ``;
  return `${option.description}${appendix}`;
});

/** `description` 含排版标签，渲染前统一过一遍 sanitizeHTML */
const safeDescription = useSanitizedHTML(() => description.value);

/** 介绍文本按「HTML 标签 / 纯文本」切分出的片段 */
interface DescriptionSegment {
  /** 是否为 HTML 标签段（标签段需按原样输出，不参与匹配也不占位） */
  isTag: boolean;
  /** 片段文本 */
  text: string;
  /** 该片段在「剔除标签后的纯文本流」中的起始偏移 */
  offset: number;
}

/**
 * 把一段（已清洗的）HTML 介绍文本切分成标签段与文本段。
 * 文本段各自记录自己在**纯文本流**中的偏移，从而让「按纯文本计算的命中区间」对齐到具体片段上。
 */
function splitDescription(html: string): DescriptionSegment[] {
  const segments: DescriptionSegment[] = [];
  let offset = 0;
  html.split(/(<[^>]*>)/).forEach((text) => {
    if (!text) return;
    const isTag = text.startsWith("<");
    segments.push({ isTag, text, offset });
    if (!isTag) offset += text.length;
  });
  return segments;
}

const descriptionSegments = computed<DescriptionSegment[]>(() =>
  splitDescription(safeDescription.value),
);

/** 把整段介绍的命中区间裁剪到某个文本段内，并换算成该段自身的偏移 */
function clipRanges(segment: DescriptionSegment, ranges?: [number, number][]) {
  if (!ranges) return;
  const start = segment.offset;
  const end = start + segment.text.length;
  const clipped = ranges
    .map(([l, r]) => [Math.max(l, start) - start, Math.min(r, end) - start] as [number, number])
    .filter(([l, r]) => r > l);
  return clipped.length ? clipped : undefined;
}
</script>
