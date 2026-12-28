import { computed, ref, watch } from "vue";
import { GM_addValueChangeListener } from "$";
import type { Mcmodder } from "../Mcmodder";
import { Utils } from "../Utils";
import { BackgroundPool } from "../background/BackgroundPool";
import addAreaSprite from "../assets/icons/addarea.png?inline";

/**
 * 样式加载器：把若干张「调色盘」展开为 `--mcmodder-color-*` CSS 变量，
 * 再与 `src/css/*.css` 的静态样式一起注入宿主页面，并处理圆角比例、
 * 夜间模式切换与首屏遮罩等收尾工作。
 *
 * # 调色盘系统（本文件的核心）
 * 调色盘（`Palette`）只是「名字 → 颜色」的映射，但页面实际需要的是一族衍生色：
 * 同一个语义色（如 `primary`）要额外派生出 `dark1`/`dark2`/`light`/`background`/
 * `transparent1`/`transparent2` 等变体，亮色与夜间两套还方向相反。为此引入
 * `PaletteModifierSchedule`（修饰表）：按序排列若干「修饰步骤」，每个步骤内若干
 * 「修饰」（如 `dark`/`light`/`transparent`）各带一个颜色转换函数 `converter` 与
 * 可选的 `maxTier`（展开几档）。`applyPaletteModifier` 据此把调色盘递归展开成一组
 * CSS 自定义属性，变量名形如 `--mcmodder-color-{名字}-{修饰串}{档号}`。
 *
 * - `converter` 收一个可选 `tier`（档号）：多档修饰用它区分 `dark1~dark4` 等
 *   不同深浅，单档修饰（未设 `maxTier`）则收不到该参数；
 * - 多档修饰：变量名追加「修饰名+档号」，如 `dark1`、`transparent2`；
 * - 单档修饰：变量名追加修饰名本身，如 `light`、`background`、`universal`；
 * - 每个步骤都会先「原样穿透」一次（不加修饰进入下一步），保证每个名字最终都产出
 *   一个不带修饰的基础变量（如 `--mcmodder-color-primary`）。
 *
 * 亮色变量写入 `:root`，夜间变量写入 `:root.dark`；`base.css` 等全局样式里通过
 * `var(--mcmodder-color-*)` 取色，从而随 `<html>` 上的 `dark` 类自动切换。
 */
export class StyleLoader {
  /**
   * 把一张调色盘按修饰表展开成 CSS 自定义属性声明（多行文本）。
   *
   * # 递归展开算法
   * 从 `stepIndex = 0` 出发，持有「当前颜色」与「前缀列表」（初始为 `[名字]`）：
   * 1. 若已走完所有步骤（`!schedule[stepIndex]`），输出一行
   *    `--mcmodder-color-{前缀.join("-")}: {当前颜色};` 并返回（递归终点）；
   * 2. 否则先「原样穿透」：不改变颜色与前缀，直接进入下一 `stepIndex`；
   * 3. 再遍历当前步骤的每个修饰（按 `Object.keys` 顺序）：
   *    - 设 `maxTier` 时：对 `1..maxTier` 每一档，前缀追加 `修饰名+档号`，
   *      颜色经 `converter(当前颜色, 档号)` 变换后进入下一步骤；
   *    - 未设 `maxTier` 时：前缀追加修饰名，颜色经 `converter(当前颜色)` 变换后进入下一步骤。
   * 于是基础色、各档修饰、各修饰间的组合都会被逐一枚举。
   *
   * @param palette 待展开的调色盘（名字 → 初始颜色）。
   * @param schedule 修饰表；传空数组 `[]` 则每个名字只产出基础变量。
   * @returns 多行 CSS 变量声明，形如
   *          `--mcmodder-color-primary: #xxx;`、`--mcmodder-color-primary-dark2: #xxx;`。
   */
  /**
   * 反解「带透明度的发光色」：求一个颜色 c，使 `c @ alpha` 叠在 `backdrop` 上混合后
   * 恰为 `target`（逐通道解 `c = (target - backdrop * (1 - alpha)) / alpha`，越界截断）。
   * 用于让带 backgroundAlpha 透明度的变量（如内容面 `background-transparent`）的
   * 有效渲染色不受透明度档位影响——透明度只控制底色的透出程度。
   *
   * @param target 期望的有效渲染色（`#rrggbb`）。
   * @param backdrop 变量实际叠放的底色（`#rrggbb`）。
   * @param alpha 发光色的 alpha（0-1）。
   * @returns `#rrggbbaa` 形式的发光色。
   */
  static alphaBlendTo(target: string, backdrop: string, alpha: number): string {
    const t = Utils.colorToRGB(target);
    const b = Utils.colorToRGB(backdrop);
    const mix = (tv: number, bv: number) =>
      Math.round(Math.min(255, Math.max(0, (tv - bv * (1 - alpha)) / alpha)));
    return Utils.RGBToColor({
      r: mix(t.r, b.r),
      g: mix(t.g, b.g),
      b: mix(t.b, b.b),
      a: alpha,
    } as RGBA);
  }

  static applyPaletteModifier(palette: Palette, schedule: PaletteModifierSchedule) {
    // 递归大手子
    const work = (
      schedule: PaletteModifierSchedule,
      stepIndex: number,
      currentColor: string,
      prefixList: string[],
      resultList: string[],
    ) => {
      const step = schedule[stepIndex];
      if (!step) {
        resultList.push(`--mcmodder-color-${prefixList.join("-")}: ${currentColor};`);
        return;
      }
      stepIndex++;
      work(schedule, stepIndex, currentColor, prefixList, resultList);
      Object.keys(step).forEach((prefix) => {
        const modifier = step[prefix];
        const maxTier = modifier.maxTier;
        if (maxTier) {
          for (let i = 1; i <= maxTier; i++) {
            const newPrefixList = Array.from(prefixList);
            newPrefixList.push(prefix + i);
            work(
              schedule,
              stepIndex,
              modifier.converter(currentColor, i),
              newPrefixList,
              resultList,
            );
          }
        } else {
          const newPrefixList = Array.from(prefixList);
          if (prefixList) {
            newPrefixList.push(prefix);
          }
          work(schedule, stepIndex, modifier.converter(currentColor), newPrefixList, resultList);
        }
      });
    };

    const result: string[] = [];

    Object.keys(palette).forEach((name) => {
      const color = palette[name];
      work(schedule, 0, color, [name], result);
    });

    return result.join("\n");
  }

  /**
   * 组装并注入整套样式（组合根启动阶段调用，见 `Mcmodder` 构造流程）。
   *
   * # 流程
   * 1. 用 `import.meta.glob` 读入 `src/css/*.css` 原始文本；
   * 2. 定义基础调色盘（background/text 亮暗两套）、主题调色盘（由主题色 `tc1`/`tc2`
   *    派生 primary/accent/danger/success/warning）、CodeMirror 语法高亮调色盘、
   *    高亮标记色，各自调用 `applyPaletteModifier` 展开成亮色与夜间两套变量；
   * 3. 定义「其他杂色」的亮/夜两套调色盘（背景透明、文字阴影、链接、态度、
   *    加载平台、版本标记、分类状态等固定色板），直接以 `[]` 修饰表产出基础变量；
   * 4. 将上述变量并入 `:root`（亮色）与 `:root.dark`（夜间）两个选择器，
   *    并根据用户配置开关拼接 `base`/`mcmodderUI`/`tableThemeColor`/`tableLeftAlign`/
   *    `splitScreenOnVerify`/`codemirrorCss`/`reducedMotion` 等静态 CSS；
   * 5. 合并结果存入 `parent.css` 并通过 `Utils.addStyle` 注入 `<head>`；
   * 6. 写入 `--mcmodder-ratio-radius` 圆角比例变量，调用 `parent.updateNightMode()`
   *    应用当前主题，最后给防闪烁遮罩写入淡入动画并移除遮罩，完成首屏渲染。
   *
   * @param parent 组合根 `Mcmodder` 实例（取用 `configRepository`、`styleColors`、`css` 等）。
   */
  static run(parent: Mcmodder) {
    const configs = parent.configRepository;
    const module = import.meta.glob(["../css/*.css", "../css/matrix/**/*.css"], {
      query: "?raw",
      eager: true,
    });
    const mods = module as Record<string, { default: string }>;
    const importCSS = (name: string) => mods[`../css/${name}.css`].default;

    const baseCss = importCSS("base");
    const baseNightCss = importCSS("base-night");
    const baseLiteCss = importCSS("base-lite");
    const baseFeaturesCss = importCSS("base-features");
    const baseSharedCss = importCSS("base-shared");
    const mcmodderUIBaseCss = importCSS("mcmodderUIBase");
    const mcmodderUIDecorCss = [
      importCSS("matrix/00-reset"),
      importCSS("matrix/01-controls"),
      importCSS("matrix/02-layout"),
      importCSS("matrix/pages/verify"),
      importCSS("matrix/pages/home"),
      importCSS("matrix/pages/center"),
      importCSS("matrix/pages/edit"),
      importCSS("matrix/pages/class"),
      importCSS("matrix/pages/item"),
      importCSS("matrix/pages/tools-dict"),
    ].join("\n");
    const tableThemeColorCss = importCSS("tableThemeColor");
    const tableLeftAlignCss = importCSS("tableLeftAlign");
    const splitScreenOnVerifyCss = importCSS("splitScreenOnVerify");
    const pinnedModsCss = importCSS("pinnedMods");
    const codemirrorCss = importCSS("codemirror");
    const reducedMotionCss = importCSS("reducedMotion");

    const basePalette: Palette = {
      background: "#fff",
      text: "#333",
    };
    const nightPalette: Palette = {
      background: "#111",
      text: "#ddd",
    };
    const basePaletteBackgroundCss = this.applyPaletteModifier(
      { background: basePalette.background },
      [
        {
          dark: {
            converter: (color, tier) => Utils.adjustColorBrightness(color, 1.1 - 0.15 * tier!),
            maxTier: 4,
          },
        },
      ],
    );
    const nightPaletteBackgroundCss = this.applyPaletteModifier(
      { background: nightPalette.background },
      [
        {
          dark: {
            converter: (color, tier) => Utils.adjustColorBrightness(color, 0.9 + 0.15 * tier!),
            maxTier: 4,
          },
        },
      ],
    );
    const basePaletteTextCss = this.applyPaletteModifier({ text: basePalette.text }, [
      {
        dark: {
          converter: (color, tier) => Utils.adjustColorBrightness(color, 1 + 0.15 * tier!),
          maxTier: 3,
        },
      },
    ]);
    const nightPaletteTextCss = this.applyPaletteModifier({ text: nightPalette.text }, [
      {
        dark: {
          converter: (color, tier) => Utils.adjustColorBrightness(color, 1 - 0.15 * tier!),
          maxTier: 3,
        },
      },
    ]);

    // 主题色走 settings ref：设置面板里换色后由下方 watch 即时重注入样式，
    // 不再要求刷新页面（默认值与 ConfigLoader 登记值一致；正常启动时键已落盘，
    // 默认值只兜「存储被清空」这类边界）
    const themeColor1 = configs.getSettingsRef("themeColor1", "#3b82f6");
    const themeColor2 = configs.getSettingsRef("themeColor2", "#1e40af");
    const themeBasePalette = computed<Palette>(() => ({
      primary: Utils.setColorBrightness(themeColor1.value ?? "#3b82f6", 80),
      accent: Utils.setColorBrightness(themeColor2.value ?? "#1e40af", 80),
      danger: Utils.setColorBrightness("#dc3545", 80),
      success: Utils.setColorBrightness("#28a745", 80),
      warning: Utils.setColorBrightness("#8a6d3b", 80),
    }));
    const themeNightPalette = computed<Palette>(() => ({
      primary: Utils.setColorBrightness(themeColor1.value ?? "#3b82f6", 60),
      accent: Utils.setColorBrightness(themeColor2.value ?? "#1e40af", 60),
      danger: Utils.setColorBrightness("#dc3545", 60),
      success: Utils.setColorBrightness("#28a745", 60),
      warning: Utils.setColorBrightness("#8a6d3b", 60),
    }));
    const paletteTransparentStep: PaletteModifierStep = {
      transparent: {
        converter: (color, tier) => Utils.setColorAlpha(color, Math.pow(0.5, tier!)),
        maxTier: 2,
      },
    };
    const themePaletteBaseCss = computed(() =>
      this.applyPaletteModifier(themeBasePalette.value, [
        {
          dark: {
            converter: (color, tier) => Utils.adjustColorBrightness(color, 1 - 0.2 * tier!),
            maxTier: 2,
          },
          light: {
            converter: (color) => Utils.adjustColorBrightness(color, 1.5),
          },
          background: {
            converter: (color) => Utils.setColorBrightness(color, 99),
          },
        },
        paletteTransparentStep,
      ]),
    );
    const themePaletteNightCss = computed(() =>
      this.applyPaletteModifier(themeNightPalette.value, [
        {
          dark: {
            converter: (color, tier) => Utils.adjustColorBrightness(color, 1 + 0.2 * tier!),
            maxTier: 2,
          },
          light: {
            converter: (color) => Utils.adjustColorBrightness(color, 0.5),
          },
          background: {
            converter: (color) => Utils.setColorBrightness(color, 8),
          },
        },
        paletteTransparentStep,
      ]),
    );

    const codemirrorPalette: Palette = {
      "cm-keyword-universal": "#708",
      "cm-atom-universal": "#219",
      "cm-number-universal": "#164",
      "cm-def-universal": "#00f",
      "cm-variable-universal": "#000",
      "cm-variable-2-universal": "#05a",
      "cm-variable-3-universal": "#085",
      "cm-property-universal": "#000",
      "cm-operator-universal": "#000",
      "cm-comment-universal": "#a50",
      "cm-string-universal": "#a11",
      "cm-string-2-universal": "#f50",
      "cm-meta-universal": "#555",
      "cm-error-universal": "#f00",
      "cm-qualifier-universal": "#555",
      "cm-builtin-universal": "#30a",
      "cm-bracket-universal": "#cc7",
      "cm-tag-universal": "#170",
      "cm-attribute-universal": "#00c",
      "cm-header-universal": "#a0a",
      "cm-quote-universal": "#090",
      "cm-hr-universal": "#999",
      "cm-link-universal": "#00c",
      "sh-comment-universal": "#008200",
      "sh-string-universal": "#0000ff",
      "sh-keyword-universal": "#006699",
      "sh-preprocessor-universal": "#808080",
      "sh-variable-universal": "#aa7700",
      "sh-value-universal": "#009900",
      "sh-functions-universal": "#ff1493",
      "sh-constants-universal": "#0066cc",
      "sh-color1-universal": "#808080",
      "sh-color2-universal": "#ff1493",
      "sh-color3-universal": "#ff0000",
      "sh-highlighted-bg-universal": "#e0e0e0",
      "sh-gutter-theme-universal": "#6ce26c",
      "java-highlighted-bg-universal": "#c3defe",
      "java-gutter-theme-universal": "#d4d0c8",
      "java-xml-keyword-universal": "#3f7f7f",
      "java-xml-color1-universal": "#7f007f",
      "java-xml-string-universal": "#2a00ff",
      "java-comments-universal": "#3f5fbf",
      "java-string-universal": "#2a00ff",
      "java-keyword-universal": "#7f0055",
      "java-preprocessor-universal": "#646464",
      "java-variable-universal": "#aa7700",
      "java-value-universal": "#009900",
      "java-functions-universal": "#ff1493",
      "java-constants-universal": "#0066cc",
      "java-plain-universal": "#000000",
      "cb-line-color-universal": "#555555",
      "cb-line-border-universal": "#dddddd",
      "cb-plain-universal": "#2b7068",
      "cb-functions-universal": "#007bb3",
      "cb-selector-universal": "#800040",
      "cb-nbt-universal": "#666010",
      "cb-tools-bg-universal": "#eeeeee",
      "cb-tools-color-universal": "#333333",
    };
    const convertCodemirrorNightColor = (color: string) => {
      if (color === "#646464") return "#e5c07b";
      if (color === "#7f0055") return "#569cd6";
      if (color === "#2a00ff") return "#ce9178";
      if (color === "#3f5fbf") return "#608b4e";
      if (color === "#aa7700" || color === "#ff1493" || color === "#000000") return "#abb2bf";
      if (color === "#009900") return "#b5cea8";
      if (color === "#0066cc") return "#c678dd";
      if (color === "#555555") return "#888888";
      if (color === "#dddddd") return "#343434";
      if (color === "#2b7068") return "#54b7aa";
      if (color === "#007bb3") return "#40c4ff";
      if (color === "#800040") return "#ff80c0";
      if (color === "#666010") return "#efe89a";
      if (color === "#eeeeee") return "#050505";
      if (color === "#333333") return "#ffffff";
      if (color === "#008200") return "#608b4e";
      if (color === "#0000ff") return "#ce9178";
      if (color === "#006699") return "#569cd6";
      if (color === "#808080") return "#abb2bf";
      if (color === "#ff0000") return "#f44747";
      const brightness = Utils.colorToHSL(color).l;
      return Utils.setColorBrightness(color, 100 - brightness);
    };
    const codemirrorPaletteCss = this.applyPaletteModifier(codemirrorPalette, []);
    const codemirrorPaletteNightCss = this.applyPaletteModifier(
      Object.fromEntries(
        Object.entries(codemirrorPalette).map(([name, color]) => [
          name,
          convertCodemirrorNightColor(color),
        ]),
      ),
      [],
    );

    const highlightPalette: Palette = {
      "highlight-gold": "#fd0",
      "highlight-aqua": "#8fd",
      "highlight-pink": "#fcc",
      "highlight-greenyellow": "#bf3",
    };
    const highlightPaletteCss = this.applyPaletteModifier(highlightPalette, [
      paletteTransparentStep,
    ]);

    const backgroundAlphaRaw = configs.getSettingsRef("backgroundAlpha", 204);
    const textShadowAlphaRaw = configs.getSettingsRef("textShadowAlpha", 64);
    const backgroundAlpha = computed(
      () => Utils.clamp(Number(backgroundAlphaRaw.value), 128, 255) / 0xff,
    );
    const textShadowAlpha = computed(
      () => Utils.clamp(Number(textShadowAlphaRaw.value), 0, 255) / 0xff,
    );
    /** 杂色表（亮色）：除「背景透明」外都是固定色板，故只有透明度两个变量在下方按设置叠加 */
    const otherPaletteBase: Palette = {
      "text-shadow": "#FFF0",
      "text-shadow-strong": "#8884",
      "box-shadow": "#8884",
      "pre-ins": "#406619",
      "pre-del": "#b30000",
      "code-text": "#c7254e",
      "code-background": "#f9f2f4",
      "text-success": "#28a745",
      "text-danger": "#dc3545",
      "text-warning": "#8a6d3b",
      "text-info": "#31708f",
      "text-primary": "#31708f",
      badges: "#fff8",
      button: "#6c757d",
      link: "#06c",
      "link-visited": "#551a8b",
      "link-foot": "#008000",
      "channel-1": "#334bdb",
      "channel-2": "#904623",
      "copyright-title": "#3b566e",
      "copyright-text": "#6f8ba4",
      "alert-primary-1": "#004085",
      "alert-primary-2": "#cce5ff",
      "alert-primary-3": "#b8daff",
      "alert-warning-1": "#856404",
      "alert-warning-2": "#fff3cd",
      "alert-warning-3": "#ffeeba",
      "alert-danger-1": "#721c24",
      "alert-danger-2": "#f8d7da",
      "alert-danger-3": "#f5c6cb",
      "verifyframe-error": "#933",
      "verifyframe-warning": "#7c4916",
      "verifyframe-info": "#666",
      "version-alpha-1": "#f55",
      "version-alpha-2": "#faa8",
      "version-beta-1": "#55f",
      "version-beta-2": "#aaf8",
      "platform-forge": "#5b6197",
      "platform-fabric": "#8a7b71",
      "platform-neoforge": "#dc895c",
      "platform-quilt": "#8b61d4",
      "platform-liteloader": "#4c90de",
      "platform-nilloader": "#dd5088",
      "platform-javaagent": "#111827",
      uknowtoomuch: "#000",
      "uknowtoomuch-hover": "#fff",
      "classstatus-1": "#2cbe4e",
      "classstatus-2": "#cb6431",
      "classstatus-3": "#cb2431",
      "classstatus-4": "#adadad",
      "classstatus-5": "#3675e9",
      "classstatus-6": "#303030",
    };
    const otherPaletteBaseCss = computed(() =>
      this.applyPaletteModifier(
        {
          ...otherPaletteBase,
          "background-transparent": Utils.setColorAlpha(
            basePalette.background,
            backgroundAlpha.value,
          ),
          // 行悬停高亮档（待审列表 tr:hover 引用）：半档透明度。引用方此前指向从未
          // 生成过的 --mcmodder-color-background-transparent1，高亮恒空操作（审计 B13）
          "background-transparent1": Utils.setColorAlpha(
            basePalette.background,
            backgroundAlpha.value * 0.5,
          ),
        },
        [],
      ),
    );
    /** 杂色表（夜间）：除「背景透明」「文字阴影」外都是固定色板 */
    const otherPaletteNight: Palette = {
      "text-shadow-strong": "#0004",
      "box-shadow": "#0008",
      "pre-ins": "#beff7b",
      "pre-del": "#ff7b7b",
      "code-text": "#f68",
      "code-background": "#423",
      "text-success": "#4c4",
      "text-danger": "#faa",
      "text-warning": "#fa5",
      "text-info": "#4be",
      "text-primary": "#4be",
      badges: "#1118",
      button: "#9ab",
      link: "#6bf",
      "link-visited": "#96c",
      "link-foot": "#3a3",
      "channel-1": "#8af",
      "channel-2": "#fa8",
      "copyright-title": "#8cf",
      "copyright-text": "#8bd",
      "alert-primary-1": "#bdf",
      "alert-primary-2": "#036",
      "alert-primary-3": "#27d",
      "alert-warning-1": "#fdc",
      "alert-warning-2": "#430",
      "alert-warning-3": "#860",
      "alert-danger-1": "#fcc",
      "alert-danger-2": "#411",
      "alert-danger-3": "#822",
      "verifyframe-error": "#f55",
      "verifyframe-warning": "#da6",
      "verifyframe-info": "#aaa",
      "version-alpha-1": "#f99",
      "version-alpha-2": "#8558",
      "version-beta-1": "#99f",
      "version-beta-2": "#5588",
      uknowtoomuch: "#444",
      "uknowtoomuch-hover": "#ddd",
      "classstatus-1": "#183",
      "classstatus-2": "#852",
      "classstatus-3": "#822",
      "classstatus-4": "#666",
      "classstatus-5": "#258",
      "classstatus-6": "#333",
    };
    const otherPaletteNightCss = computed(() =>
      this.applyPaletteModifier(
        {
          ...otherPaletteNight,
          // 内容面（.class-text / .center-block / .item-list-table 等约 119 个容器共用的
          // 「面」原语）取 tier1 抬升面而非页底色：媒体密集页面上图文直接贴在最深底色上
          // 会产生强亮度断层（同时对比），让内容「坐在」稍亮的面上。
          // 目标是「有效面色」稳定落在 tier1（与 background-dark1 的 tier 换算一致）：
          // 该变量带 backgroundAlpha 透明度、叠在页底色上渲染，若直接用 tier1 色值，
          // alpha < 1 时会被页底色稀释（0.8 档实际只得 #1b1b1b），故按 alpha 反解出发光色。
          // 反解后「背景透明度」设置只控制底图/底色的透出程度，不再改变面色亮度。
          "background-transparent": StyleLoader.alphaBlendTo(
            Utils.adjustColorBrightness(nightPalette.background, 1.05),
            nightPalette.background,
            backgroundAlpha.value,
          ),
          // 行悬停高亮档：与日间侧同理取半档（引用方此前指向从未生成过的变量，审计 B13）
          "background-transparent1": StyleLoader.alphaBlendTo(
            Utils.adjustColorBrightness(nightPalette.background, 1.05),
            nightPalette.background,
            backgroundAlpha.value * 0.5,
          ),
          "text-shadow": Utils.setColorAlpha(nightPalette.background, textShadowAlpha.value),
        },
        [],
      ),
    );

    // 背景图池优先：池为空时回落到旧版手填 URL（Lite 无内置默认图，回落 none）。
    // 两条失效通道都收敛到 BackgroundPool.reload → 订阅回调：
    // 跨标签页（GM 监听）与同页（设置面板增删图直接调 reload）。
    const poolVersion = ref(0);
    BackgroundPool.subscribe(() => {
      poolVersion.value += 1;
    });
    GM_addValueChangeListener("mcmodderBackgroundPool", () => {
      BackgroundPool.reload();
    });
    /** data URL 含 base64 的 `+/=`，外链可能含括号/空格/引号：统一加引号并转义 */
    const toCssUrl = (value: string | null) => {
      if (value === null || value === "" || value === "none") return "none";
      const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      return `url("${escaped}") fixed`;
    };
    const backgroundCss = computed(() => {
      void poolVersion.value;
      return {
        day: `--mcmodder-image-background: ${toCssUrl(BackgroundPool.resolve("day", configs))};`,
        night: `--mcmodder-image-background: ${toCssUrl(BackgroundPool.resolve("night", configs))};`,
      };
    });

    // L1 语义令牌（Matrix / quiet 角色别名）：底层 --mcmodder-color-* 已按 :root / :root.dark
    // 自动切换；日间与夜间采用不对称表面阶梯（日间贴近原站白底、夜间拉大嵌套明度差）。
    const quietSemanticTokensCss = `
      --mcmodder-quiet-surface: var(--mcmodder-color-background-transparent);
      --mcmodder-quiet-surface-sunken: color-mix(in srgb, var(--mcmodder-color-text) 4%, transparent);
      --mcmodder-quiet-line: color-mix(in srgb, var(--mcmodder-color-text) 10%, transparent);
      --mcmodder-quiet-text-secondary: var(--mcmodder-color-text-dark2);
      --mcmodder-quiet-state: var(--mcmodder-color-primary-dark2);
      --mcmodder-quiet-focus: var(--mcmodder-color-text);
      --mcmodder-matrix-surface-row: transparent;
      --mcmodder-matrix-surface-head: color-mix(in srgb, var(--mcmodder-color-text) 3.5%, transparent);
      --mcmodder-matrix-surface-hover: color-mix(in srgb, var(--mcmodder-color-text) 5%, transparent);
      --mcmodder-matrix-line-muted: color-mix(in srgb, var(--mcmodder-color-text) 8%, transparent);
      --mcmodder-matrix-radius-sm: 0px;
      --mcmodder-matrix-radius-md: 0px;
      --mcmodder-matrix-radius-lg: 0px;
    `;
    const quietNightTokensCss = `
      --mcmodder-quiet-surface-sunken: color-mix(in srgb, var(--mcmodder-color-text) 6%, transparent);
      --mcmodder-quiet-line: color-mix(in srgb, var(--mcmodder-color-text) 9%, transparent);
      --mcmodder-matrix-surface-row: color-mix(in srgb, var(--mcmodder-color-text) 2.5%, transparent);
      --mcmodder-matrix-surface-head: color-mix(in srgb, var(--mcmodder-color-text) 6%, transparent);
      --mcmodder-matrix-surface-hover: color-mix(in srgb, var(--mcmodder-color-text) 5.5%, transparent);
      --mcmodder-matrix-line-muted: color-mix(in srgb, var(--mcmodder-color-text) 8%, transparent);
    `;

    const css = computed(() => ({
      themeColor: `
      :root {
        ${basePaletteBackgroundCss}
        ${basePaletteTextCss}
        ${themePaletteBaseCss.value}
        ${highlightPaletteCss}
        ${codemirrorPaletteCss}
        ${otherPaletteBaseCss.value}
        ${backgroundCss.value.day}
        ${quietSemanticTokensCss}
        --mcmodder-asset-addarea: url("${addAreaSprite}");
      }
      :root.dark {
        ${nightPaletteBackgroundCss}
        ${nightPaletteTextCss}
        ${themePaletteNightCss.value}
        ${codemirrorPaletteNightCss}
        ${otherPaletteNightCss.value}
        ${backgroundCss.value.night}
        ${quietNightTokensCss}
      }`,
      // Phase 2 域拆分：base 桶文件按判决书拼接序组装（N-night 在后 =
      // 夜间规则以 html.dark 特异性胜出为主，置后是保守方向；计算样式
      // A/B 差分与 16 页像素对照双验）。规则逐字节迁移，multiset 记账
      // PASS（e2e phase2/split-base.cjs）。
      base: baseCss + baseNightCss + baseLiteCss + baseFeaturesCss + baseSharedCss,
      mcmodderUIBase: mcmodderUIBaseCss,
      mcmodderUIDecor: mcmodderUIDecorCss,
      tableThemeColor: tableThemeColorCss,
      tableLeftAlign: tableLeftAlignCss,
      splitScreenOnVerify: splitScreenOnVerifyCss,
      pinnedModsCss: pinnedModsCss,
      codemirrorCss: codemirrorCss,
      // 末尾追加：减弱动效规则需要压过同选择器的静态样式
      reducedMotion: reducedMotionCss,
    }));

    const htmlNode = $("html");

    // 这两个开关只给 <html> 加/去标记类，不必重建样式表；改成响应式后与其它
    // 主题类设置一致，改完即时生效
    const disableGradient = configs.getSettingsRef("disableGradient", false);
    watch(
      () => !!disableGradient.value,
      (on) => htmlNode.toggleClass("mcmodder-config-disable-gradient", on),
      { immediate: true },
    );
    const dimCoverAtNight = configs.getSettingsRef("dimCoverAtNight", false);
    watch(
      () => !!dimCoverAtNight.value,
      (on) => htmlNode.toggleClass("mcmodder-config-dim-cover", on),
      { immediate: true },
    );
    const hideFooter = configs.getSettingsRef("hideFooter", false);
    watch(
      () => !!hideFooter.value,
      (on) => htmlNode.toggleClass("mcmodder-hide-footer", on),
      { immediate: true },
    );

    /** 按当前设置拼接要注入的样式表：静态 CSS + 由设置派生的调色板 */
    const enabledStyles = computed(() => {
      const styles = css.value;
      const result = [styles.themeColor, styles.base];
      // 地基层常驻（Lite 自有 UI / 自有控件原语 / 夜间主题 / 承重几何 / A-fix）
      result.push(styles.mcmodderUIBase);
      // 表格主题色置于皮肤层之前，使 Matrix 无框表格（mcmodderUIDecor）自然胜出、无需 !important
      if (configs.getSettings("tableThemeColor")) {
        result.push(styles.tableThemeColor);
      }
      // 「界面皮肤」开关（默认开）：装饰层由本开关门控；地基层（功能件/夜间主题/
      // 承重几何）常驻——关闭后只停装饰，站点排版回落到 A-only 安静形态
      // （2026-12-10 拆层定案；A/D 两文件见 mcmodderUIBase/UIDecor.css）
      if (configs.getSettings("mcmodderUISkin")) {
        result.push(styles.mcmodderUIDecor);
      }
      if (configs.getSettings("tableLeftAlign")) {
        result.push(styles.tableLeftAlign);
      }
      // 只在分屏真正可用时注入：移动端 JS 不会挂分屏（enableSplit=false），
      // 这条 CSS 却会隐藏站点原生审核窗，形成「样式生效、功能没挂」的半残状态
      if (configs.getSettings("splitScreenOnVerify") && !Utils.isMobileClient()) {
        result.push(styles.splitScreenOnVerify);
      }
      // 置顶模组工作台：规则挂在 run() 添加的 html 标记类下，这里只决定是否注入
      if (configs.getSettings("pinnedMods")) {
        result.push(styles.pinnedModsCss);
      }
      result.push(styles.codemirrorCss);
      result.push(styles.reducedMotion);
      return result;
    });

    // 重注入：主题色 / 背景透明度 / 背景图 / 圆角这类纯 CSS 变量的设置改完即时生效，
    // 不再要求刷新页面。两条实现约束：
    // 1) `mcmodderSettings` 是整键缓存，任意设置的写入都会让上面的 computed 重算，
    //    所以必须比较拼接结果，相等就完全不动 DOM——否则改一个无关开关也会重建
    //    约 190 KB 的样式表并触发全页重算；
    // 2) 就地改写已有 <style> 的文本，而不是 remove + 重新 append：后者会把样式表挪到
    //    <head> 末尾，改变它与其它注入样式（Vue 组件 CSS 等）的文档顺序，
    //    等特异性规则可能因此翻转。
    const STYLE_ID = "mcmodder-style-global";
    let appliedCss = "";
    watch(
      () => enabledStyles.value.join(""),
      (nextCss) => {
        if (nextCss === appliedCss) return;
        appliedCss = nextCss;
        parent.css = nextCss;
        const styleNode = document.getElementById(STYLE_ID);
        if (styleNode) styleNode.textContent = nextCss;
        else {
          Utils.addStyle(nextCss, STYLE_ID);
          // 确保 Vue 组件 / CodeMirror CSS（style[data-mcmodder-vue-css]）始终紧随
          // #mcmodder-style-global 之后，使组件规则在同特异性下不被底座 CSS 反压
          const inserted = document.getElementById(STYLE_ID);
          const vueStyles = document.querySelectorAll("style[data-mcmodder-vue-css]");
          if (inserted && vueStyles.length > 0) {
            inserted.after(...Array.from(vueStyles));
          }
        }
      },
      { immediate: true },
    );

    // 圆角只有一个变量，直接改 <html> 上的自定义属性，比重建样式表便宜得多
    const radiusRatio = configs.getSettingsRef("radiusRatio", 1);
    watch(
      () => radiusRatio.value ?? 1,
      (value) => {
        document.documentElement.style.setProperty("--mcmodder-ratio-radius", String(value));
      },
      { immediate: true },
    );

    parent.updateNightMode();
    Utils.fadeOutSplash(document.getElementById("mcmodder-splash-screen"));
  }
}
