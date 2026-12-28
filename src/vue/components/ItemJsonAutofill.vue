<template>
  <ul class="tab-ul mcmodder-quiet">
    <li class="tab-li mcmodder-json-autofill">
      <p class="title">JSON快速填充:</p>
      <input
        v-model="raw"
        class="mcmodder-monospace form-control"
        placeholder="粘贴 JSON 物品导出行于此处以快速填充基本信息..."
      />
      <div class="mcmodder-interpolate-container" :class="raw.trim() ? '' : 'collapsed'">
        <div class="interpolate-inner">
          <p v-if="errorMessage" class="text-danger">{{ errorMessage }}</p>
          <template v-else-if="confirmPending">
            <p class="text-muted">
              已载入导出行。当前页是已有资料（/item/edit/），点「填充」才写入表单；脚本只填表，不会自动保存或提交。
            </p>
            <button class="btn btn-primary btn-sm" type="button" @click="fillNow()">填充</button>
          </template>
          <p v-else-if="missingLabels.length === 0" class="text-success">
            <i class="fa fa-check" /> 所有字段均已成功导入！
          </p>
          <p v-else class="text-muted">
            这些字段没有在导出行中找到：<span class="text-warning"
              ><strong>{{ missingLabels.join("、") }}</strong></span
            >
          </p>
        </div>
      </div>
    </li>
  </ul>
</template>

<script setup lang="ts">
/**
 * 编辑页 JSON 快速填充卡（第 6 步前门提交消费端，规格 JSON-GUI-SPEC §15.2）。
 * 上游 6e77845 ItemJsonAutofill 同构 + 两处 Lite 改动：
 * - 矿词拆词走 `parseOredictList`（上游 `split(", ")` 在 4e31a74 无空格正典形态下整段塞进一行）；
 * - `/item/edit/` 上 `?i=` 载入不直填表单（挂起等「填充」）——防止打开现网资料页即静默
 *   覆盖既有字段（用户编辑积累未完成，数据安全优先；手动粘贴不受影响）。
 * 解析统一走 `normalizeExportedItem`（与 /json 导入同一归一化路径）。
 *
 * **红线**：本组件只写表单字段，绝不触碰站点保存/提交按钮——发布动作永远是用户本人
 * （2026-11-30 用户指令）。
 */
import { ref, shallowRef, watch } from "vue";
import { normalizeExportedItem, parseOredictList } from "../../jsonframe/JsonFrameData.ts";
import { Utils } from "../../Utils.ts";

/** 填充目标字段 → 展示名（缺字段报告用；上游同表，metadata 不参与填充故不列） */
const itemExportableFields = {
  name: "主要名称",
  registerName: "注册名",
  englishName: "次要名称",
  smallIcon: "小图标",
  largeIcon: "大图标",
  OredictList: "矿物词典",
  maxStackSize: "最大叠加",
  maxDurability: "最大耐久",
} as const;

const raw = ref("");
const missingFields = shallowRef<string[]>([]);
const errorMessage = ref<string | null>(null);
/** ?i= 载入且当前为已有资料页：挂起自动填充，等「填充」按钮（规格 §15.2 数据安全设计） */
const confirmPending = ref(false);

const missingLabels = shallowRef<string[]>([]);
watch(missingFields, (fields) => {
  missingLabels.value = fields.map(
    (field) => itemExportableFields[field as keyof typeof itemExportableFields] ?? field,
  );
});

const isEditPage = /^\/item\/edit\//.test(location.pathname);

/** 每个输入序号对应一次解析：丢弃图标缩放较慢导致的过期结果 */
let fillToken = 0;

/** 把当前 `raw` 解析并写入表单字段（映射与上游 6e77845 / 29b6201 / 4bb0a04 同构） */
async function fillNow() {
  const token = ++fillToken;
  confirmPending.value = false;
  let data: UnpurifiedItem;
  try {
    data = JSON.parse(raw.value);
  } catch (e) {
    if (token !== fillToken) return;
    errorMessage.value =
      e instanceof SyntaxError
        ? "解析失败，请检查输入的 JSON 语法是否正确..."
        : "解析物品导入行时遇到了未知错误...";
    console.error("[Mcmodder] JSON 快速填充解析失败：", e);
    return;
  }
  try {
    const item = await normalizeExportedItem(data);
    if (token !== fillToken) return;
    const allFields = new Set(Object.keys(itemExportableFields));
    Object.keys(item).forEach((field) => allFields.delete(field));
    missingFields.value = [...allFields];

    item.smallIcon = Utils.appendBase64ImgPrefix(item.smallIcon);
    item.largeIcon = Utils.appendBase64ImgPrefix(item.largeIcon);
    if (item.name === item.englishName) {
      delete item.englishName;
    }
    $("[data-multi-id=name]").val(item.name);
    $("[data-multi-id=ename]").val(item.englishName ?? "");
    // 实体导出行归一化会显式写入 smallIcon: ""，保留 "in" 检查以同步清空原有小图标
    if ("smallIcon" in item)
      $("#icon-32x")
        .val(item.smallIcon ?? "")
        .change();
    if ("largeIcon" in item)
      $("#icon-128x")
        .val(item.largeIcon ?? "")
        .change();
    if (item.OredictList !== undefined) {
      const oredictInput = $("[data-multi-id=oredict]");
      const oredicts = parseOredictList(item.OredictList);
      oredictInput.tagsinput("removeAll");
      oredicts.forEach((tag) => oredictInput.tagsinput("add", tag));
    }
    if (item.maxDurability) $("#item-damage").val(item.maxDurability);
    $("#item-maxstack").val(item.maxStackSize ?? "");
    let regName = item.registerName ?? "";
    if (item.type === "Entity") {
      regName = regName.replace(":entities/", ":");
    }
    $("#item-regname").val(regName);
    if (item.metadata) $("#item-metadata").val(item.metadata);
  } catch (e) {
    if (token !== fillToken) return;
    errorMessage.value = `填充失败：${String(e)}`;
    console.error("[Mcmodder] JSON 快速填充写入表单失败：", e);
    return;
  }
  if (token !== fillToken) return;
  errorMessage.value = null;
}

watch(raw, (text) => {
  if (!text.trim()) {
    // 清空输入 = 收起状态区，重置全部状态，并使进行中的异步解析失效
    fillToken++;
    errorMessage.value = null;
    missingFields.value = [];
    confirmPending.value = false;
    return;
  }
  if (confirmPending.value) return; // ?i= 挂起态：唯一入口是「填充」按钮
  void fillNow();
});

/** `?i=` 消费端入口：ItemEditorInit 读到交互数据后调用（规格 §15.2） */
function loadJSON(text: string) {
  // 先置挂起标记再赋值，watch 才会跳过自动填充；/item/add/（空表单）保持上游直填语义
  if (isEditPage) confirmPending.value = true;
  raw.value = text;
}

defineExpose({
  loadJSON,
});
</script>

<style lang="css">
.mcmodder-json-autofill {
  font-size: 14px;
  margin-top: var(--mcmodder-width-padding-2);
}

.mcmodder-json-autofill .form-control {
  font-size: inherit;
  border-radius: var(--mcmodder-matrix-radius-sm);
  border: 1px solid var(--mcmodder-quiet-line);
  background-color: var(--mcmodder-quiet-surface-sunken);
  box-shadow: none;
}

.mcmodder-json-autofill .form-control:focus {
  outline: none;
  border-color: var(--mcmodder-quiet-line);
  box-shadow: inset 0 0 0 2px var(--mcmodder-quiet-focus);
}

.mcmodder-json-autofill strong {
  font-size: inherit !important;
}

.mcmodder-json-autofill .btn {
  margin-top: 4px;
}
</style>
