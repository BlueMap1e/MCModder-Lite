/**
 * 离线 XSS 安全回归测试（零网络，不依赖 mcmod.cn 在线状态，永不 403 跳过）。
 *
 * 做法：用 Playwright `page.route` 为目标 URL（rank / item / class / json）返回
 * 与真实站点结构一致的最小 HTML 骨架与本地 `jquery`（devDependencies），在注入
 * `dist/mcmodder-lite.user.js` 前把用户可控字段替换为恶意 XSS payload，断言
 * payload 未执行（`window.__xss === 0`）、未生成危险标签/属性，且以纯文本显示。
 *
 * 与线上探针的分工：本脚本专门守住「脚本自身清洗逻辑不引入 XSS 漏洞」；
 * 站点是否改版导致选择器失效，由周一 CI 哨兵（`smoke-public`）与本地
 * `mcmodder-e2e` 真站探针共同盯守。
 * 管理后台的「相关链接 / 资料类型」两类 sink 仍按 `docs/release-checklist.md` 手工复核。
 *
 * 用法：`npm run build && node scripts/security-smoke.mjs`
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(fileURLToPath(new URL("../package.json", import.meta.url)));
const { chromium } = require("playwright");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const DIST = path.join(ROOT, "dist", "mcmodder-lite.user.js");
const JQUERY_PATH = require.resolve("jquery/dist/jquery.min.js");
const JQUERY_SOURCE = readFileSync(JQUERY_PATH, "utf8");

const PAYLOAD = '<img src=x onerror="window.__xss=1">';
/** 导入 JSON 的矿词名：引号若能逃出 href 属性，就会挂上 onmouseover */
const EVIL_OREDICT = 'x" onmouseover="window.__xss=1" x="';

function readBundle() {
  const bundle = readFileSync(DIST, "utf8");
  const requires = [...bundle.matchAll(/^\/\/ @require\s+(\S+)/gm)].map((m) => m[1]);
  return { bundle, requires };
}

/** 模拟站点运行时全局依赖（jQuery 3.x + tooltip / webuiPopover 插件） */
const HOST_PLUGINS_JS = `
window.jQuery.fn.tooltip = function () { return this; };
window.jQuery.fn.webuiPopover = function (opts) {
  const content = opts && typeof opts === "object" ? opts.content : "";
  return this.each(function () {
    const el = this;
    if (el.__mcmodderPopoverBound) return;
    el.__mcmodderPopoverBound = true;
    el.addEventListener("click", function () {
      document.querySelectorAll(".webui-popover").forEach((n) => n.remove());
      const box = document.createElement("div");
      box.className = "webui-popover";
      const body = document.createElement("div");
      body.className = "webui-popover-content";
      // 真实 webuiPopover 插件会把 opts.content 作为 HTML 插入页面；
      // 若业务侧未清洗，此处会立即触发 XSS 执行并暴露给断言。
      window.jQuery(body).html(content || "");
      box.appendChild(body);
      document.body.appendChild(box);
    });
  });
};
`;

/** 最小离线站点骨架：保留各场景 Init 依赖的原生选择器 */
const FIXTURES = {
  "https://www.mcmod.cn/rank.html": `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>贡献榜 - MC百科|最大的Minecraft中文MOD百科</title>
  <script src="/__fixture__/jquery.min.js"></script>
  <script src="/__fixture__/host-plugins.js"></script>
</head>
<body>
  <div class="common-nav"><span class="item">贡献榜</span></div>
  <div class="center">
    <div class="rank-search-area"><span class="badge-secondary">近30天</span></div>
    <div class="rank-list-frame">
      <div class="rank-list-block">
        <ul>
          <li data-content="1200 字节 (约600个汉字)">
            <a class="name" href="https://center.mcmod.cn/12345/">正常用户</a>
            <span class="score">25.0%</span>
          </li>
          <li data-content="800 字节 (约400个汉字)">
            <a class="name" href="https://center.mcmod.cn/67890/">对照用户</a>
            <span class="score">16.5%</span>
          </li>
        </ul>
      </div>
      <div class="rank-list-block">
        <ul>
          <li data-content="10 次">
            <a class="name" href="https://center.mcmod.cn/12345/">正常用户</a>
            <span class="score">50.0%</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</body>
</html>`,

  "https://www.mcmod.cn/item/1.html": `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="keywords" content="测试物品,Test Item">
  <title>测试物品 (Test Item) - MC百科|最大的Minecraft中文MOD百科</title>
  <script src="/__fixture__/jquery.min.js"></script>
  <script src="/__fixture__/host-plugins.js"></script>
</head>
<body>
  <div class="common-nav"><span class="item">测试物品</span></div>
  <div class="common-center">
    <div class="right">
      <div class="item-text">
        <span class="name"><h5>测试物品 (Test Item)</h5></span>
        <div class="item-dict">矿物词典: forge:ores (10)</div>
        <div class="item-data"></div>
      </div>
    </div>
  </div>
</body>
</html>`,

  "https://www.mcmod.cn/class/1.html": `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>测试模组 (Test Mod) - MC百科|最大的Minecraft中文MOD百科</title>
  <script src="/__fixture__/jquery.min.js"></script>
  <script src="/__fixture__/host-plugins.js"></script>
</head>
<body>
  <div class="common-nav"><span class="item">测试模组</span></div>
  <div class="common-center">
    <div class="row">
      <div class="col-lg-12 right">
        <div class="class-text">
          <div class="class-text-top">
            <div class="class-title">
              <h3>测试模组</h3>
              <h4>Test Mod</h4>
              <span class="short-name">[TM]</span>
            </div>
          </div>
          <div class="class-info">
            <div class="class-info-left">
              <div class="col-lg-12">基础信息</div>
              <ul>
                <li class="common-link-frame"><ul></ul></li>
              </ul>
            </div>
            <div class="class-info-right"></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`,

  "https://www.mcmod.cn/json": `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>404 - MC百科|最大的Minecraft中文MOD百科</title>
  <script src="/__fixture__/jquery.min.js"></script>
  <script src="/__fixture__/host-plugins.js"></script>
</head>
<body>
  <div class="common-nav"><span class="item">404</span></div>
  <div class="center"></div>
</body>
</html>`,

  "https://www.mcmod.cn/item/edit/1.html": `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>编辑资料 - MC百科|最大的Minecraft中文MOD百科</title>
  <script src="/__fixture__/jquery.min.js"></script>
  <script src="/__fixture__/host-plugins.js"></script>
</head>
<body>
  <div class="common-nav"><span class="item">编辑资料</span></div>
  <div class="left"><div class="text">快速链接 Alt + X / Alt + Z，提交 Ctrl + Enter</div></div>
  <div id="edit-page-1">
    <ul class="tab-ul"><hr><hr><hr><hr><hr><hr></ul>
    <input id="icon-32x" value="">
    <input id="icon-128x" value="">
  </div>
  <div id="editor-frame">
    <div class="edit-tools"></div>
    <div id="editor-ueeditor"><div id="edui1" class="edui-editor">
      <div id="edui1_toolbarbox" class="edui-toolbar"></div>
      <div id="edui1_iframeholder"><iframe id="ueditor_0"></iframe></div>
    </div></div>
  </div>
</body>
</html>`,
};

function gmShim({ settings, extraStore = {} }) {
  const store = { mcmodderSettings: JSON.stringify(settings), ...extraStore };
  Object.assign(window, {
    GM_info: { script: { name: "MCModder-Lite", version: "security-smoke" } },
    GM_getValue: (k, d) => (k in store ? store[k] : d),
    GM_setValue: (k, v) => {
      store[k] = v;
    },
    GM_deleteValue: (k) => {
      delete store[k];
    },
    GM_addValueChangeListener: () => 0,
    GM_removeValueChangeListener: () => {},
    GM_registerMenuCommand: () => 0,
    GM_unregisterMenuCommand: () => {},
    GM_openInTab: (u) => window.open(u, "_blank"),
    GM_xmlhttpRequest: (o) => {
      o.onerror?.(new Error("offline security-smoke blocked network request"));
      return { abort() {} };
    },
    GM_cookie: {
      list: (o, cb) => cb([], null),
      set: (o, cb) => cb(null),
      delete: (o, cb) => cb(null),
    },
    unsafeWindow: window,
  });
}

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${detail ?? ""}`);
};

/** 打开离线夹具页并注入构建产物；`prepare` 在注入前修改 DOM（模拟恶意输入）。
 * `options.settings`：注入到 GM 垫片的设置覆盖（测「非默认值才生效的分支」必须显式传）。 */
async function runScenario(
  name,
  url,
  prepare,
  assert,
  { waitFor = ".rank-list-block li a.name", settings = {}, extraStore = {} } = {},
) {
  const html = FIXTURES[url];
  if (!html) throw new Error(`未配置离线夹具：${url}`);
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      bypassCSP: true,
      viewport: { width: 1280, height: 900 },
    });
    await context.addInitScript(gmShim, {
      settings: { advancedRanklist: true, ...settings },
      extraStore,
    });
    const page = await context.newPage();
    await page.route("**/*", (route) => {
      const reqUrl = route.request().url();
      if (reqUrl === url) {
        return route.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: html,
        });
      }
      if (reqUrl === "https://www.mcmod.cn/__fixture__/jquery.min.js") {
        return route.fulfill({
          status: 200,
          contentType: "application/javascript; charset=utf-8",
          body: JQUERY_SOURCE,
        });
      }
      if (reqUrl === "https://www.mcmod.cn/__fixture__/host-plugins.js") {
        return route.fulfill({
          status: 200,
          contentType: "application/javascript; charset=utf-8",
          body: HOST_PLUGINS_JS,
        });
      }
      return route.abort();
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForFunction(() => typeof window.jQuery !== "undefined", null, {
      timeout: 5000,
    });
    await page.waitForSelector(waitFor, { timeout: 5000 });
    await prepare(page);
    const { bundle, requires } = readBundle();
    if (requires.length > 0) {
      throw new Error(`违反 T0-6：dist 中出现 @require: ${requires.join(", ")}`);
    }
    await page.addScriptTag({ content: bundle });
    await page.waitForTimeout(500);
    await assert(page, errors);
    check(`${name}：无未捕获异常`, errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  } catch (error) {
    check(`${name}：执行`, false, String(error).slice(0, 240));
  } finally {
    await browser.close();
  }
}

/* 1. 昵称里的 HTML 只能以纯文本出现，不能生成标签 */
await runScenario(
  "贡献榜：昵称 HTML 注入",
  "https://www.mcmod.cn/rank.html",
  async (page) => {
    await page.evaluate((payload) => {
      window.__xss = 0;
      const link = document.querySelector(".rank-list-block li a.name");
      if (link) link.textContent = payload;
    }, PAYLOAD);
  },
  async (page) => {
    const state = await page.evaluate(() => ({
      xss: window.__xss,
      text: document.querySelector(".mcmodder-ranklist-container a.me")?.textContent ?? "",
      hasPayloadElement: !!document.querySelector(".mcmodder-ranklist-container img[onerror]"),
    }));
    check("贡献榜：payload 未执行", state.xss === 0, JSON.stringify(state));
    check(
      "贡献榜：payload 以纯文本显示",
      state.text.includes("<img"),
      state.text.trim().slice(0, 40),
    );
    check("贡献榜：未生成 img[onerror]", state.hasPayloadElement === false);
  },
);

/* 2. javascript: 链接不能出现在生成结果里 */
await runScenario(
  "贡献榜：javascript: 链接",
  "https://www.mcmod.cn/rank.html",
  async (page) => {
    await page.evaluate(() => {
      window.__xss = 0;
      const first = document.querySelector(".rank-list-block li a");
      if (first) first.setAttribute("href", "javascript:window.__xss=1");
    });
  },
  async (page) => {
    const href = await page.evaluate(
      () => document.querySelector(".mcmodder-ranklist-container a.me")?.getAttribute("href") ?? "",
    );
    check(
      "贡献榜：javascript: 被替换为安全值",
      !href.toLowerCase().startsWith("javascript:"),
      href,
    );
  },
);

/* 3. 资料页矿物词典：脚本把宿主文本取出重建为链接（取出 ⇒ 重灌），
      payload 必须以纯文本重建，不得生成元素或执行 */
await runScenario(
  "资料页：矿物词典注入",
  "https://www.mcmod.cn/item/1.html",
  async (page) => {
    await page.evaluate((payload) => {
      window.__xss = 0;
      // 追加成独立条目：条目分隔符就是「,\u00a0」（见 ItemPageInit 的重建逻辑）
      document
        .querySelector(".item-dict")
        ?.append(document.createTextNode(",\u00a0" + payload + " (probe)"));
    }, PAYLOAD);
  },
  async (page) => {
    const state = await page.evaluate(() => ({
      xss: window.__xss,
      text: document.querySelector(".item-dict")?.textContent ?? "",
      payloadImg: !!document.querySelector('.item-dict img[src="x"]'),
    }));
    // 重建是否真的执行了：重建后的块以我们自己的标记串开头，否则断言会空转变绿
    check(
      "资料页矿物词典：重建已执行",
      state.text.startsWith("[矿物词典/物品标签]"),
      state.text.slice(0, 60),
    );
    check("资料页矿物词典：payload 未执行", state.xss === 0, `xss=${state.xss}`);
    check(
      "资料页矿物词典：payload 以纯文本显示",
      state.text.includes("<img"),
      state.text.slice(-90),
    );
    check("资料页矿物词典：未生成 img[onerror]", !state.payloadImg);
  },
  { waitFor: ".item-dict" },
);

/* 4. 类目页站外链接弹层：从宿主 HTML 串里抠出的 URL 落进 href 前必须过滤。
      该分支只在「模组页双栏排版」开启（classDataTypesetting: true）时运行。 */
await runScenario(
  "类目页：站外链接弹层注入",
  "https://www.mcmod.cn/class/1.html",
  async (page) => {
    await page.evaluate(() => {
      window.__xss = 0;
      // 脚本读取「anchor(href=void(0)+id) 的下一个兄弟元素的 html()」，从中抠
      // <strong> 文本与 href=\" 转义串。script 元素经 innerHTML 插入不会执行，
      // 但其文本序列化不转义——是复现站点 href=\" 形态的唯一通道。
      const mk = (id, strongText, jsUrl) => {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.setAttribute("href", "javascript:void(0);");
        a.id = id;
        const sib = document.createElement("span");
        sib.innerHTML =
          "<strong></strong>" +
          `<script>var _probe_${id}="<a href=\\"${jsUrl}\\">前往链接</a>";</script>`;
        sib.querySelector("strong").textContent = strongText;
        const target = document.createElement("span");
        target.id = id;
        target.textContent = "probe";
        li.append(a, sib, target);
        return li;
      };
      const frame = document.createElement("div");
      frame.className = "common-link-frame";
      frame.append(
        mk("mcmodder-probe-xss", '<img src=x onerror="window.__xss=1">', "javascript:window.__xss=2"),
        // 安全对照组：证明分支端到端跑通、只有恶意条目被过滤（防断言空转变绿）
        mk("mcmodder-probe-safe", "安全链接", "https://example.com/page?x=1"),
      );
      // 分支以 .first() 判定：合成 frame 必须排在站点自有 frame 之前（同一父容器内前置）
      document.querySelector(".common-link-frame")?.parentElement.prepend(frame);
    });
  },
  async (page) => {
    // 弹层 trigger 为 click。实测 cpta = 克隆列里 .find("#id") 的首个命中（即
    // anchor 本身），所以同名 id 的元素全部点一遍，绑定了的那个自然会响应
    await page.evaluate(() => {
      document.querySelectorAll("#mcmodder-probe-safe, #mcmodder-probe-xss").forEach((el) => {
        el.click();
      });
    });
    await page.waitForTimeout(300);
    const state = await page.evaluate(() => ({
      xss: window.__xss,
      jsLink: !!document.querySelector('a[href="javascript:window.__xss=2"]'),
      safeLink:
        document.querySelector('a[href="https://example.com/page?x=1"]')?.getAttribute("href") ?? "",
    }));
    check("类目页站外链接：安全链接弹层正常生成", state.safeLink !== "", state.safeLink);
    check("类目页站外链接：javascript: 链接未生成", !state.jsLink);
    check("类目页站外链接：payload 未执行", state.xss === 0, `xss=${state.xss}`);
  },
  { waitFor: ".class-info-left", settings: { classDataTypesetting: true } },
);

/* 5. 导入 JSON 的矿词徽标：OredictList 里的引号不能逃出 href 属性。
 * 走真实用户路径（从本地导入 → 表格渲染），不种 GM 存储。 */
await runScenario(
  "JSON 管理：矿词徽标属性注入",
  "https://www.mcmod.cn/json",
  async (page) => {
    await page.evaluate(() => {
      window.__xss = 0;
    });
  },
  async (page) => {
    await page.waitForSelector("button.mcmodder-jf-btn", { timeout: 10000 });
    await page.setInputFiles('input[type="file"]', {
      name: "smoke-oredict.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({ id: 1, name: "smoke", OredictList: `[${EVIL_OREDICT}]` }) + "\n",
      ),
    });
    await page.waitForSelector(".mcmodder-jf-oredict", { timeout: 10000 });
    const state = await page.evaluate(() => {
      const anchor = document.querySelector(".mcmodder-jf-oredict");
      // 真注入时事件处理器已挂上，派发 mouseover 就会执行
      anchor?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      return {
        xss: window.__xss,
        attr: anchor?.getAttribute("onmouseover") ?? null,
        href: anchor?.getAttribute("href") ?? "",
        text: anchor?.textContent ?? "",
      };
    });
    check(
      "JSON 管理：矿词徽标未生成事件属性",
      state.attr === null,
      `onmouseover=${state.attr}`,
    );
    check("JSON 管理：payload 未执行", state.xss === 0, `xss=${state.xss}`);
    check(
      "JSON 管理：href 仍指向站内矿词页",
      state.href.startsWith("https://www.mcmod.cn/oredict/"),
      state.href.slice(0, 90),
    );
    check(
      "JSON 管理：payload 以字面量显示",
      state.text.includes("onmouseover="),
      state.text.slice(0, 70),
    );
  },
  { waitFor: "body" },
);

/** 为编辑页离线夹具注入最小宿主全局（`editor` / `swal` / `showAutoLinkList` 等） */
const prepareEditPageHost = async (page) => {
  await page.evaluate(() => {
    window.__xss = 0;
    window.editAutoSaveLoop = function () {};
    window.bindFastSubmit = function () {};
    window.common_msg = function () {};
    window.showAutoLinkList = function () {};
    window.PublicLangData = {
      close: "关闭",
      editor: { autolink: { title: "自动链接" } },
      warning: { inform: {} },
    };
    window.swal = Object.assign(function () {}, {
      fire(opts) {
        document.querySelectorAll(".swal2-container").forEach((n) => n.remove());
        const container = document.createElement("div");
        container.className = "swal2-container";
        const modal = document.createElement("div");
        modal.className = "swal2-modal";
        const content = document.createElement("div");
        content.className = "swal2-content";
        if (opts && typeof opts.html === "string") content.innerHTML = opts.html;
        modal.appendChild(content);
        container.appendChild(modal);
        document.body.appendChild(container);
        return new Promise(() => {});
      },
    });
    const iframe = document.getElementById("ueditor_0");
    window.editor = {
      iframe,
      window: iframe.contentWindow,
      document: iframe.contentDocument,
      ready(cb) {
        cb();
      },
      addListener() {},
      getContent() {
        return "";
      },
      setContent() {},
      selection: {
        getRange() {
          return {
            cloneContents() {
              return document.createDocumentFragment();
            },
          };
        },
      },
      _setup() {},
    };
  });
};

/* 6. 编辑页快捷键提示（GeneralEditInit -> Utils.keyToHTML）：
      即便 GM 存储中出现含 HTML payload 的 keybindFastLink.key，写入 innerHTML 前必须转义 */
await runScenario(
  "编辑页：keyToHTML 快捷键提示注入",
  "https://www.mcmod.cn/item/edit/1.html",
  prepareEditPageHost,
  async (page) => {
    const state = await page.evaluate(() => {
      const box = document.querySelector(".left .text");
      return {
        xss: window.__xss,
        kbdCount: box?.querySelectorAll("kbd").length ?? 0,
        hasPayloadImg: !!box?.querySelector("img[onerror]"),
        text: box?.textContent ?? "",
      };
    });
    check("编辑页 keyToHTML：快捷键 <kbd> 渲染已执行", state.kbdCount >= 2, `kbd=${state.kbdCount}`);
    check("编辑页 keyToHTML：payload 未执行", state.xss === 0, `xss=${state.xss}`);
    check("编辑页 keyToHTML：未生成 img[onerror]", !state.hasPayloadImg);
    check(
      "编辑页 keyToHTML：payload 以纯文本显示",
      state.text.includes("<img"),
      state.text.slice(0, 80),
    );
  },
  {
    waitFor: ".left .text",
    settings: {
      keybindFastLink: { altKey: true, key: PAYLOAD },
    },
  },
);

/* 7. 自动链接物品类型图标（itemCustomTypeList -> ConfigRepository.getItemTypeHTML -> AutoLinkItemOption）：
      同时覆盖 classID===0（纯文本字形分支）与 classID!==0（FontAwesome 类名分支），
      确保绝不在 DOMPurify 之前触发 jQuery .html() 执行 XSS，同时合法图标仍正常渲染 */
await runScenario(
  "编辑页：itemCustomTypeList / getItemTypeHTML 注入",
  "https://www.mcmod.cn/item/edit/1.html",
  prepareEditPageHost,
  async (page) => {
    await page.waitForSelector(".mcmodder-option-bar", { timeout: 10000 });
    await page.evaluate(() => {
      window.showAutoLinkList();
    });
    await page.waitForSelector('.edit-autolink-search input[name="key"]', { timeout: 10000 });
    await page.fill('.edit-autolink-search input[name="key"]', "烟测物品");
    await page.click('.edit-autolink-search button[type="submit"]');
    await page.waitForFunction(
      () => document.querySelectorAll(".edit-autolink-list .item-type").length === 3,
      null,
      { timeout: 10000 },
    );
    const state = await page.evaluate(() => {
      const list = document.querySelector(".edit-autolink-list");
      const types = Array.from(list?.querySelectorAll(".item-type") ?? []);
      return {
        xss: window.__xss,
        count: types.length,
        hasPayloadImg: !!list?.querySelector("img[onerror]"),
        hasSafeFaStar: !!list?.querySelector(".item-type i.fa.fa-star"),
        hasEscapedText: types.some((el) => (el.textContent ?? "").includes("<img")),
      };
    });
    check("自动链接 getItemTypeHTML：三条候选项均已渲染", state.count === 3, `count=${state.count}`);
    check("自动链接 getItemTypeHTML：payload 未执行", state.xss === 0, `xss=${state.xss}`);
    check("自动链接 getItemTypeHTML：未生成 img[onerror]", !state.hasPayloadImg);
    check("自动链接 getItemTypeHTML：合法自定义图标 fa-star 正常渲染", state.hasSafeFaStar);
    check(
      "自动链接 getItemTypeHTML：classID=0 恶意串仅作纯文本渲染",
      state.hasEscapedText,
    );
  },
  {
    waitFor: "#editor-frame",
    settings: {
      itemRepository: 0,
      autolinkSourceLocal: true,
      autolinkSourceOnline: false,
      itemCustomTypeList: [
        { classID: 0, typeID: 901, text: "恶意默认型", icon: PAYLOAD, color: "#1b9100" },
        {
          classID: 777,
          typeID: 902,
          text: "恶意自定义型",
          icon: '"><img src=x onerror="window.__xss=2">',
          color: "#c300ff",
        },
        { classID: 777, typeID: 903, text: "安全对照组", icon: "fa-star", color: "#ff6600" },
      ],
    },
    extraStore: {
      mcmodderJsonStorage: JSON.stringify({
        "smoke.json": [
          {
            id: 1001,
            classID: 0,
            itemType: 901,
            name: "烟测物品A",
            englishName: "SmokeA",
            smallIcon: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
          },
          {
            id: 1002,
            classID: 777,
            itemType: 902,
            name: "烟测物品B",
            englishName: "SmokeB",
            smallIcon: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
          },
          {
            id: 1003,
            classID: 777,
            itemType: 903,
            name: "烟测物品C",
            englishName: "SmokeC",
            smallIcon: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
          },
        ],
      }),
    },
  },
);

const failed = results.filter((r) => !r.ok);
console.log(`\n共 ${results.length} 项，失败 ${failed.length} 项`);
process.exitCode = failed.length ? 1 : 0;
