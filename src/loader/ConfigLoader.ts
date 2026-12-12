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

/** 背景图池总开关：缺键按开启处理（默认开），只有显式 false 才暂停 */
const isBackgroundPoolEnabled = (ctx: ConfigVisibilityContext) =>
  ctx.configs.getSettings("backgroundPoolEnabled") !== false;

/** 夜间是否使用独立的池；缺键按统一处理（默认关） */
const isBackgroundPoolNightSeparate = (ctx: ConfigVisibilityContext) =>
  ctx.configs.getSettings("backgroundPoolNightSeparate") === true;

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
              "关闭后暂停使用背景图，图池内容、排序与轮换状态全部保留；页面恢复站点原生背景。",
            type: "checkbox",
            value: true,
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
            visible: (ctx) =>
              isBackgroundPoolEnabled(ctx) &&
              ((ctx.configs.getSettings("backgroundPoolDay") ?? 0) > 1 ||
                (isBackgroundPoolNightSeparate(ctx) &&
                  (ctx.configs.getSettings("backgroundPoolNight") ?? 0) > 1)),
          },
          {
            id: "backgroundOverrideExisting",
            title: "覆盖页面自带背景",
            description:
              "启用后，背景图池会覆盖页面已有背景，包括用户自行设置的个人页背景，以及部分模组区域下资料的背景。",
            type: "checkbox",
            value: false,
            visible: (ctx) =>
              isBackgroundPoolEnabled(ctx) &&
              ((ctx.configs.getSettings("backgroundPoolDay") ?? 0) > 0 ||
                (isBackgroundPoolNightSeparate(ctx) &&
                  (ctx.configs.getSettings("backgroundPoolNight") ?? 0) > 0)),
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
              "选择默认字体。默认为「不指定」，沿用站点自身字体；「使用系统字体组」不产生任何网络请求；Noto Sans SC 与 Inter 需从 Google Fonts 加载，网络不通时会在 3 秒后放弃并回退到系统字体。",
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
            id: "disableGradient",
            title: "禁用文字渐变",
            description:
              "将脚本提供的渐变文字（编辑统计、金色提示等）与流光动画（自动链接图标、下拉框/搜索框描边）改为纯色静态显示。性能影响通常轻微，仅在低性能设备出现卡顿或对功耗敏感时才需要勾选。",
            type: "checkbox",
          },
          {
            id: "mcmodderUISkin",
            title: "界面皮肤",
            description:
              "应用脚本的全站界面装饰：卡片化、圆角、阴影与间距等。关闭后仅停用这些装饰，功能控件、按钮渐变与夜间/主题配色、承重布局保留。",
            type: "checkbox",
            value: true,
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
            description: "控制夜间模式下的文字阴影透明度，数值越小透明度越高。",
            type: "slider",
            value: 64,
            range: [0, 255],
          },
          {
            id: "radiusRatio",
            title: "圆角大小比例",
            description: "控制站点元素与脚本界面的圆角比例。设置面板使用固定圆角，不受此项影响。",
            type: "slider",
            value: 1,
            range: [0, 1],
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
            description:
              "页面右上角的夜间模式按钮同样可以在三种状态间切换。三种状态的行为差异见各选项的说明。",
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
            description:
              "夜间模式下主站页面内容图片（资料正文、首页区块、榜单封面等）的调暗强度。0 = 保持原图亮度，数值越大越暗。图标与界面控件不受影响，修改即时生效。",
            type: "slider",
            value: 0,
            range: [0, 80],
          },
          {
            id: "nightHideSiteBackground",
            title: "夜间隐藏站点页面背景",
            description:
              "部分页面（如原版模组页与其资料列表）由站点配置了整页背景图。夜间模式下半透明面板会让它透进正文，使文字底色斑驳、对比度下降。开启后仅在夜间隐藏这类站点背景；你自己在脚本里设置的背景不受影响。",
            type: "checkbox",
            value: false,
          },
          {
            id: "nightNormalizeSiteColors",
            title: "夜间统一站点文字配色",
            description:
              "站点有些文字使用固定深色（如资料类型标签的彩色文字），在白底上可读、在夜间面板上对比度不足。开启后把这类文字统一为正文色，类型图标保留原色，辨识不受影响。",
            type: "checkbox",
            value: false,
          },
          {
            id: "nightPurgePageSkin",
            title: "夜间清除页面自定义样式",
            description:
              "站点管理员会给个别页面（如部分模组的资料列表）注入表格皮肤：表头纹理图/渐变、浅色单元格等。夜间这些样式常与深色主题冲突。开启后夜间禁用这类页面级注入样式，表格回归脚本统一的深色样式；日间与页面背景图不受影响。",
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
          {
            id: "bbsImageAspectFix",
            title: "帖内图片比例修复",
            description:
              "修复社群帖内附件图片被横向压缩（多为帖子首图被显示成 600×600 方图）：站点脚本在图片加载的布局窗口期量到占位盒尺寸并写死宽高，本功能按图片真实比例就地纠偏。",
            type: "checkbox",
            value: true,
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
              "隐藏百科页面中的 Google AdSense 广告单元（ins.adsbygoogle）及其空壳容器；同时把主页 / 整合包区的「广告」条目替换成可关闭的占位，并移除矿词、世界生成列表页的站点广告位。其余站点原生内容不受影响。",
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
            id: "classAddHelper",
            title: "展开模组添加分页",
            description: "使模组添加页面中的所有内容全部同屏显示。",
            type: "checkbox",
          },
          {
            id: "compactedChild",
            title: "紧凑化综合子资料",
            description: "减少每个综合子资料所占用的页面空间。",
            type: "checkbox",
          },
          {
            id: "verifyMetaLine",
            title: "审核记录紧凑排版",
            description:
              "把每条审核记录重排为元数据行加附言行：状态转为图标加彩色词，审核人、最后审核与退回次数并为一行，附言独立成行（超长自动截断）。",
            type: "checkbox",
            value: false,
          },
          {
            id: "advancedRanklist",
            title: "贡献榜重排版",
            description: "把贡献榜重排成卡片布局，字数/次数显示与占比可视化。",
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
              "在版本差异页顶部展示修改前后正文的逐字/逐词/逐行对比，并高亮模组关系、支持MC版本、矿物词典等表格行的变化。统计条可收起；不需深度审阅差异时可关闭。",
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
        ],
      },
    ],
  },
  {
    id: "center",
    label: "个人中心",
    sections: [
      {
        id: "center",
        label: "个人中心",
        settings: [
          {
            id: "autoCheckin",
            title: "自动签到",
            description: "每日首次访问百科，或是本机时间为 00:00:00 时，自动执行签到操作。",
            type: "checkbox",
            value: true,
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
            id: "autoSaveFix",
            title: "自动保存修复",
            description: "修复百科本体 Bug：自动存档时当前菜单自动关闭。",
            type: "checkbox",
          },
          {
            id: "fastSubmitFix",
            title: "快速提交修复",
            description: "修复百科本体 Bug：快速提交时编辑框意外换行。",
            type: "checkbox",
            value: true,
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
            title: "渐入佳境",
            description: "成功提交审核后不再强制跳转至待审列表页面。对免审编辑无效。",
            type: "checkbox",
          },
          {
            id: "fastUrge",
            title: "快速催审",
            description: "在待审列表中显示“一键催审”按钮。",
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
              "把合成表编辑页压缩为单屏：隐藏说明性文字，数量框移到合成表右侧，记忆栏过长时在框内滚动；该 GUI 的注意事项收进左栏「编辑帮助」，可展开阅读；同时隐藏站点页脚。",
            type: "checkbox",
          },
          {
            id: "tabFillFocusQty",
            title: "选择后自动聚焦数量框",
            description:
              "落槽后（点选记忆栏 / 搜索结果 / 自定义矿词）自动聚焦对应的数量输入框，直接键入数量即可。数量本就为 1 的合成表用不到。仅在紧凑布局下生效：非紧凑布局数量框在视口外，聚焦不滚动页面，没有意义。",
            type: "checkbox",
            sub: true,
            visible: (ctx) => !!ctx.configs.getSettings("tabCompactLayout"),
          },
          {
            id: "tabQtyKeyNav",
            title: "合成表数量框键盘增强",
            description:
              "在数量 / 概率输入框中：↑/↓ 数量 ±1（空值取默认值），Shift+↑/↓ 翻倍 / 减半，Enter/Shift+Enter 跳到同列上 / 下一行。开启后左栏编辑帮助末尾会追加一行速记。",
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
            description:
              "在改动附言与改动说明输入框提供候选列表。候选项由编辑在输入时通过「+ 保存为快捷输入项」按钮手动收录；关闭后输入框回归原生形态。审核页的理由候选同样受此开关控制。",
            type: "checkbox",
            value: true,
          },
          {
            id: "editorStats",
            title: "编辑量实时统计",
            description:
              "实时显示编辑器中的有效正文字节数和字节变动量，该配置值大于 0 时启用该特性，字节量超过该配置值时，字节数自动统计和源代码编辑器的内容自动同步会暂停，以避免卡顿。字节数统计不保证 100% 精确，且除正文改动外的其他操作也可能会影响最终的字节变动量。",
            type: "number",
            value: 10000,
            range: [0, null],
          },
          {
            id: "mdEditorInlineCodeConverter",
            title: "Markdown 编辑器行内代码标签转换方式",
            description:
              "选择在将 Markdown 编辑器的内容转换为富文本中，遇到由反引号括起的内容所转换而成的行内代码标签时，脚本所自动执行的操作。",
            type: "dropdownMenu",
            range: {
              0: "保留并警告",
              1: "转换为纯文本",
              2: "转换为斜体文本",
            },
          },
          {
            id: "mdEditorBlockquoteConverter",
            title: "Markdown 编辑器块引用标签转换方式",
            description:
              '选择在将 Markdown 编辑器的内容转换为富文本中，遇到由 ">" 开头的段落所转换而成的块引用标签时，脚本所自动执行的操作。',
            type: "dropdownMenu",
            range: {
              0: "保留并警告",
              1: "转换为纯文本",
              2: "转换为灰色斜体文本",
            },
          },
          {
            id: "htmlEditorIndentSize",
            title: "源代码编辑器自动缩进风格",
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
            id: "coverGaussianBlurRadiusPercent",
            title: "封面高斯模糊半径（%）",
            description:
              "模组编辑页「启用高斯模糊」按钮的默认模糊半径，按封面宽度的百分比计。编辑页滑杆调整后会自动记住。",
            type: "slider",
            value: 2,
            range: [0, 20],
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
              "通常情况下，脚本会自动去除正文资料中的异常白色背景颜色和黑色文字颜色，并在夜间模式下微调文字亮度，以保证阅读体验。想要针对性编辑修复异常样式问题时，推荐启用此配置项。",
            type: "checkbox",
          },
          {
            id: "imageLocalizedCheck",
            title: "图像本地化检测",
            description:
              "高亮资料正文中未上传到百科服务器的图片资源（非 PNG/JPG/JPEG/GIF 格式或文件大小超出 1,024 KB 的除外），以便及时重新上传到百科，防止图片丢失。",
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
        id: "table",
        label: "表格",
        settings: [
          {
            id: "autoFoldTableEnabled",
            title: "启用表格自动折叠",
            description:
              "自动折叠资料页正文中超过设定行数的表格；正常的长表格可能被误折叠，按需开启。",
            type: "checkbox",
          },
          {
            id: "autoFoldTable",
            title: "表格自动折叠行数",
            description: "超过设定行数的表格将被自动折叠。",
            type: "number",
            value: 10,
            range: [0, null],
            sub: true,
            visible: (ctx) => ctx.configs.getSettings("autoFoldTableEnabled"),
          },
          {
            id: "tableFix",
            title: "表格特性修复",
            description:
              "使用 CSS 的标准属性替换百科表格中默认使用的 HTML 内联属性，并修复模组页正文表格中表头文字未正确居中的问题。",
            type: "checkbox",
          },
          {
            id: "tableThemeColor",
            title: "表格应用样式",
            description: "对表格框线应用主题颜色。",
            type: "checkbox",
          },
          {
            id: "tableLeftAlign",
            title: "表格图片左对齐",
            description: "统一左对齐资料正文中出现的表格和图片。（此配置项可能导致排版混乱）",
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
            title: "日志智能管理",
            description:
              "允许从其他网站获取模组版本列表，并支持一键补充缺失的日志。支持 CurseForge / Modrinth / GitHub（Releases）。开启后在资料版本列表页出现查询入口，输入框可直接粘贴项目或文件链接。",
            type: "checkbox",
          },
          {
            id: "versionHelperPlatform",
            title: "首选日志来源",
            description:
              "打开日志智能管理时默认对齐的平台，面板内仍可随时临时切换。GitHub 使用公开仓库的 Releases（匿名请求限额 60 次/小时）。",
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
            description:
              "在模组页 / 整合包页启用 Lite 的现代化双栏排版：基本信息列与正文并排，便于编辑者对照审查模组基本信息。",
            type: "checkbox",
            value: false,
          },
          {
            id: "fastCopyName",
            title: "快速复制名称",
            description: "轻触模组或物品名称即可快速将其复制到剪贴板。",
            type: "checkbox",
          },
          {
            id: "rememberModRelation",
            title: "模组关系记录器",
            description:
              "打开模组主页时，自动记忆该模组的前置、拓展信息，供编辑页「自动链接」的候选排序参考：属于前置或拓展模组的物品会优先出现在候选列表前列。",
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
            description:
              "置顶集的内容与顺序可在此直接编辑：支持添加模组 ID、删除与上移/下移调序；主页「最近浏览」的卡片右上角也可就地置顶。按 ID 添加的模组会自动解析名称与封面。",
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
            title: "JSON导入辅助",
            description:
              "启用 JSON 导入辅助工具（/json 页，旧地址 /mcmodder/jsonhelper/ 仍可打开；亦可用脚本菜单「JSON导入辅助」进入）。数据仅存于浏览器本地。",
            type: "checkbox",
            value: true,
          },
          {
            id: "crawlMinInterval",
            title: "爬取发包间隔",
            description:
              "「从模组导入」批量抓取时相邻请求的最小间隔，单位 ms。当前值偏保守且仍在标定中，不懂请勿调小——过密会触发站点限流（表现为 429 或「页面重载开启」页）。实际节奏还会被「杂项 → 最短发包间隔」全局键托底（两层取较大者）。",
            type: "number",
            value: 750,
            range: [500, null],
            visible: (ctx) => ctx.configs.getSettings("enableJsonHelper"),
          },
          {
            id: "crawlConcurrency",
            title: "爬取并发数",
            description:
              "「从模组导入」批量抓取时同时排队/在飞的请求上限。<b>它不决定速度</b>——发包由全局队列串行调度，速度只由上面的「爬取发包间隔」决定；只有站点响应明显变慢（超过间隔）时，它才用来填补空档。6 够用，调大不会更快，不懂请勿调大。",
            type: "number",
            value: 6,
            range: [1, 10],
            visible: (ctx) => ctx.configs.getSettings("enableJsonHelper"),
          },
          {
            id: "jfWasdScroll",
            title: "WASD 滚动表格",
            description:
              "在 /json 页面用 W/S 上下滚动页面、A/D 左右滚动表格（「更多列」的横向浏览），方向键行为不受影响，按住可连发。焦点在输入框/编辑单元格或弹窗打开时不生效，避免干扰打字。留给左手键位另有安排的用户；开启即生效。",
            type: "checkbox",
            value: false,
            visible: (ctx) => ctx.configs.getSettings("enableJsonHelper"),
          },
          {
            id: "jfSearchPinyin",
            title: "搜索支持拼音",
            description:
              "JSON 管理表格的页内搜索额外按拼音匹配名称与注册名（全拼或首字母，如 liangzi / lz），中文名不必切输入法。开启后每次输入要遍历整表，超大文件会略慢。",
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
    id: "community",
    label: "社交",
    sections: [
      {
        id: "comment",
        label: "短评区/留言板",
        settings: [
          {
            id: "unlockComment",
            title: "无限制留言板",
            description:
              "强行显示目标用户留言板，或是模组/作者的短评区，即使其主动关闭。请勿滥用，除非你想见到重生亲手把这个特性毙掉。",
            type: "checkbox",
          },
          {
            id: "replyLink",
            title: "楼中楼跳转链接",
            description:
              "轻触短评楼中楼里出现的链接来快捷访问。该功能可能无法正确识别后文紧随其他文字的链接。",
            type: "checkbox",
          },
          {
            id: "missileAlert",
            title: "核弹警告",
            description: "当短评长度超过特定值时，弹出核弹警告。",
            type: "checkbox",
          },
          {
            id: "missileAlertHeight",
            title: "核弹触发最短长度",
            description: "设置核弹警告触发所需的短评长度下限，单位为 px。",
            type: "number",
            value: 1000,
            range: [0, null],
            visible: (ctx) => ctx.configs.getSettings("missileAlert"),
          },
          {
            id: "commentExpandHeight",
            title: "短评折叠最短长度",
            description: "设置短评被折叠时所显示的长度，单位为 px。",
            type: "number",
            value: 300,
            range: [0, null],
          },
          {
            id: "commentJumpRequestLimit",
            title: "短评跳转查找请求上限",
            description:
              "通过 #comment-${id} 链接跨页跳转短评时，二分查找目标页最多发出的请求数。超过上限仍未定位则停止查找。",
            type: "number",
            value: 12,
            range: [1, null],
          },
          {
            id: "userBlacklist",
            title: "用户黑名单",
            description:
              "自动屏蔽所选定用户发布的短评和回复。输入要屏蔽的用户 UID，多个 UID 间用半角逗号隔开。",
            type: "text",
          },
          {
            id: "alwaysNotify",
            title: "实时通讯",
            description: "设置短评动态提醒自动刷新间隔，单位为分钟，设置为小于 0.1 以禁用。",
            type: "number",
            value: 0,
            range: [0, null],
          },
          {
            id: "ignoreEmptyLine",
            title: "忽略短评空白行",
            description: "隐藏短评正文中的空白行。",
            type: "checkbox",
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
        id: "editAssist",
        label: "编辑增强",
        settings: [
          {
            id: "takeoverNativeAutolink",
            title: "接管原生自动链接面板",
            description:
              "开启后，编辑页站点的全部自动链接入口——原生键位 Alt+X / Alt+A 与「相关链接搜索按钮」都将被脚本的面板覆盖。关闭后恢复原生面板，仅下方快捷键打开本面板。若站点更改其接口返回结构导致本面板异常，可关闭此项临时回退。重新载入页面后生效。",
            type: "checkbox",
            value: true,
            visible: (ctx) => !ctx.mobile,
          },
          {
            id: "codeBrushLanguages",
            title: "YAML / TOML / TS 代码块支持",
            description:
              "开启后，阅读页为 YAML / TOML / TS 代码块补装语法着色，「插入代码」菜单追加这三项，支持Markdown代码块转换。关闭后退回原生。刷新页面后生效。",
            type: "checkbox",
            value: true,
          },
        ],
      },
      {
        id: "keybind",
        label: "快捷键",
        settings: [
          {
            id: "keybindFastLink",
            title: "自动链接",
            description: `在此可修改打开本脚本所提供“自动链接”功能的快捷键。编辑页站点的全部自动链接入口（原生键位 Alt+X / Alt+A 与「相关链接搜索按钮」）。旧默认 Alt+C 与原生「快速排版设置」（Alt+C / Alt+Q）冲突，启动时自动迁移。`,
            type: "keybind",
            value: { altKey: true, key: "X", keyCode: 88 },
            visible: (ctx) => !ctx.mobile,
          },
          {
            id: "keybindFastSubmit",
            title: "快速提交",
            description: `在此可修改百科“快速提交”的快捷键。（受技术限制，百科本体的「快速提交」快捷键无法被禁用。为避免冲突，若此项配置包含 ${Utils.keyToString({ ctrlKey: true, keyCode: 13, key: "Enter" })}，则其不会生效。）`,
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
            title: "需要检查",
            description: "在此可修改助理需要检查的快捷键（仅审核助理可用）。",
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
        id: "storage",
        label: "数据存储",
        settings: [
          {
            id: "itemRepository",
            title: "本地 JSON 存储方式",
            description:
              "「JSON 管理」的 JSON 文件与「自动链接」本地搜索共用的存储容器。切换后已存储的文件不会自动迁移，请先导出再导入；IndexedDB 容量大，适合携带物品图标的文件，脚本存储在文件很大时可能触及浏览器的单值上限。",
            type: "dropdownMenu",
            value: 0,
            range: { 0: "脚本存储", 1: "IndexedDB (推荐)" },
          },
        ],
      },
      {
        id: "web",
        label: "网络请求",
        settings: [
          {
            id: "minimumRequestInterval",
            title: "最短发包间隔",
            description:
              "限制脚本所有网络请求（含实时通知轮询、自动展开等批量操作）发往百科的最短间隔，单位为 ms，避免请求过于密集。通常不用改；调大会使批量操作变慢。",
            type: "number",
            value: 750,
            range: [500, null],
          },
        ],
      },
      {
        id: "misc",
        label: "杂项",
        settings: [
          {
            id: "uploadFileButton",
            title: "上传文件按钮",
            description:
              "在编辑器的工具栏新增“上传文件”选项，允许用户将本地文件（如 WEBP, AVIF 文件等）上传到百科。请勿滥用，除非你想见到重生亲手把这个特性毙掉。（此特性由 pppopipupu 发现）",
            type: "checkbox",
          },
        ],
      },
    ],
  },
] as const satisfies SettingsCategory[];
