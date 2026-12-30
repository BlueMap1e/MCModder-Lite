import { BackgroundRepository } from "../background/BackgroundRepository";
import { Utils } from "../Utils";

/**
 * 本地背景图池的限制说明。
 *
 * 数值直接取自 {@link BackgroundRepository}，避免文案和实际限制脱节。
 */
const backgroundPoolLimitText =
  `单张原图不超过 ${Utils.getFormattedSize(BackgroundRepository.MAX_FILE_BYTES)}` +
  `（保存前会按所选画质压缩），最多 ${BackgroundRepository.MAX_COUNT.toLocaleString()} 张。`;

/** 背景图池总开关：缺键按关闭处理（默认关），只有显式 true 才开启 */
const isBackgroundPoolEnabled = (ctx: ConfigVisibilityContext) =>
  ctx.configs.getSettings("backgroundPoolEnabled") === true;

/** 夜间是否使用独立的池；缺键按统一处理（默认关） */
const isBackgroundPoolNightSeparate = (ctx: ConfigVisibilityContext) =>
  ctx.configs.getSettings("backgroundPoolNightSeparate") === true;

/** 背景图池是否已启用且至少有一侧图池数量超过 `minCount` */
const hasBackgroundPoolAbove = (ctx: ConfigVisibilityContext, minCount: number) =>
  isBackgroundPoolEnabled(ctx) &&
  ((ctx.configs.getSettings("backgroundPoolDay") ?? 0) > minCount ||
    (isBackgroundPoolNightSeparate(ctx) &&
      (ctx.configs.getSettings("backgroundPoolNight") ?? 0) > minCount));

export const settings = [
  {
    id: "appearance",
    label: "外观",
    sections: [
      {
        id: "theme",
        label: "主题样式",
        settings: [
          {
            id: "themePreset",
            title: "主题样式包",
            description:
              "一键选择整套主题配色（主配色 + 副配色配套设计，卡片上的渐变条即实际效果预览）。",
            type: "themepack",
            value: "graphite",
          },
          {
            id: "themeColor1",
            title: "主题样式主配色",
            description: "自定义主题样式主配色。",
            type: "colorpicker",
            value: "#3b82f6",
            visible: (ctx) => !!ctx.configs.getSettings("themeCustomColors"),
          },
          {
            id: "themeColor2",
            title: "主题样式副配色",
            description:
              "自定义细调：主题样式副配色。建议选择与主配色同色系的深档颜色，渐变过渡会更平和。",
            type: "colorpicker",
            value: "#1e40af",
            visible: (ctx) => !!ctx.configs.getSettings("themeCustomColors"),
          },
        ],
      },
      {
        id: "background",
        label: "背景",
        settings: [
          {
            id: "backgroundPoolEnabled",
            title: "启用背景图池",
            description:
              "开启后使用自定义背景图池替换页面背景；关闭时保留图池内容、排序与轮换状态。",
            type: "checkbox",
            value: false,
          },
          {
            id: "backgroundPoolDay",
            title: "背景图池",
            description: `昼夜共用的背景图池，可放本机图片或外链；开启「夜间单独设置背景」后仅用于白天。${backgroundPoolLimitText}`,
            type: "backgroundPool",
            value: 0,
            visible: isBackgroundPoolEnabled,
          },
          {
            id: "backgroundPoolNightSeparate",
            title: "夜间单独设置背景",
            description:
              "关闭时昼夜共用同一图池（夜间图片仍保留）；开启后可单独选择夜间图片，留空则夜间不显示背景图。",
            type: "checkbox",
            value: false,
            visible: isBackgroundPoolEnabled,
          },
          {
            id: "backgroundPoolNight",
            title: "夜间背景",
            description: `夜间单独使用的背景图池，留空则夜间不显示背景图。${backgroundPoolLimitText}`,
            type: "backgroundPool",
            value: 0,
            visible: (ctx) => isBackgroundPoolEnabled(ctx) && isBackgroundPoolNightSeparate(ctx),
          },
          {
            id: "backgroundPoolRotateMode",
            title: "背景轮换方式",
            description: "图池中有多张图片时的取图方式。",
            type: "dropdownMenu",
            value: 0,
            range: {
              0: {
                text: "随机",
                desc: "每次抽取时尽可能不与上次相同",
              },
              1: {
                text: "完全随机",
                desc: "完全按照权重分配抽取概率，可能连续重复",
              },
              2: {
                text: "顺序循环",
                desc: "按列表正序循环轮播",
              },
              3: {
                text: "洗牌轮完重洗",
                desc: "每轮每张只抽取一次，轮完重新洗牌",
              },
              4: {
                text: "每天固定",
                desc: "只在跨天时重新抽取",
              },
            },
            visible: (ctx) => hasBackgroundPoolAbove(ctx, 1),
          },
          {
            id: "backgroundOverrideExisting",
            title: "覆盖页面自带背景",
            description:
              "启用后，背景图池会覆盖页面已有背景，包括用户自行设置的个人页背景，以及部分模组区域下资料的背景。",
            type: "checkbox",
            value: false,
            visible: (ctx) => hasBackgroundPoolAbove(ctx, 0),
          },
        ],
      },
      {
        id: "ui",
        label: "排版与皮肤",
        settings: [
          {
            id: "customFont",
            title: "自定义字体",
            description:
              "覆盖全站正文字体；Noto Sans SC 与 Inter 需联网加载，超时 3 秒自动回退系统字体。",
            type: "dropdownMenu",
            value: 0,
            range: {
              0: "不指定",
              1: "使用系统字体组",
              2: "Noto Sans SC",
              3: "Inter",
            },
          },
          {
            id: "mcmodderUISkin",
            title: "界面皮肤",
            description:
              "应用全站去框直角与层级视觉样式；关闭后恢复站点原生外观，保留功能增强与夜间配色。",
            type: "checkbox",
            value: true,
          },
          {
            id: "radiusRatio",
            title: "圆角大小比例",
            description:
              "仅在关闭「界面皮肤」时控制站点元素与脚本界面的圆角比例（皮肤开启时由全站直角设计统一接管）；设置面板使用固定样式，不受此项影响。",
            type: "slider",
            value: 1,
            range: [0, 1],
            sub: true,
            visible: (ctx) => ctx.configs.getSettings("mcmodderUISkin") === false,
          },
          {
            id: "centerGithubChart",
            title: "个人中心贡献图 GitHub 风格",
            description:
              "将个人中心活跃度热力图重绘为 GitHub 风格的 4 档绿色方块与圆角留白，替代原生的绿红黑渐变与网格线。",
            type: "checkbox",
          },
          {
            id: "backgroundAlpha",
            title: "背景透明度",
            description: "控制背景透明度，数值越小透明度越高。",
            type: "slider",
            value: 204,
            range: [128, 255],
          },
          {
            id: "textShadowAlpha",
            title: "文字阴影透明度",
            description:
              "控制夜间模式下的文字阴影透明度（仅在页面存在背景图、尤其是亮色背景图时较明显；无背景图的纯色底面上几乎不可察），数值越小透明度越高。",
            type: "slider",
            value: 64,
            range: [0, 255],
          },
        ],
      },
      {
        id: "night",
        label: "夜间与配色",
        settings: [
          {
            id: "nightModePreference",
            title: "夜间模式偏好",
            description: "控制浅色与深色外观，也可通过页面右上角图标随时循环切换。",
            type: "dropdownMenu",
            value: 0,
            range: {
              0: {
                text: "跟随系统",
                desc: "随浏览器深浅色偏好自动开关夜间模式",
              },
              1: {
                text: "日间",
                desc: "固定使用日间外观",
              },
              2: {
                text: "夜间",
                desc: "固定使用夜间外观",
              },
            },
          },
          {
            id: "dimCoverAtNight",
            title: "夜间模式调暗封面图",
            description:
              "夜间模式下调暗模组/整合包页的封面大图。百科的封面美术图多为白底，深夜直视可能较刺眼。",
            type: "checkbox",
            value: true,
          },
          {
            id: "nightImageDim",
            title: "夜间图片调暗（主站）",
            description: "降低夜间模式下主站正文与列表图片亮度；0 表示保持原图，修改即时生效。",
            type: "slider",
            value: 0,
            range: [0, 80],
          },
          {
            id: "nightHideSiteBackground",
            title: "夜间隐藏站点页面背景",
            description: "夜间隐藏站点自带的整页壁纸以提升文字对比度，不影响自定义背景图池。",
            type: "checkbox",
            value: false,
          },
          {
            id: "nightNormalizeSiteColors",
            title: "夜间中和资料类型文字色",
            description: "夜间将资料类型标签的深色文字统一为正文色，保留图标原色。",
            type: "checkbox",
            value: false,
          },
          {
            id: "nightPurgePageSkin",
            title: "夜间禁用单页表格皮肤",
            description: "夜间停用站点为个别资料列表注入的浅色表格皮肤，使其跟随深色主题。",
            type: "checkbox",
            value: false,
          },
          {
            id: "bbsNightMode",
            title: "社群夜间模式兼容",
            description: "对社群页面（论坛列表、帖子等）应用夜间配色。",
            type: "checkbox",
            value: true,
          },
          {
            id: "bbsImageDim",
            title: "夜间图片调暗（社群）",
            description:
              "夜间模式下社群页面图片（帖子正文图、任务图标等）的调暗强度。0 = 保持原图亮度，数值越大越暗。社群改动在刷新页面后生效。",
            type: "slider",
            value: 0,
            range: [0, 80],
            sub: true,
            // 子选项：只在本域夜间模式开启时有意义（渐进披露）
            visible: (ctx) => ctx.configs.getSettings("bbsNightMode") !== false,
          },
        ],
      },
      {
        id: "ads",
        label: "广告",
        settings: [
          {
            id: "moveAds",
            title: "广告优化",
            description:
              "将百科的部分广告移动到不影响浏览体验的位置。只挪不删，想彻底移除广告请开启「屏蔽 AdSense 广告」选项，并使用广告拦截器插件。",
            type: "checkbox",
            value: true,
          },
          {
            id: "blockAds",
            title: "屏蔽 AdSense 广告",
            description:
              "隐藏 Google AdSense 广告单元及其空壳容器，并将主页/整合包/矿词/世界生成页的站点广告位替换为可关闭占位或移除。",
            type: "checkbox",
            value: true,
          },
        ],
      },
      {
        id: "pageLayout",
        label: "页面重排",
        settings: [
          {
            id: "autoExpandPage",
            title: "自动展开页面",
            description: "根据时间范围搜索待审列表和历史编辑记录时，自动展开所有页面。",
            type: "checkbox",
          },
          {
            id: "compactedChild",
            title: "紧凑化综合子资料",
            description: "减少每个综合子资料所占用的页面空间。",
            type: "checkbox",
          },
          {
            id: "itemIdFlip",
            title: "资料页相邻 ID 跳转",
            description:
              "在资料页标题旁显示上一条/下一条数字 ID 快捷跳转链接；仅对按顺序批量录入的模组有效，ID 离散的模组易跳到其他模组。",
            type: "checkbox",
            value: false,
          },
          {
            id: "verifyMetaLine",
            title: "审核记录紧凑排版",
            description: "将每条审核记录的状态、审核人与时间合并为单行摘要，附言独立成行。",
            type: "checkbox",
            value: false,
          },
          {
            id: "advancedOredictPage",
            title: "矿词/标签页重排版",
            description: "减小矿词/标签页中单个物品所占用的页面空间，并将各物品按所属模组分类。",
            type: "checkbox",
            value: false,
          },
          {
            id: "diffComparator",
            title: "差异页文本对比器",
            description:
              "在版本差异页顶部展示正文逐字/逐行对比，并高亮模组关系、MC 版本与矿词变更。",
            type: "checkbox",
            value: true,
          },
          {
            id: "sandboxSidebarRemoval",
            title: "沙盒页移除侧栏",
            description: "移除沙盒页左侧的提示栏并加宽右侧编辑区。",
            type: "checkbox",
            value: false,
          },
          {
            id: "commentAutoFold",
            title: "长短评自动折叠",
            description: "限制过长短评的默认展示高度（300 px），超出部分由站点折叠按钮收起。",
            type: "checkbox",
            value: true,
          },
          {
            id: "hideFooter",
            title: "隐藏页面页脚",
            description:
              "隐藏百科底部的页脚、友情链接与版权栏（保留词典页来源声明），减少无效滚动；开启后反馈与帮助入口也会一并隐藏。",
            type: "checkbox",
            value: false,
          },
        ],
      },
    ],
  },
  {
    id: "editor",
    label: "编辑与资料",
    sections: [
      {
        id: "common",
        label: "通用",
        settings: [
          {
            id: "noSubmitWarningDelay",
            title: "取消提交警告延时",
            description: "准备提交编辑时，取消「警告」级别提醒的等待。",
            type: "checkbox",
          },
          {
            id: "anonymousUknowtoomuch",
            title: "匿名吐槽",
            description:
              "创建吐槽时不再记录创建人（仅影响光标悬浮于其上时的提示信息，不影响改动对比数据）。",
            type: "checkbox",
          },
          {
            id: "autoCloseSwal",
            title: "提交审核后留在当前页",
            description:
              "提交编辑后自动关闭成功弹窗并留在原页面，不跳转到待审列表（对免审编辑无效）。",
            type: "checkbox",
          },
          {
            id: "fastUrge",
            title: "快速催审",
            description: "在待审列表中显示“一键催审”按钮。",
            type: "checkbox",
            value: true,
          },
          {
            id: "copyStripThemeColor",
            title: "复制文本不携带主题色",
            description: "复制正文时保留格式与链接，剥离页面背景色，避免深色下复制粘贴出黑底。",
            type: "checkbox",
            value: true,
          },
        ],
      },
      {
        id: "tab",
        label: "合成表",
        settings: [
          {
            id: "tabCompactLayout",
            title: "合成表页紧凑布局",
            description:
              "将合成表编辑页压缩为单屏（数量框右移、记忆栏内滚动、隐藏页脚，注意事项收进左栏「编辑帮助」）。",
            type: "checkbox",
          },
          {
            id: "tabFillFocusQty",
            title: "选择后自动聚焦数量框",
            description: "向槽位填入物品后自动聚焦对应数量框（仅在紧凑布局下生效）。",
            type: "checkbox",
            sub: true,
            visible: (ctx) => !!ctx.configs.getSettings("tabCompactLayout"),
          },
          {
            id: "tabQtyKeyNav",
            title: "合成表数量框键盘增强",
            description: "数量/概率框支持 ↑/↓ ±1、Shift+↑/↓ 翻倍减半、Enter 同列换行。",
            type: "checkbox",
          },
        ],
      },
      {
        id: "editor",
        label: "编辑器",
        settings: [
          {
            id: "inputSuggestions",
            title: "改动说明输入候选列表",
            description: "为改动附言、改动说明及审核理由提供手动收藏的快捷输入候选列表。",
            type: "checkbox",
            value: true,
          },
          {
            id: "editorStats",
            title: "编辑量实时统计",
            description:
              "实时统计正文字节数与变动量（设为 0 关闭）。正文超过该阈值后，将暂停自动统计与源码双向同步以防卡顿；统计结果仅供参考。",
            type: "number",
            value: 10000,
            range: [0, null],
          },
          {
            id: "mdEditorInlineCodeConverter",
            title: "Markdown 行内代码转换",
            description: "Markdown 转富文本时，对反引号行内代码的处理方式。",
            type: "dropdownMenu",
            range: {
              0: "保留并警告",
              1: "转换为纯文本",
              2: "转换为斜体文本",
            },
          },
          {
            id: "mdEditorBlockquoteConverter",
            title: "Markdown 引用块转换",
            description: 'Markdown 转富文本时，对 ">" 开头块引用的处理方式。',
            type: "dropdownMenu",
            range: {
              0: "保留并警告",
              1: "转换为纯文本",
              2: "转换为灰色斜体文本",
            },
          },
          {
            id: "htmlEditorIndentSize",
            title: "HTML 源码缩进",
            description: "选择源代码编辑器自动美化 HTML 文档所使用的缩进风格。",
            type: "dropdownMenu",
            value: 2,
            range: {
              0: "关闭自动美化",
              1: "Tab",
              2: "2 个空格",
              4: "4 个空格",
              8: "8 个空格",
            },
          },
          {
            id: "takeoverNativeAutolink",
            title: "接管原生自动链接面板",
            description:
              "用脚本版自动链接面板替换站点原生入口（Alt+X / Alt+A 与工具栏按钮）。关闭后回退原生，仍可用快捷键呼出。",
            type: "checkbox",
            value: true,
            visible: (ctx) => !ctx.mobile,
          },
          {
            id: "codeBrushLanguages",
            title: "YAML / TOML / TS 代码块支持",
            description:
              "为 YAML、TOML、TypeScript 补齐阅读页高亮、插入代码菜单项与 Markdown 围栏映射。",
            type: "checkbox",
            value: true,
          },
        ],
      },
      {
        id: "check",
        label: "审查",
        settings: [
          {
            id: "disableAutoStyleFix",
            title: "禁用正文样式修复",
            description:
              "关闭脚本对正文异常白底、黑字及夜间亮度的自动修正，以便在编辑时排查并修复原生样式问题。",
            type: "checkbox",
          },
          {
            id: "imageLocalizedCheck",
            title: "图像本地化检测",
            description: "在编辑与审查时高亮正文中未上传到百科服务器的外链图片。",
            type: "checkbox",
          },
          {
            id: "linkCheck",
            title: "Fandom 旧链接检测",
            description:
              "在资料正文中高亮仍指向 minecraft.fandom.com 的旧链接（应尝试迁移至 zh.minecraft.wiki），命中处以红框标记。",
            type: "checkbox",
          },
          {
            id: "linkMark",
            title: "资料链接标注",
            description:
              "在资料正文和后台审核的所有链接旁就地标注链接目标：站内链接显示对应资料编号 / 矿词条，站外链接显示 URL。",
            type: "checkbox",
          },
          {
            id: "removePostProtection",
            title: "免教程保护",
            description: "移除未经允许禁止转载的个人教程防复制保护。请尊重原创！",
            type: "checkbox",
          },
        ],
      },
      {
        id: "logs",
        label: "更新日志",
        settings: [
          {
            id: "versionHelper",
            title: "更新日志快捷同步",
            description:
              "在版本列表页接入 CurseForge、Modrinth 与 GitHub Releases，支持一键拉取并填充缺失日志。",
            type: "checkbox",
          },
          {
            id: "versionHelperPlatform",
            title: "首选日志来源",
            description:
              "打开更新日志快捷同步时默认选中的平台（GitHub 匿名限额 60 次/小时），面板内仍可随时切换。",
            type: "dropdownMenu",
            value: 0,
            range: {
              0: "CurseForge",
              1: "Modrinth",
              2: "GitHub",
            },
            sub: true,
            visible: (ctx) => ctx.configs.getSettings("versionHelper"),
          },
        ],
      },
      {
        id: "mod",
        label: "模组与资料",
        settings: [
          {
            id: "classDataTypesetting",
            title: "模组页双栏排版",
            description: "将模组与整合包页的基本信息列移至右侧与正文并排展示，方便对照查看。",
            type: "checkbox",
            value: false,
          },
          {
            id: "fastCopyName",
            title: "快速复制名称",
            description: "点击模组或物品名称即可复制到剪贴板。",
            type: "checkbox",
          },
          {
            id: "rememberModRelation",
            title: "模组关系记录器",
            description:
              "浏览模组页时自动记忆其前置与拓展模组，在编辑页「自动链接」中优先排在候选前列。",
            type: "checkbox",
            value: true,
          },
          {
            id: "hoverDescription",
            title: "物品资料链接预览",
            description: "当鼠标悬停于正文中某一物品资料的链接时，显示该资料的正文预览。",
            type: "checkbox",
          },
          {
            id: "hoverImage",
            title: "在资料预览显示正文图片",
            description: "在资料的正文预览中显示正文中的图片。",
            type: "checkbox",
            visible: (ctx) => ctx.configs.getSettings("hoverDescription"),
          },
          {
            id: "rememberVisitedMods",
            title: "最近浏览模组追踪",
            description:
              "自动记录最近浏览的模组，在主页「最近」区块新增「最近浏览」标签页，点击查看。",
            type: "checkbox",
          },
          {
            id: "pinnedMods",
            title: "置顶模组工作台",
            description:
              "在主页新增「置顶模组」标签页：常驻展示你手工挑选的模组，不被最近浏览的流水挤动。在最近浏览的卡片右上角即可置顶或取消。",
            type: "checkbox",
          },
          {
            id: "pinnedModsList",
            title: "置顶模组列表",
            description: "直接按模组 ID 添加、删除或调整主页置顶模组的顺序。",
            type: "pinnedModsEditor",
            value: "",
            visible: (ctx) => ctx.configs.getSettings("pinnedMods"),
          },
          {
            id: "homeFocusTarget",
            title: "主页默认标签页",
            description:
              "主页加载时优先停在该标签页；所选标签不可用时回落到另一个 Lite 标签，两者都不可用时保持百科默认。",
            type: "dropdownMenu",
            value: 1,
            range: {
              0: "百科默认（随便看看）",
              1: "最近浏览",
              2: "置顶模组",
            },
            visible: (ctx) =>
              ctx.configs.getSettings("rememberVisitedMods") ||
              ctx.configs.getSettings("pinnedMods"),
          },
        ],
      },
      {
        id: "json",
        label: "JSON 管理",
        settings: [
          {
            id: "enableJsonHelper",
            title: "JSON 导入辅助",
            description:
              "启用 /json 离线物品与合成表管理工具（也可通过脚本菜单「JSON 导入辅助」进入），数据仅存本机。",
            type: "checkbox",
            value: true,
          },
          {
            id: "crawlMinInterval",
            title: "爬取发包间隔",
            description:
              "「从模组导入」批量抓取的请求间隔（ms），实际不会快于「高级与杂项 → 最短发包间隔」。",
            type: "number",
            value: 750,
            range: [500, null],
            visible: (ctx) => ctx.configs.getSettings("enableJsonHelper"),
          },
          {
            id: "crawlConcurrency",
            title: "爬取并发数",
            description:
              "「从模组导入」同时在途的请求上限；实际发包节奏仍由抓取间隔控制，调大不会提速。",
            type: "number",
            value: 6,
            range: [1, 10],
            visible: (ctx) => ctx.configs.getSettings("enableJsonHelper"),
          },
          {
            id: "jfWasdScroll",
            title: "WASD 滚动表格",
            description:
              "在 /json 页用 W/S 上下滚动、A/D 横向滚动表格（不影响方向键，输入或弹窗打开时自动暂停）。",
            type: "checkbox",
            value: false,
            visible: (ctx) => ctx.configs.getSettings("enableJsonHelper"),
          },
          {
            id: "jfSearchPinyin",
            title: "搜索支持拼音",
            description: "JSON 管理页内搜索额外匹配名称与注册名的全拼和首字母，超大文件会略慢。",
            type: "checkbox",
            value: false,
            visible: (ctx) => ctx.configs.getSettings("enableJsonHelper"),
          },
        ],
      },
      {
        id: "verify",
        label: "后台管理",
        settings: [
          {
            id: "alwaysNotifyVerification",
            title: "实时更新审核项",
            description: "设置后台待审列表自动刷新间隔，单位为分钟，设置为小于 0.1 以禁用。",
            type: "number",
            value: 0,
            range: [0, null],
            visible: (ctx) => Utils.hasVerifyAccess(ctx.permission),
          },
          {
            id: "splitScreenOnVerify",
            title: "审核页面分屏",
            description:
              "在后台查看一个待审项时，其内容只会占据右半区域，左半部分依旧可预览列表中的其他待审项。（为保证排版正常，此配置在移动端无效）",
            type: "checkbox",
            value: false,
            visible: (ctx) => Utils.hasVerifyAccess(ctx.permission),
          },
          {
            id: "itemListStylePreview",
            title: "样式管理预览",
            description: "编辑模组资料列表样式时，实时显示当前样式预览。",
            type: "checkbox",
            value: false,
            visible: (ctx) => Utils.hasVerifyOperateAccess(ctx.permission),
          },
          {
            id: "itemListStyleFix",
            title: "样式管理修复",
            description: "修复百科本体 Bug：原始字符串未转义导致当前样式无法显示。",
            type: "checkbox",
            value: false,
            visible: (ctx) => Utils.hasVerifyOperateAccess(ctx.permission),
          },
        ],
      },
    ],
  },
  {
    id: "other",
    label: "其他",
    sections: [
      {
        id: "keybind",
        label: "快捷键",
        settings: [
          {
            id: "keybindFastLink",
            title: "自动链接快捷键",
            description: "打开脚本版自动链接面板的快捷键。",
            type: "keybind",
            value: { altKey: true, key: "X", keyCode: 88 },
            visible: (ctx) => !ctx.mobile,
          },
          {
            id: "keybindFastSubmit",
            title: "快速提交快捷键",
            description: `编辑器快速提交的额外快捷键（站点原生 ${Utils.keyToString({ ctrlKey: true, keyCode: 13, key: "Enter" })} 始终保留，设为同键时不会生效）。`,
            type: "keybind",
            value: { ctrlKey: true, key: "Enter", keyCode: 13 },
            visible: (ctx) => !ctx.mobile,
          },
          {
            id: "keybindVerifyPass",
            title: "通过编辑",
            description: "在此可修改审核通过/助理建议通过的快捷键。",
            type: "keybind",
            value: Utils.getXplatCtrlCombinationKey({ key: "Enter", keyCode: 13 }),
            visible: (ctx) => !ctx.mobile && Utils.hasVerifyAccess(ctx.permission),
          },
          {
            id: "keybindVerifyRefund",
            title: "退回编辑",
            description: "在此可修改审核退回/助理建议退回的快捷键。",
            type: "keybind",
            value: { shiftKey: true, key: "Enter", keyCode: 13 },
            visible: (ctx) => !ctx.mobile && Utils.hasVerifyAccess(ctx.permission),
          },
          {
            id: "keybindVerifyCheck",
            title: "轻微问题",
            description: "在此可修改助理轻微问题的快捷键（仅审核助理可用）。",
            type: "keybind",
            value: Utils.getXplatCtrlCombinationKey({
              shiftKey: true,
              key: "Enter",
              keyCode: 13,
            }),
            visible: (ctx) => !ctx.mobile && Utils.hasVerifyAccess(ctx.permission),
          },
          {
            id: "keybindVerifyReason",
            title: "附言聚焦",
            description: "在此可修改聚焦到通过附言/退回原因输入框的快捷键。",
            type: "keybind",
            value: { key: "Tab", keyCode: 9 },
            visible: (ctx) => !ctx.mobile && Utils.hasVerifyAccess(ctx.permission),
          },
        ],
      },
      {
        id: "misc",
        label: "高级与杂项",
        settings: [
          {
            id: "itemRepository",
            title: "本地 JSON 存储方式",
            description:
              "「JSON 管理」与「自动链接」本地搜索共用的存储后端（切换后不自动迁移，请先导出再导入）。含图标的大文件建议选 IndexedDB。",
            type: "dropdownMenu",
            value: 0,
            range: { 0: "脚本存储", 1: "IndexedDB (推荐)" },
          },
          {
            id: "minimumRequestInterval",
            title: "最短发包间隔",
            description:
              "限制脚本发往百科的所有请求最短间隔（ms），避免触发限流；调大会使批量操作变慢。",
            type: "number",
            value: 750,
            range: [500, null],
          },
          {
            id: "autoCheckin",
            title: "自动签到",
            description: "每日首次访问百科或跨零点时自动执行签到。",
            type: "checkbox",
            value: true,
          },
          {
            id: "uploadFileButton",
            title: "编辑器上传文件按钮",
            description:
              "在编辑器工具栏添加附件上传入口（支持 WEBP / AVIF 等格式）。此为站点隐藏接口，请按百科规范谨慎使用。",
            type: "checkbox",
          },
        ],
      },
    ],
  },
] as const satisfies SettingsCategory[];
