# MCModder-Lite

[![Build](https://github.com/BlueMap1e/MCModder-Lite/actions/workflows/build.yaml/badge.svg)](https://github.com/BlueMap1e/MCModder-Lite/actions/workflows/build.yaml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](./LICENSE)
[![Install](https://img.shields.io/badge/install-latest-brightgreen.svg)](https://github.com/BlueMap1e/MCModder-Lite/releases/latest/download/mcmodder-lite.user.js)

面向 [MC 百科](https://www.mcmod.cn) 日常编审的用户脚本：夜间模式、界面 QoL、编辑器与审核效率增强。基于 [Charcoal-Black/Mcmodder](https://github.com/Charcoal-Black/Mcmodder)（AGPL-3.0）精简后独立维护；想要功能更全的版本请用上游。

## 安装

1. 安装用户脚本管理器：[Tampermonkey（Chrome）](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo) 或 [Tampermonkey（Firefox）](https://addons.mozilla.org/firefox/addon/tampermonkey/)（Firefox 也可用 [Violentmonkey](https://addons.mozilla.org/en-US/firefox/addon/violentmonkey/)）。
2. 打开[一键安装链接](https://github.com/BlueMap1e/MCModder-Lite/releases/latest/download/mcmodder-lite.user.js)，在安装页点「安装」；点了没反应就去 [Releases](https://github.com/BlueMap1e/MCModder-Lite/releases/latest) 手动下载 `mcmodder-lite.user.js` 拖进管理器。
3. 打开任意百科页面即生效。设置入口：**个人中心 → 设置 → 脚本设置**。

更新走脚本头部的 `@updateURL`（GitHub Releases）；更新后界面没变先刷新页面。**不要和上游 Mcmodder 同时启用**：两者 namespace 不同、互不感知，会重复注入并互相覆盖样式。

## 功能

夜间模式（三态开关，主站与社群分域适配）、界面外观与主题、资料页与表格增强、编辑器（Markdown/HTML、差异对比）、审核效率（分屏、列表自动展开）、自动签到与广告屏蔽等，按页面分组放进设置面板，可逐项开关：常用项默认开，侵入性强的默认关。

数据只存在脚本管理器的本地存储，无账号、无云端同步、无遥测；所有代码随脚本打包，无运行时远程加载。完整功能与默认值以设置面板为准，版本变更见 [CHANGELOG.md](./CHANGELOG.md)。

后台与审核能力需要编辑员权限，无权限时相关页面不可达属正常；移动端只做基础兼容。

## 与上游

上游只读：定期审计 `upstream/dev` 增量，只移植有实际收益的修复，不合并分支。云端表态、GIF 编辑器、结构编辑器、数据看板、成就、GTCEu、娱乐彩蛋等模块已移除，默认不回归。

## 开发

TypeScript + Vue 3 + Vite（`vite-plugin-monkey` 打包为单文件用户脚本）。

```bash
npm install
npm run dev     # 开发服务器，装进脚本管理器即可热更新
npm run build   # 构建 -> dist/mcmodder-lite.user.js
npm run check   # 完整门禁（verify + 构建 + smoke）
```

代码约定、架构与改动落点见 [AGENTS.md](./AGENTS.md)。PR 请按主题拆分；涉及布局/样式的改动附前后截图。

## 反馈与许可

Bug 与建议请提 [issue](https://github.com/BlueMap1e/MCModder-Lite/issues)，附脚本版本、浏览器与复现步骤即可。许可：[AGPL-3.0](./LICENSE)，上游版权归 [Charcoal-Black](https://github.com/Charcoal-Black) 及贡献者。
