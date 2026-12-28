<template>
  <div class="version-helper mcmodder-quiet">
    <fieldset>
      <legend class="mcmodder-vh-legend">从其他网站获取版本列表</legend>
      <div class="mcmodder-vh-callout">
        <p>对比结果仅供参考，提交日志前请核对版本号与日期。</p>
      </div>
      <div class="mcmodder-vh-bar">
        <div class="mcmodder-vh-platforms">
          <button
            v-for="p in platformIds"
            :key="p"
            :class="{ active: active === p }"
            type="button"
            :disabled="querying"
            @click="switchPlatform(p)"
          >
            {{ modules[p].label }}
          </button>
        </div>

        <input
          v-model="queryText"
          class="form-control"
          :placeholder="modules[active].placeholder"
          @keydown.enter="onQuery"
        />
        <button
          class="btn btn-default btn-sm"
          type="button"
          title="从模组资料/编辑页读取已登记的项目 ID / GitHub 仓库"
          :disabled="querying"
          @click="onFetchID"
        >
          从资料页读取
        </button>
        <button
          class="btn btn-primary btn-sm mcmodder-vh-query-btn"
          type="button"
          :disabled="querying"
          @click="onQuery"
        >
          查询
        </button>
      </div>

      <div
        v-if="hasLoaded || statusText || (active === 'gh' && ghQuota)"
        class="mcmodder-vh-status-bar"
      >
        <div class="mcmodder-vh-status-left">
          <span v-if="statusError" class="mcmodder-vh-status-error">{{ statusText }}</span>
          <span v-else-if="querying || statusText" class="mcmodder-vh-status-msg">{{
            statusText
          }}</span>
          <template v-else-if="hasLoaded">
            <div class="mcmodder-vh-filters" role="group" aria-label="结果筛选">
              <button
                type="button"
                :class="{ active: filterMode === 'all' }"
                @click="setFilter('all')"
              >
                全部 {{ counts.total }}
              </button>
              <button
                type="button"
                :class="{ active: filterMode === 'unmatched' }"
                :disabled="counts.unmatched === 0"
                @click="setFilter('unmatched')"
              >
                待补全 {{ counts.unmatched }}
              </button>
              <button
                type="button"
                :class="{ active: filterMode === 'review' }"
                :disabled="counts.review === 0"
                @click="setFilter('review')"
              >
                需核对 {{ counts.review }}
              </button>
            </div>
            <span class="mcmodder-vh-meta-summary">已匹配 {{ counts.matched }}</span>
          </template>
        </div>

        <div class="mcmodder-vh-status-right">
          <span v-if="metaTimeText" class="mcmodder-vh-meta-time">{{ metaTimeText }}</span>
          <!-- GitHub 匿名额度徽章：仅 GitHub 渠道且观测到限额头时显示（按 IP 计，
               共享出口下他人用量也会占用，故数值可能无故下降——可视化以免误解） -->
          <span
            v-if="active === 'gh' && ghQuota"
            class="mcmodder-vh-quota"
            :class="{ exhausted: ghQuota.remaining === 0 }"
            :title="
              ghQuota.resetAt
                ? `匿名额度按出口 IP 计 60 次/小时，约 ${ghQuota.resetAt} 重置`
                : '匿名额度按出口 IP 计 60 次/小时'
            "
          >
            额度 {{ ghQuota.remaining }}/{{ ghQuota.limit }}
          </span>
        </div>
      </div>

      <div v-if="!hasLoaded && !querying" class="mcmodder-quiet-empty mcmodder-vh-empty">
        输入项目 ID / 链接后点「查询」，或「从资料页读取」
      </div>
      <div
        v-else-if="hasLoaded && allRows.length === 0 && !querying"
        class="mcmodder-quiet-empty mcmodder-vh-empty"
      >
        该项目在 {{ modules[active].label }} 上没有文件
      </div>

      <!-- 宽屏下 overflow: visible 使表头可页面级吸顶；容器窄于 860px 时由容器查询切回横向滚动 -->
      <div
        v-show="(hasLoaded && allRows.length > 0) || querying"
        class="mcmodder-vh-table-shell"
        :class="{ 'mcmodder-vh-stale': statusError && hasLoaded && allRows.length > 0 }"
      >
        <div class="mcmodder-vh-table-wrap">
          <GenericTable
            ref="table"
            :parent="parent"
            :attr="{ id: 'mcmodder-version-menu' }"
            :column-options="columnOptions"
            :row-class="rowClass"
            :disable-virtual="true"
          />
        </div>
        <div v-if="truncatedCount > 0" class="mcmodder-vh-more">
          <button class="btn btn-default btn-sm" type="button" @click="expandAllRows">
            显示全部（{{ filteredRows.length }}）
          </button>
        </div>
      </div>
    </fieldset>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, useTemplateRef } from "vue";
import type { Mcmodder } from "../../Mcmodder";
import { Utils } from "../../Utils.ts";
import GenericTable from "./table/GenericTable.vue";
import { GM_openInTab } from "$";

interface Props {
  parent: Mcmodder;
}

const { parent } = defineProps<Props>();

/** 平台发布日期与百科收录日期允许的自然日差；超过才提示核对（1 天过窄，放宽到 7 天） */
const DATE_DIFF_WARN_DAYS = 7;
/** 长列表默认渲染前 50 行，超出部分通过按钮展开，避免把页面下方的百科日志列表顶得过远 */
const INITIAL_ROW_LIMIT = 50;
const captchaAttemptMaxLimit = 2;
const captchaAttemptInterval = 5000;

type PlatformId = "cf" | "mr" | "gh";
type FilterMode = "all" | "unmatched" | "review";

/** 平台无关的文件行（拉取层产出，匹配层再加工成 GameVersionCompareEntry） */
interface NormalizedRow {
  platform: PlatformId;
  /** 该平台的查询键（CF 数字项目 ID / MR slug / GitHub owner-repo），补全日志链接需要 */
  projectKey: string;
  fileID: number | string;
  fileUrl?: string;
  releaseType: string;
  displayName: string;
  gameVersions: string[];
  loaders: string[];
  releaseTime: Date;
}

/** 平台模块：新增平台（如 GitHub Releases）实现同一接口即可接入 */
interface PlatformModule {
  label: string;
  nameColumnLabel: string;
  placeholder: string;
  /** 输入（ID 或链接）→ 查询键；失败时内部已给出提示，返回 null */
  parseInput(raw: string): Promise<string | null>;
  /** 查询键 → 文件列表；内部处理分页与人机验证，失败抛错 */
  fetchList(queryKey: string): Promise<NormalizedRow[]>;
}

type VersionHelperRow = GameVersionCompareEntry;

const table = useTemplateRef("table");
/** 首选来源设置（dropdownMenu 数值键）→ 平台 id；缺省 CurseForge（匿名额度稳定，与
 *  ConfigLoader 的默认值保持一致）。
 *  设置只决定初始平台，面板内切换仅本会话有效，不回写设置 */
const PLATFORM_BY_SETTING: Record<number, PlatformId> = { 0: "cf", 1: "mr", 2: "gh" };
const active = ref<PlatformId>(
  PLATFORM_BY_SETTING[Number(parent.configRepository.getSettings("versionHelperPlatform"))] ?? "cf",
);
const queryText = ref("");
const statusText = ref("");
const statusError = ref(false);
const querying = ref(false);
const hasLoaded = ref(false);
const allRows = shallowRef<VersionHelperRow[]>([]);
const filterMode = ref<FilterMode>("all");
const showAllRows = ref(false);
const fetchedAt = ref<number | null>(null);
const isCachedView = ref(false);

/** 各平台输入框文案与查询结果缓存（会话内有效，切换平台回显；查询按钮始终强制刷新） */
const platformText: Record<PlatformId, string> = { cf: "", mr: "", gh: "" };
const resultCache: Record<PlatformId, { rows: VersionHelperRow[]; fetchedAt: number } | null> = {
  cf: null,
  mr: null,
  gh: null,
};
const platformIds: PlatformId[] = ["cf", "mr", "gh"];

function setStatus(text: string, isError = false) {
  statusText.value = text;
  statusError.value = isError;
}

/** 补零日期（YYYY-MM-DD）：不改共享的 Utils.getFormattedDate，避免影响其他调用方 */
function fmtDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** 按本地自然日计算两个日期相差天数（避免因午后时间戳与 00:00 相减把同日四舍五入成 1 天） */
function calendarDayDiff(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round(Math.abs(ua - ub) / 864e5);
}

/** 已知加载器规范名映射（用于 CF 原始标签与 MR loaders 字段归一化） */
const KNOWN_LOADERS: Record<string, string> = {
  forge: "Forge",
  neoforge: "NeoForge",
  fabric: "Fabric",
  quilt: "Quilt",
  liteloader: "LiteLoader",
  rift: "Rift",
};

function extractLoaders(tags: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const key = raw.trim().toLowerCase();
    const norm = KNOWN_LOADERS[key];
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

function isNeedsReview(row: VersionHelperRow): boolean {
  return row.dateDiffDays !== undefined && row.dateDiffDays > DATE_DIFF_WARN_DAYS;
}

const counts = computed(() => {
  const rows = allRows.value;
  let matched = 0;
  let review = 0;
  for (const r of rows) {
    if (r.mcmodVer) matched++;
    if (isNeedsReview(r)) review++;
  }
  return {
    total: rows.length,
    matched,
    unmatched: rows.length - matched,
    review,
  };
});

const filteredRows = computed(() => {
  const rows = allRows.value;
  if (filterMode.value === "unmatched") return rows.filter((r) => !r.mcmodVer);
  if (filterMode.value === "review") return rows.filter((r) => isNeedsReview(r));
  return rows;
});

const truncatedCount = computed(() =>
  showAllRows.value ? 0 : Math.max(0, filteredRows.value.length - INITIAL_ROW_LIMIT),
);

const metaTimeText = computed(() => {
  if (!fetchedAt.value) return "";
  const t = Utils.getFormatted24hTime(new Date(fetchedAt.value));
  return isCachedView.value ? `${t} · 会话缓存` : t;
});

function rowClass(row: VersionHelperRow): string | undefined {
  if (isNeedsReview(row)) return "mcmodder-vh-row-review";
  if (!row.mcmodVer) return "mcmodder-vh-row-unmatched";
  return undefined;
}

function syncTableRows() {
  const rows = filteredRows.value;
  const visible =
    showAllRows.value || rows.length <= INITIAL_ROW_LIMIT ? rows : rows.slice(0, INITIAL_ROW_LIMIT);
  table.value?.setAllData(visible);
}

function setFilter(mode: FilterMode) {
  if (mode === filterMode.value) return;
  filterMode.value = mode;
  showAllRows.value = false;
  syncTableRows();
}

function expandAllRows() {
  showAllRows.value = true;
  syncTableRows();
}

/* ---------- 百科侧：版本列表 DOM 快照（每次查询时重新采集） ---------- */

function getVersionList(): GameVersion[] {
  const out: GameVersion[] = [];
  $(".version-content-block").each((i, e) => {
    e.id = "mcmodder-log-" + i;
    const mcRowVer = $(e).parent().attr("data-frame") ?? "";
    const mcver = mcRowVer
      .replaceAll(" ", "")
      .split(/[\/,&\u3001]/)
      .filter(Boolean);
    const name = $(e).find(".name").text();
    const timeText = $(e).find(".time").text().trim();
    const dateKnown = Boolean(timeText) && timeText !== "未知时间";
    out.push({
      date: dateKnown ? new Date(timeText) : new Date(0),
      name,
      mcver,
      logid: i,
      dateKnown,
      // 每条日志的编辑按钮（/class/version/edit/<logid>/），匹配成功后作为「编辑」入口
      editLink: $(e).find(".tools .edit a").attr("href") || undefined,
    });
  });
  return out;
}

/* ---------- 共享匹配器：模组版本 + MC 版本双维，顺序无关 ---------- */

/** 打包/加载器噪音词（整词剔除，不误伤版本号数字段） */
const NOISE_TOKENS = new Set([
  "forge",
  "fabric",
  "quilt",
  "neoforge",
  "alpha",
  "beta",
  "release",
  "hotfix",
  "snapshot",
  "universal",
  "jar",
]);

/** 名称 → 版本型 token：小写、按常见分隔符切分、剥 v 前缀、剔噪音词，只保留「含点号的数字段」 */
function versionTokensOf(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/\.jar$/i, "")
    .split(/[\s_/,;+()[\]~-]+/)
    .map((t) => t.replace(/^v(?=\d)/, ""))
    .filter((t) => !NOISE_TOKENS.has(t) && /^\d+(\.\d+)+$/.test(t));
}

/** 版本相等比较：按数字段逐段比较，1.4 与 1.4.0 视为相等 */
function versionEq(a: string, b: string): boolean {
  const ka = a.split(".").map((n) => Number(n) || 0);
  const kb = b.split(".").map((n) => Number(n) || 0);
  const len = Math.max(ka.length, kb.length);
  for (let i = 0; i < len; i++) if ((ka[i] ?? 0) !== (kb[i] ?? 0)) return false;
  return true;
}

/**
 * 从「名称 + MC 版本列表」中提取模组版本：剔除 MC 版本维度后取首个版本 token。
 * 旧实现只比「最后一个连字符段」且 MR 侧用字符类误剥字符，导致
 * 「1.21.1-1.4.2」对「v1.4.2-1.21.1」这类顺序不一致的命名全部失配。
 */
function modVersionOf(name: string, mcvers: string[]): string | null {
  const mcSet = new Set(mcvers.map((m) => m.trim().toLowerCase()).filter(Boolean));
  const tokens = versionTokensOf(name);
  const kept = tokens.filter((t) => !mcSet.has(t));
  if (kept.length) return kept[0];
  // 名称里的版本 token 全部被 MC 维度吃掉 → 没有可配的模组版本
  if (mcvers.some((m) => /^\d/.test(m))) return null;
  // MC 维度缺失（如「未分类」）：跳过经典 MC 版本段（1.x）后取首个兜底
  return tokens.find((t) => !/^1\./.test(t)) ?? tokens[0] ?? null;
}

/** 把拉取结果与百科日志做双维匹配；多命中时取收录日期与发布日期最接近的一条 */
function matchWikiLogs(rows: NormalizedRow[]): VersionHelperRow[] {
  const wiki = getVersionList();

  // 统计同一 MC 版本下是否出现多个加载器，仅多加载器场景才在文件名后附加轻量加载器后缀
  const loadersByMc = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.loaders.length || !r.gameVersions.length) continue;
    for (const mc of r.gameVersions) {
      let set = loadersByMc.get(mc);
      if (!set) {
        set = new Set<string>();
        loadersByMc.set(mc, set);
      }
      for (const l of r.loaders) set.add(l);
    }
  }
  const multiLoaderMcs = new Set<string>();
  for (const [mc, set] of loadersByMc.entries()) {
    if (set.size > 1) multiLoaderMcs.add(mc);
  }

  return rows.map((r) => {
    const fileMod = modVersionOf(r.displayName, r.gameVersions);
    let best: GameVersion | undefined;
    let bestDelta = Number.POSITIVE_INFINITY;
    if (fileMod) {
      for (const w of wiki) {
        const wikiMod = modVersionOf(w.name, w.mcver);
        if (!wikiMod || !versionEq(fileMod, wikiMod)) continue;
        // MC 版本维度校验：两侧都有有效 MC 版本时必须相交，防止跨 MC 版本错配；
        // GitHub Releases 没有 MC 版本维度（fileMc 为空），仅按模组版本匹配
        const wikiMc = w.mcver.filter((m) => /^\d/.test(m));
        if (
          wikiMc.length &&
          r.gameVersions.length &&
          !wikiMc.some((m) =>
            r.gameVersions.some((g) => g.trim().toLowerCase() === m.toLowerCase()),
          )
        )
          continue;
        // 「未知时间」的日志只作兜底候选
        const delta = w.dateKnown
          ? Math.abs(w.date.valueOf() - r.releaseTime.valueOf())
          : Number.MAX_SAFE_INTEGER;
        if (delta < bestDelta) {
          best = w;
          bestDelta = delta;
        }
      }
    }
    const out: VersionHelperRow = {
      platform: r.platform === "cf" ? 1 : r.platform === "mr" ? 2 : 3,
      cfid: r.platform === "cf" ? r.projectKey : undefined,
      mrid: r.platform === "mr" ? r.projectKey : undefined,
      ghrepo: r.platform === "gh" ? r.projectKey : undefined,
      fileID: r.fileID,
      fileUrl: r.fileUrl,
      releaseType: r.releaseType,
      displayName: r.displayName,
      gameVersions: r.gameVersions.join(","),
      loaders: r.loaders.length ? r.loaders : undefined,
      showLoaderHint: r.loaders.length > 0 && r.gameVersions.some((mc) => multiLoaderMcs.has(mc)),
      releaseTime: r.releaseTime,
      options: "",
    };
    if (best) {
      out.logid = best.logid;
      out.mcmodVer = best.name;
      out.mcmodMcver = best.mcver.join(",");
      if (best.dateKnown) {
        out.mcmodDate = best.date;
        out.dateDiffDays = calendarDayDiff(best.date, r.releaseTime);
      }
      out.editLink = best.editLink;
    }
    return out;
  });
}

/* ---------- 表格列（按视线动线重排：状态 → 平台侧 → 百科侧 → 操作 → 文件 ID） ---------- */

const columnOptions = computed(
  () =>
    ({
      releaseType: [
        "发布状态",
        // displayRule 必须 ≥2 参数，否则 GenericTable.renderUnit 会静默忽略
        (data, _row) => {
          const state = String(data).toLowerCase();
          return `<span class="badge versiontag versiontag-${Utils.escapeHTML(state)}">${Utils.escapeHTML(String(data))}</span>`;
        },
      ],
      displayName: [
        modules[active.value].nameColumnLabel,
        (data, row) => {
          const raw = String(data ?? "");
          const shown = raw.replace(/\.jar$/i, "");
          const loaderHint =
            row.showLoaderHint && row.loaders?.length
              ? ` <span class="mcmodder-vh-loader-hint">· ${Utils.escapeHTML(row.loaders.join("/"))}</span>`
              : "";
          return `<span class="mcmodder-vh-name" title="${Utils.escapeHTML(raw)}">${Utils.escapeHTML(shown)}${loaderHint}</span>`;
        },
      ],
      gameVersions: [
        "MC 版本",
        (data, _row) => {
          const entries = String(data ?? "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          if (!entries.length) return `<span class="mcmodder-vh-muted">-</span>`;
          if (entries.length === 1) return `<span>${Utils.escapeHTML(entries[0])}</span>`;
          const full = entries.join(", ");
          return `<span title="${Utils.escapeHTML(full)}">${Utils.escapeHTML(entries[0])} <span class="mcmodder-vh-ver-more">+${entries.length - 1}</span></span>`;
        },
      ],
      releaseTime: ["发布日期", (data, _row) => (data ? fmtDate(data as Date) : "-")],
      mcmodVer: [
        "对应百科日志",
        (data, row) => {
          if (!data) return `<span class="mcmodder-vh-muted">未找到</span>`;
          const label = Utils.escapeHTML(String(data));
          const tip = Utils.escapeHTML(`支持版本：${row.mcmodMcver || "-"}（点击定位到下方日志）`);
          if (typeof row.logid === "number" && Number.isInteger(row.logid)) {
            return `<a class="mcmodder-vh-log-link" href="#mcmodder-log-${row.logid}" title="${tip}">${label}</a>`;
          }
          return `<span title="${tip}">${label}</span>`;
        },
      ],
      mcmodDate: [
        "收录日期",
        (data, row) => {
          if (!data) return `<span class="mcmodder-vh-muted">-</span>`;
          const base = fmtDate(data as Date);
          const diff = row.dateDiffDays;
          if (diff !== undefined && diff > DATE_DIFF_WARN_DAYS) {
            // 原生 title 而非 Bootstrap tooltip：动态渲染的单元格不会经过站点的 tooltip 初始化
            return `<span class="mcmodder-slim-danger" title="与平台发布日期相差 ${diff} 天，请核对是否为同一次发布">${base} <i class="fa fa-warning"></i></span>`;
          }
          if (diff === 0) {
            return `<span class="mcmodder-vh-muted">${base}</span>`;
          }
          if (diff !== undefined && diff > 0) {
            return `<span title="与平台发布日期相差 ${diff} 天">${base}</span>`;
          }
          return base;
        },
      ],
      options: [
        "操作",
        (_, row) => {
          // 已匹配：弱化为次级链接「编辑」（无编辑权限/锚点时留空，不误导为补全）
          if (row.mcmodVer) {
            if (!row.editLink) return "";
            const safe = Utils.safeURL(row.editLink);
            return safe
              ? `<a class="mcmodder-vh-action-edit" href="${Utils.escapeHTML(safe)}" target="_blank">编辑</a>`
              : "";
          }
          if (!row.displayName || !row.releaseTime) return "";
          // 文件名 / 版本号来自 CurseForge / Modrinth，进 URL 查询串前必须编码
          const mcver = encodeURIComponent(String(row.gameVersions ?? ""));
          // ver 直接携带完整版本串（CF 文件名去 .jar / MR version_number / GH tag），
          // 不做「提取模组版本」的硬解析：跨平台模组的版本串因平台与 MC 版本而异
          const ver = encodeURIComponent(String(row.displayName ?? "").replace(/\.jar$/i, ""));
          const base = `/class/version/add/${Utils.abstractLastFromURL(window.location.href, "version")}/`;
          let href = "";
          if (row.platform === 1) {
            href = `${base}?cfid=${encodeURIComponent(String(row.cfid ?? ""))}&fileid=${encodeURIComponent(String(row.fileID))}&ver=${ver}&mcver=${mcver}&date=${row.releaseTime.valueOf()}`;
          } else if (row.platform === 2) {
            href = `${base}?mrid=${encodeURIComponent(String(row.mrid ?? ""))}&fileid=${encodeURIComponent(String(row.fileID))}&ver=${ver}&mcver=${mcver}&date=${row.releaseTime.valueOf()}`;
          } else if (row.platform === 3) {
            href = `${base}?ghrepo=${encodeURIComponent(String(row.ghrepo ?? ""))}&ghtag=${encodeURIComponent(row.displayName)}&ver=${ver}&date=${row.releaseTime.valueOf()}`;
          }
          if (!href) return "";
          return `<a class="btn btn-default btn-xs mcmodder-vh-action-add" href="${Utils.escapeHTML(href)}" target="_blank">补全日志</a>`;
        },
      ],
      fileID: [
        "文件 ID",
        (data, row) => {
          const text = Utils.escapeHTML(String(data ?? ""));
          const safe = row.fileUrl ? Utils.safeURL(row.fileUrl) : null;
          if (safe) {
            return `<a class="mcmodder-vh-fileid-link" href="${Utils.escapeHTML(safe)}" target="_blank" rel="noopener noreferrer" title="在来源平台打开该文件页面">${text}</a>`;
          }
          return `<span class="mcmodder-vh-muted">${text}</span>`;
        },
      ],
    }) satisfies ColumnOptionsInitializer<GameVersionCompareEntry>,
);

/* ---------- 平台模块 ---------- */

const cfModule: PlatformModule = {
  label: "CurseForge",
  nameColumnLabel: "文件名称",
  placeholder: "输入 CFID 或粘贴 CurseForge 项目 / 文件链接",
  parseInput: async (raw) => {
    if (!/curseforge\.com\//i.test(raw)) {
      if (Number.isFinite(Number(raw))) return raw;
      Utils.commonMsg("输入既不是数字 ID 也不是 CurseForge 链接", false);
      return null;
    }
    // CF 搜索接口不对外开放，slug → 数字项目 ID 走 cfwidget 公共只读镜像；
    // 失败时保留手动填数字 ID 的路径
    let path: string;
    try {
      path = new URL(raw).pathname.split("/files/")[0];
    } catch {
      Utils.commonMsg("链接无法解析，请检查后重试，或直接填数字项目 ID", false);
      return null;
    }
    setStatus("正在解析 CF 数字项目 ID…");
    try {
      const resp = await parent.web.createRequest(
        { url: `https://api.cfwidget.com${path}`, method: "GET" },
        "解析 CF 数字项目 ID",
      );
      const data = JSON.parse(resp.responseText) as { id?: number; message?: string };
      if (data.id) return String(data.id);
      // cfwidget 首次遇到冷门项目会排队缓存，稍后重试即可
      Utils.commonMsg(
        `CF 解析暂未就绪（${Utils.escapeHTML(String(data.message ?? "未知原因"))}），稍后重试或手动填数字 ID`,
        false,
      );
    } catch {
      Utils.commonMsg("CF 数字项目 ID 解析失败，可手动填入数字 ID 重试", false);
    }
    return null;
  },
  fetchList: (cfid) => fetchCFList(cfid),
};

const mrModule: PlatformModule = {
  label: "Modrinth",
  nameColumnLabel: "版本号",
  placeholder: "输入 MRID / slug 或粘贴 Modrinth 项目链接",
  parseInput: async (raw) => {
    if (!/modrinth\.com\//i.test(raw)) return raw;
    let segs: string[];
    try {
      segs = new URL(raw).pathname.split("/").filter(Boolean);
    } catch {
      Utils.commonMsg("链接无法解析，请检查后重试", false);
      return null;
    }
    const types = new Set(["mod", "plugin", "resourcepack", "modpack", "shader", "project"]);
    const i = segs.findIndex((s) => types.has(s.toLowerCase()));
    const slug = i >= 0 && segs[i + 1] ? segs[i + 1] : null;
    if (!slug) Utils.commonMsg("无法从链接识别 Modrinth 项目 slug，请检查链接", false);
    return slug;
  },
  fetchList: (mrid) => fetchMRList(mrid),
};

const ghModule: PlatformModule = {
  label: "GitHub",
  nameColumnLabel: "Tag",
  placeholder: "输入 owner/repo 或粘贴 GitHub 仓库链接",
  parseInput: async (raw) => {
    if (!/github\.com\//i.test(raw)) {
      // owner/repo 简写
      if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw)) return raw;
      Utils.commonMsg("输入既不是 owner/repo 也不是 GitHub 仓库链接", false);
      return null;
    }
    let segs: string[];
    try {
      segs = new URL(raw).pathname.split("/").filter(Boolean);
    } catch {
      Utils.commonMsg("链接无法解析，请检查后重试，或直接输入 owner/repo", false);
      return null;
    }
    // /<owner>/<repo>[/tree|releases|tags/...] 一律取前两段
    if (segs.length >= 2) return `${segs[0]}/${segs[1]}`;
    Utils.commonMsg("无法从链接识别 owner/repo，请检查链接", false);
    return null;
  },
  fetchList: (repo) => fetchGHReleases(repo),
};

const modules: Record<PlatformId, PlatformModule> = { cf: cfModule, mr: mrModule, gh: ghModule };

/** CF 文件列表：分页拉取（1s 间隔），保留站点人机验证的重试与引导。
 * 失败收口不变量：外层 promise 必须 settle（resolve 或 reject）——内部链一旦死亡
 * （.then 无 .catch / 解析抛错无人接），caller 的 catch/finally 永不执行，
 * querying 永久卡死，面板表现为「无限转圈」（上游 issue 128 的症状）。 */
function fetchCFList(cfid: string): Promise<NormalizedRow[]> {
  return new Promise((resolve, reject) => {
    let fileList: NormalizedRow[] = [];
    let captchaAttempt = 0;
    const fail = (error: unknown): void => {
      // 进度条与转圈同处加载遮罩内，Lite 流程遮罩不重进 loading 态（无 showLoading
      // 调用方），此 hide 为防御性收口；真正可见的失败反馈靠 caller 的 setStatus
      table.value!.loadingProgress!.hide();
      reject(error instanceof Error ? error : new Error(String(error)));
    };
    const work = (index: number): void => {
      parent.web
        .createRequest(
          {
            url: `https://www.curseforge.com/api/v1/mods/${cfid}/files?pageIndex=${index}&pageSize=50&sort=dateCreated&sortDescending=true&removeAlphas=false`,
            method: "GET",
          },
          "从 CF 获取版本列表",
        )
        .then((resp) => {
          if (resp.responseXML?.title === "Just a moment...") {
            if (captchaAttempt < captchaAttemptMaxLimit) {
              captchaAttempt++;
              setStatus(
                `等待 CF 人机验证，${captchaAttemptInterval / 1000}s 后自动重试（${captchaAttempt}/${captchaAttemptMaxLimit}）`,
              );
              setTimeout(() => work(0), captchaAttemptInterval);
            } else {
              void swal
                .fire({
                  title: "验证失败",
                  text: "请手动进入 CurseForge 验证页面，并于验证成功后重试。",
                  showCancelButton: true,
                  confirmButtonText: "前往验证",
                  cancelButtonText: "取消",
                })
                .then((isConfirm) => {
                  if (isConfirm.value) GM_openInTab("https://www.curseforge.com");
                  fail(new Error("CF 人机验证未通过"));
                });
            }
            return;
          }
          let data: { pagination?: { totalCount: number }; data?: CFGameVersion[] };
          try {
            data = JSON.parse(resp.responseText);
          } catch {
            // 拦截页形态不止「Just a moment...」一种标题，非 JSON 响应在此显式失败
            fail(new Error(`CF 响应不是有效数据（HTTP ${resp.status}），可能被拦截或限流`));
            return;
          }
          if (!data?.pagination || !Array.isArray(data.data)) {
            fail(new Error(`CF 响应缺少版本列表字段（HTTP ${resp.status}）`));
            return;
          }
          const releaseMap = ["-", "Release", "Beta", "Alpha"];
          fileList = fileList.concat(
            data.data.map((i) => {
              const rawTags = i.gameVersions ?? [];
              return {
                platform: "cf" as const,
                projectKey: cfid,
                fileID: i.id,
                fileUrl: `https://www.curseforge.com/projects/${encodeURIComponent(cfid)}/files/${encodeURIComponent(String(i.id))}`,
                releaseType: releaseMap[i.releaseType] ?? "-",
                displayName: i.fileName,
                // CF 的 gameVersions 混入加载器与端类型（Client/Server/NeoForge…），
                // 只保留 MC 版本号；加载器单独提取到 loaders 字段供多加载器提示使用
                gameVersions: rawTags.filter((g) => /^\d+\.\d+(\.\d+)?$/.test(g.trim())),
                loaders: extractLoaders(rawTags),
                releaseTime: new Date(i.dateCreated),
              };
            }),
          );
          const totalPages = Math.max(1, Math.ceil(data.pagination.totalCount / 50));
          if (index === 0) {
            table.value!.loadingProgress!.setMax(totalPages);
            table.value!.loadingProgress!.show();
          }
          const currentPage = Math.min(index + 1, totalPages);
          table.value!.loadingProgress!.setProgress(currentPage);
          if (totalPages > 1) {
            setStatus(`正在拉取第 ${currentPage}/${totalPages} 页…`);
          }
          if (data.pagination.totalCount > (index - 1) * 50) setTimeout(() => work(++index), 1e3);
          else {
            table.value!.loadingProgress!.hide();
            resolve(fileList);
          }
        })
        .catch((error: unknown) => {
          // 网络失败/超时/中止（createRequest reject）与本页处理的任何异常统一收口
          fail(error);
        });
    };
    work(0);
  });
}

/** MR 版本列表：单次请求，slug / 项目 ID 皆可作查询键 */
async function fetchMRList(mrid: string): Promise<NormalizedRow[]> {
  const resp = await parent.web.createRequest(
    {
      url: `https://api.modrinth.com/v2/project/${mrid}/version`,
      method: "GET",
      anonymous: true,
    },
    "从 MR 获取版本列表",
  );
  const data = JSON.parse(resp.responseText) as MRGameVersion[];
  return data.map((i) => ({
    platform: "mr" as const,
    projectKey: mrid,
    fileID: i.id,
    fileUrl: `https://modrinth.com/project/${encodeURIComponent(mrid)}/version/${encodeURIComponent(String(i.id))}`,
    releaseType: i.version_type.charAt(0).toUpperCase() + i.version_type.slice(1),
    displayName: i.version_number,
    gameVersions: i.game_versions ?? [],
    loaders: extractLoaders(i.loaders ?? []),
    releaseTime: new Date(i.date_published),
  }));
}

/** 最近一次 GitHub 查询观测到的匿名额度状态（状态行与徽章展示用；null = 尚无数据） */
const ghQuota = ref<{ remaining: number; limit: number; resetAt: string } | null>(null);

/** 从响应头读取 GitHub 匿名额度（TM 的 responseHeaders 为 "key: value\r\n" 字符串）。
 *  头缺失（个别管理器/代理剥头）时不更新，徽章保持上次观测值。 */
function readGHQuota(resp: { responseHeaders?: string }) {
  const get = (name: string) =>
    new RegExp(`^${name}:\\s*(.*)$`, "im").exec(resp.responseHeaders ?? "")?.[1]?.trim();
  const remaining = Number(get("x-ratelimit-remaining"));
  const limit = Number(get("x-ratelimit-limit"));
  const reset = Number(get("x-ratelimit-reset"));
  if (Number.isFinite(remaining)) {
    ghQuota.value = {
      remaining,
      limit: Number.isFinite(limit) ? limit : 60,
      resetAt:
        Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000).toLocaleTimeString() : "",
    };
  }
}

/** GitHub Releases：公开仓库匿名可用（限额 60 次/小时，按 IP 计），单页 100 条覆盖绝大多数仓库。
 *  Releases 没有 MC 版本维度，匹配时仅按模组版本（tag）比对 */
async function fetchGHReleases(repo: string): Promise<NormalizedRow[]> {
  const resp = await parent.web.createRequest(
    {
      url: `https://api.github.com/repos/${repo}/releases?per_page=100`,
      method: "GET",
      anonymous: true,
    },
    "从 GitHub 获取 Releases",
  );
  readGHQuota(resp);
  if (resp.status === 404) throw new Error("仓库不存在或为私有");
  if (resp.status === 403 || resp.status === 429) {
    // GitHub 的 403/429 不全是额度：代理/共享出口的按 IP 计额度被同出口他人占用、
    // abuse 检测、无 User-Agent 的管理规则拒绝等都返回 403。按响应头区分，并把
    // GitHub 的 message 带出来——「十几个小时没用仍报额度用尽」即源于按 IP 计额
    // 与共享出口（与用户的自身使用频率无关）。
    console.warn("[MCModder-Lite] GitHub 响应头：", resp.responseHeaders);
    let detail = "";
    try {
      detail = JSON.parse(resp.responseText)?.message ?? "";
    } catch {
      /* body 非 JSON（如代理/网关拦截页） */
    }
    // 双保险：限额头缺失（个别管理器/代理剥头）时以 GitHub message 兜底判定
    if (ghQuota.value?.remaining === 0 || /rate limit exceeded/i.test(detail)) {
      const resetAt = ghQuota.value?.resetAt ?? "";
      throw new Error(
        `GitHub 匿名额度已用尽（按 IP 计 60 次/小时${resetAt ? `，约 ${resetAt} 重置` : ""}）。该额度按出口 IP 统计，经由代理/共享出口访问时会被同出口的其他用户占用`,
      );
    }
    throw new Error(
      `GitHub 拒绝了请求（HTTP ${resp.status}）${detail ? `：${detail}` : "，详情见控制台"}`,
    );
  }
  const data = JSON.parse(resp.responseText) as GHRelease[];
  return data.map((i) => ({
    platform: "gh" as const,
    projectKey: repo,
    fileID: i.id,
    fileUrl:
      i.html_url || `https://github.com/${repo}/releases/tag/${encodeURIComponent(i.tag_name)}`,
    releaseType: i.draft ? "Draft" : i.prerelease ? "Prerelease" : "Release",
    displayName: i.tag_name,
    // Releases 无 MC 版本维度，留空 = 匹配器跳过 MC 校验、仅按模组版本（tag）比对。
    // 曾评估从 asset 文件名解析 MC 版本：mod 版本与 MC 版本同为数字点分串、歧义高，
    // 解析错误的值会让原本可匹配的行校验失败——裁定放弃（2026-11-11）
    gameVersions: [],
    loaders: [],
    releaseTime: new Date(i.published_at || i.created_at),
  }));
}

/* ---------- 交互编排：显式的「从资料页读取 / 查询」，不再由聚焦事件隐式触发 ---------- */

async function onQuery() {
  if (querying.value) return;
  const mod = modules[active.value];
  const raw = queryText.value.trim();
  if (!raw) {
    setStatus("先输入项目 ID / 链接，或点「从资料页读取」带出");
    return;
  }
  querying.value = true;
  setStatus("正在拉取版本列表…");
  try {
    const key = await mod.parseInput(raw);
    if (!key) {
      setStatus("");
      return;
    }
    setStatus("正在拉取版本列表…");
    const list = await mod.fetchList(key);
    // 匹配在查询时执行：百科列表用当前 DOM 重新采集，会话中新发日志也能被看见
    const matched = matchWikiLogs(list);
    const now = Date.now();
    resultCache[active.value] = { rows: matched, fetchedAt: now };
    allRows.value = matched;
    hasLoaded.value = true;
    fetchedAt.value = now;
    isCachedView.value = false;
    filterMode.value = "all";
    showAllRows.value = false;
    syncTableRows();
    setStatus("");
  } catch (e) {
    setStatus(`查询失败：${e instanceof Error ? e.message : "未知错误"}`, true);
  } finally {
    querying.value = false;
  }
}

/** 从资料页读取（显式按钮）：CF/MR 从资料编辑页带出登记的项目 ID；
 *  GitHub 从资料页页头的外链图标取——wiki 把外链编码成
 *  link.mcmod.cn/target/<base64>，GitHub 图标的锚点 title 为「GitHub」。
 *  任何一步取不到都**不覆盖**用户已输入的内容（非破坏性）。 */
async function onFetchID() {
  if (querying.value) return;
  const label = modules[active.value].label;
  setStatus("正在从资料页读取项目信息…");
  try {
    if (active.value === "gh") {
      const ghRepo = await fetchGhRepoFromWiki();
      if (!ghRepo) {
        setStatus(`资料页没有 GitHub 仓库链接，已保留当前输入；可手动输入 owner/repo 或粘贴链接`);
        return;
      }
      platformText.gh = ghRepo;
      queryText.value = ghRepo;
      setStatus(`已从资料页读取 ${ghRepo}，点击「查询」拉取 Releases`);
      return;
    }
    const resp = await parent.web.createRequest(
      {
        url: `${parent.hostname}/class/edit/${document.location.href.split("/class/version/")[1]?.split(".html")[0]}/`,
        method: "GET",
      },
      "从编辑页获取 CFID/MRID",
    );
    if (!resp.responseXML) throw new Error("编辑页不可达");
    const w = $(resp.responseXML);
    const ids = {
      cf: String(w.find("#class-cfprojectid").val() ?? "").trim(),
      mr: String(w.find("#class-mrprojectid").val() ?? "").trim(),
    };
    if (ids.cf) platformText.cf = ids.cf;
    if (ids.mr) platformText.mr = ids.mr;
    const got = ids[active.value as "cf" | "mr"];
    if (!got) {
      const other =
        active.value === "cf"
          ? ids.mr
            ? "（MR 侧有记录，可切换平台）"
            : ""
          : ids.cf
            ? "（CF 侧有记录，可切换平台）"
            : "";
      setStatus(`${label}侧未登记项目 ID${other}，已保留当前输入；可手动输入或粘贴链接`);
      return;
    }
    queryText.value = got;
    setStatus("已读取项目 ID，点击「查询」拉取列表");
  } catch (e) {
    setStatus(
      `读取失败：${e instanceof Error ? e.message : "编辑页不可达或未登录"}（已保留当前输入）`,
      true,
    );
  }
}

/** 从资料页页头外链解析 GitHub 仓库（owner/repo）：
 *  锚点形如 <a title="GitHub" href="//link.mcmod.cn/target/<base64>">，
 *  base64 解码后为 GitHub 仓库地址，取其 pathname 前两段 */
async function fetchGhRepoFromWiki(): Promise<string | null> {
  const classId = document.location.href.split("/class/version/")[1] ?? "";
  if (!classId) return null;
  const resp = await parent.web.createRequest(
    { url: `${parent.hostname}/class/${classId}`, method: "GET" },
    "从资料页获取 GitHub 链接",
  );
  if (!resp.responseXML) return null;
  const anchors = $(resp.responseXML).find(
    "a[data-original-title='GitHub'][href*='link.mcmod.cn/target/'], a[title='GitHub'][href*='link.mcmod.cn/target/']",
  );
  const href = anchors.first().attr("href");
  if (!href) return null;
  let b64 = href.split("/target/")[1] ?? "";
  try {
    // 兼容 URL-safe 变体与缺失的末尾填充
    b64 = b64.replace(/-/g, "+").replace(/_/g, "/");
    b64 += "===".slice((b64.length + 3) % 4);
    const decoded = atob(b64);
    const url = new URL(decoded);
    if (!/(^|\.)github\.com$/.test(url.hostname)) return null;
    const segs = url.pathname.split("/").filter(Boolean);
    return segs.length >= 2 ? `${segs[0]}/${segs[1]}` : null;
  } catch {
    return null;
  }
}

function switchPlatform(p: PlatformId) {
  if (querying.value || p === active.value) return;
  platformText[active.value] = queryText.value;
  active.value = p;
  queryText.value = platformText[p];
  filterMode.value = "all";
  showAllRows.value = false;
  const cached = resultCache[p];
  if (cached) {
    allRows.value = cached.rows;
    hasLoaded.value = true;
    fetchedAt.value = cached.fetchedAt;
    isCachedView.value = true;
    setStatus("");
    syncTableRows();
  } else {
    allRows.value = [];
    hasLoaded.value = false;
    fetchedAt.value = null;
    isCachedView.value = false;
    setStatus("");
    table.value?.empty();
  }
}
</script>

<style scoped lang="css">
.version-helper {
  text-align: left;
  font-size: 14px;
}

.version-helper fieldset {
  border: none;
  margin: 0;
  padding: 0;
}

.mcmodder-vh-legend {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.4;
  text-align: left;
  color: var(--mcmodder-color-text);
  border-bottom: none;
  margin: 0 0 8px;
  padding: 0;
  width: auto;
}

.mcmodder-vh-callout {
  margin: 0 0 12px;
  padding: 4px 0 4px 12px;
  border-left: 3px solid var(--mcmodder-quiet-line);
  font-size: 13px;
  line-height: 1.6;
  color: var(--mcmodder-quiet-text-secondary);
  text-align: left;
}

.mcmodder-vh-callout p {
  margin: 0;
}

.mcmodder-vh-callout p + p {
  margin-top: 2px;
}

.mcmodder-vh-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.mcmodder-vh-bar .form-control {
  flex: 1 1 240px;
  min-width: 180px;
}

.mcmodder-vh-platforms {
  display: inline-flex;
  height: 30px;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  overflow: hidden;
  box-sizing: border-box;
}

.mcmodder-vh-platforms button {
  position: relative;
  border: none;
  background: transparent;
  color: var(--mcmodder-quiet-text-secondary);
  height: 100%;
  padding: 0 12px;
  font-size: 13px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.mcmodder-vh-platforms button:hover:not(.active):not(:disabled) {
  background: var(--mcmodder-quiet-surface-sunken);
  color: var(--mcmodder-color-text);
}

.mcmodder-vh-platforms button:focus {
  outline: none;
}

.mcmodder-vh-platforms button:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mcmodder-quiet-focus);
}

.mcmodder-vh-platforms button + button {
  border-left: 1px solid var(--mcmodder-quiet-line);
}

.mcmodder-vh-platforms button.active {
  background: var(--mcmodder-quiet-surface-sunken);
  color: var(--mcmodder-color-text);
  cursor: default;
}

/* 居中短滑块指示条：左右内缩 10px 避开 6px 圆角，贴底边（bottom: 0）拉大与文字底线的呼吸感 */
.mcmodder-vh-platforms button.active::after {
  content: "";
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  border-radius: var(--mcmodder-matrix-radius-sm);
  background: var(--mcmodder-quiet-state);
}

.mcmodder-vh-platforms button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* 查询钮作为工具栏唯一主动作：quiet 描边提权，不画实心胶囊 */
.version-helper .mcmodder-vh-query-btn {
  border-color: var(--mcmodder-quiet-state);
  color: var(--mcmodder-quiet-state);
  font-weight: 500;
}

.version-helper .mcmodder-vh-query-btn:hover {
  border-color: var(--mcmodder-quiet-state) !important;
  color: var(--mcmodder-quiet-state) !important;
}

.mcmodder-vh-status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  flex-wrap: wrap;
  min-height: 26px;
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--mcmodder-quiet-text-secondary);
}

.mcmodder-vh-status-left,
.mcmodder-vh-status-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.mcmodder-vh-status-error {
  color: var(--mcmodder-color-danger);
}

.mcmodder-vh-filters {
  display: inline-flex;
  height: 26px;
  border: 1px solid var(--mcmodder-quiet-line);
  border-radius: var(--mcmodder-matrix-radius-sm);
  overflow: hidden;
  box-sizing: border-box;
  font-variant-numeric: tabular-nums;
}

.mcmodder-vh-filters button {
  position: relative;
  border: none;
  background: transparent;
  color: var(--mcmodder-quiet-text-secondary);
  height: 100%;
  padding: 0 10px;
  font-size: 12px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.mcmodder-vh-filters button:hover:not(.active):not(:disabled) {
  background: var(--mcmodder-quiet-surface-sunken);
  color: var(--mcmodder-color-text);
}

.mcmodder-vh-filters button:focus {
  outline: none;
}

.mcmodder-vh-filters button:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mcmodder-quiet-focus);
}

.mcmodder-vh-filters button + button {
  border-left: 1px solid var(--mcmodder-quiet-line);
}

.mcmodder-vh-filters button.active {
  background: var(--mcmodder-quiet-surface-sunken);
  color: var(--mcmodder-color-text);
  cursor: default;
}

.mcmodder-vh-filters button.active::after {
  content: "";
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  border-radius: var(--mcmodder-matrix-radius-sm);
  background: var(--mcmodder-quiet-state);
}

.mcmodder-vh-filters button:disabled {
  opacity: 0.45;
  cursor: default;
}

.mcmodder-vh-meta-summary,
.mcmodder-vh-meta-time {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

/* GitHub 匿名额度徽章：移至状态行右侧，按 IP 计，耗尽态用警示色标出 */
.mcmodder-vh-quota {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--mcmodder-quiet-text-secondary);
  white-space: nowrap;
}

.mcmodder-vh-quota.exhausted {
  color: var(--mcmodder-color-danger);
}

.mcmodder-vh-empty {
  font-size: 13px;
  margin-top: 4px;
}

/* 宽屏下保持 overflow: visible 以允许页面级表头吸顶；容器窄于 860px 时由容器查询切回横向滚动 */
.mcmodder-vh-table-shell {
  container-type: inline-size;
}

.mcmodder-vh-table-shell.mcmodder-vh-stale {
  opacity: 0.5;
  transition: opacity 0.15s ease;
}

.mcmodder-vh-table-wrap {
  overflow-x: visible;
}

@container (max-width: 859px) {
  .mcmodder-vh-table-wrap {
    overflow-x: auto;
  }
}

.mcmodder-vh-table-wrap :deep(table) {
  min-width: 860px;
}

/* 解除 base-lite 中 .mcmodder-table 的 overflow: hidden，避免 Chromium 将 sticky 表头困在表格内。
   表格 DOM 与单元格由 GenericTable 子组件及 v-html 生成，需通过 :deep() 穿透作用域 */
.version-helper :deep(#mcmodder-version-menu table.mcmodder-table) {
  overflow: visible;
  table-layout: fixed;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

/* 表头：12px 次级字、不透明底色（防止滚动行透出）、内阴影底线（collapse 下真边框会滚走） */
.version-helper :deep(#mcmodder-version-menu thead th) {
  position: sticky;
  top: 50px;
  z-index: 3;
  padding: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--mcmodder-quiet-text-secondary);
  background-color: var(--mcmodder-color-background);
  box-shadow: inset 0 -1px 0 var(--mcmodder-quiet-line);
  white-space: nowrap;
}

/* 列宽与对齐：状态居中 → 名称/日志左对齐（弹性）→ 日期/版本居中 → 操作/ID 右对齐 */
.version-helper :deep(#mcmodder-version-menu :is(th, td)[data-key="releaseType"]) {
  width: 84px;
  text-align: center;
}

.version-helper :deep(#mcmodder-version-menu :is(th, td)[data-key="displayName"]) {
  text-align: left;
}

.version-helper :deep(#mcmodder-version-menu :is(th, td)[data-key="gameVersions"]) {
  width: 92px;
  text-align: center;
  white-space: nowrap;
}

.version-helper :deep(#mcmodder-version-menu :is(th, td)[data-key="releaseTime"]) {
  width: 96px;
  text-align: center;
  white-space: nowrap;
}

.version-helper :deep(#mcmodder-version-menu :is(th, td)[data-key="mcmodVer"]) {
  text-align: left;
}

.version-helper :deep(#mcmodder-version-menu :is(th, td)[data-key="mcmodDate"]) {
  width: 96px;
  text-align: center;
  white-space: nowrap;
}

.version-helper :deep(#mcmodder-version-menu :is(th, td)[data-key="options"]) {
  width: 84px;
  text-align: right;
  white-space: nowrap;
}

.version-helper :deep(#mcmodder-version-menu :is(th, td)[data-key="fileID"]) {
  width: 92px;
  text-align: right;
  white-space: nowrap;
}

.version-helper :deep(#mcmodder-version-menu tbody td) {
  padding: 6px 8px;
  line-height: 1.55;
  border-bottom: 1px solid var(--mcmodder-quiet-line);
  vertical-align: middle;
}

.version-helper :deep(#mcmodder-version-menu tbody td[data-key="fileID"]) {
  font-size: 12px;
}

.version-helper :deep(#mcmodder-version-menu tbody td[data-key="displayName"] > div),
.version-helper :deep(#mcmodder-version-menu tbody td[data-key="mcmodVer"] > div) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.version-helper :deep(#mcmodder-version-menu tbody tr:hover > td) {
  background-color: var(--mcmodder-quiet-surface-sunken);
}

/* 行级状态标记：2px 左侧内边条（需核对优先于待补全） */
.version-helper :deep(#mcmodder-version-menu tbody tr.mcmodder-vh-row-review > td:first-child) {
  box-shadow: inset 2px 0 0 var(--mcmodder-color-danger);
}

.version-helper :deep(#mcmodder-version-menu tbody tr.mcmodder-vh-row-unmatched > td:first-child) {
  box-shadow: inset 2px 0 0 var(--mcmodder-quiet-state);
}

.version-helper :deep(.mcmodder-vh-muted) {
  color: var(--mcmodder-quiet-text-secondary);
}

.version-helper :deep(.mcmodder-vh-loader-hint),
.version-helper :deep(.mcmodder-vh-ver-more) {
  color: var(--mcmodder-quiet-text-secondary);
  font-size: 12px;
}

.version-helper :deep(.mcmodder-vh-log-link) {
  color: var(--mcmodder-color-text);
  text-decoration: none;
}

.version-helper :deep(.mcmodder-vh-log-link:hover) {
  color: var(--mcmodder-quiet-state);
  text-decoration: underline;
}

.version-helper :deep(.mcmodder-vh-action-edit) {
  color: var(--mcmodder-quiet-text-secondary);
  text-decoration: none;
  font-size: 12px;
}

.version-helper :deep(.mcmodder-vh-action-edit:hover) {
  color: var(--mcmodder-color-text);
  text-decoration: underline;
}

.version-helper :deep(#mcmodder-version-menu .mcmodder-vh-action-add) {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  font-size: 12px;
  line-height: 1;
  text-decoration: none;
}

.version-helper :deep(.mcmodder-vh-fileid-link) {
  color: var(--mcmodder-quiet-text-secondary);
  text-decoration: none;
}

.version-helper :deep(.mcmodder-vh-fileid-link:hover) {
  color: var(--mcmodder-quiet-state);
  text-decoration: underline;
}

.mcmodder-vh-more {
  display: flex;
  justify-content: center;
  margin-top: 8px;
}
</style>

<style lang="css">
/* 宿主规则（作用于父容器 .common-center，不可加 scoped）：
   站点 .common-center 的 overflow: hidden 会截断内部 position: sticky；
   仅在含版本助手的容器上改用 overflow: clip（视觉裁切等价且不创建滚动容器），释放表头吸顶 */
.common-center:has(.version-helper) {
  overflow: clip;
}
</style>
