<template>
  <Collapsible :on-click="onClick">
    <template #header>
      <span class="name" v-text="name" />
      <span class="size" v-text="Utils.getFormattedSize(rawSize ?? 0)" />
    </template>
    <template #content>
      <GenericTable
        :id="`mcmodder-config-table-${id}`"
        ref="table"
        :parent="parent"
        :column-options="columnOptions"
      />
      <slot />
    </template>
  </Collapsible>
</template>

<script
  setup
  lang="ts"
  generic="
    K extends keyof AppStorage,
    TConfig extends object = Extract<AppStorage[K], object>,
    TData extends TableAcceptable = Extract<TConfig, TableAcceptable>
  "
>
import { ref, useTemplateRef } from "vue";
import Collapsible from "../Collapsible.vue";
import { GM_getValue } from "$";
import { Utils } from "../../../Utils.ts";
import GenericTable from "../table/GenericTable.vue";
import type { ConfigResourceInteractorProps } from "../../../types/props.d.ts";

let isShown = false;

const props = withDefaults(defineProps<ConfigResourceInteractorProps<K, TConfig, TData>>(), {
  configParser: () => (config: string) => JSON.parse(config || "{}") as TConfig,
  dataParser: () => (_key: string, item: unknown) => item as TData,
});
const table = useTemplateRef("table");
const rawSize = ref<number | undefined>((GM_getValue(props.id) as string | undefined)?.length);

function load() {
  const rawData = GM_getValue(props.id) as string | undefined;
  rawSize.value = typeof rawData === "string" ? rawData.length : undefined;
  if (!rawData) {
    table.value!.setAllData([]);
    table.value!.refreshAll();
    return;
  }
  let config: TConfig;
  try {
    config = props.configParser(rawData);
  } catch (err) {
    console.warn(`ConfigResourceInteractor: 解析 ${String(props.id)} 失败`, err);
    table.value!.setAllData([]);
    table.value!.refreshAll();
    Utils.commonMsg(`读取「${props.name}」数据失败，请检查存储内容格式。`, false);
    return;
  }
  if (!config || typeof config !== "object") {
    table.value!.setAllData([]);
    table.value!.refreshAll();
    return;
  }
  table.value!.showLoading();
  const rows = Object.entries(config).map(([key, value]) => props.dataParser(key, value));
  table.value!.setAllData(rows);
  table.value!.refreshAll();
}

function onClick() {
  if (!isShown) {
    load();
    table.value!.show();
    isShown = true;
  } else {
    isShown = false;
  }
}

defineExpose({
  table,
});
</script>
