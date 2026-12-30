# MCModder-Lite

[![Build](https://github.com/BlueMap1e/MCModder-Lite/actions/workflows/build.yaml/badge.svg)](https://github.com/BlueMap1e/MCModder-Lite/actions/workflows/build.yaml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](./LICENSE)
[![Install](https://img.shields.io/badge/install-latest-brightgreen.svg)](https://github.com/BlueMap1e/MCModder-Lite/releases/latest/download/mcmodder-lite.user.js)

面向 [MC 百科](https://www.mcmod.cn) 日常浏览与编审的用户脚本。

基于 [Charcoal-Black/Mcmodder](https://github.com/Charcoal-Black/Mcmodder)（AGPL-3.0）硬分叉而来——保留核心浏览、编审与生产力工具，移除重型及娱乐向模块，并独立修改了外观与工作流。

> [!NOTE]
> 如果你需要完整、丰富的功能，推荐使用上游 [Mcmodder](https://github.com/Charcoal-Black/Mcmodder)。请勿同时启用两个脚本：两者独立维护且互相覆盖样式与 DOM。

## 与上游的差异

- **功能精简**：移除表态系统、GIF 编辑器、ECharts 数据面板、成就、GTCEu 专版工具、结构编辑器等模块，专注主站、社群与实用工具的日常体验。
- **样式改造**：深度适配夜间模式，支持主题色预设/自定义与本地/外链背景图池。站点皮肤层可选。
- **重做的 JSON 导入工作区**：接管 `/json` 页面，支持从模组爬取整理并送入编辑页快速填充。
- **纯本地构建**：所有依赖在构建期打包进单文件脚本，无 `@require`、无运行时远程加载、无遥测，数据仅保存在脚本管理器的本地存储中。

## 画廊

主页夜间模式
<img width="1628" height="888" alt="图片" src="https://github.com/user-attachments/assets/cf9d05d2-5d38-4433-b5f7-14e84314c1ac" />

脚本设置
<img width="1314" height="897" alt="图片" src="https://github.com/user-attachments/assets/4e4c0678-b1ff-4b2a-92ce-88c6ceabd0fa" />

日志管理增强
<img width="1316" height="910" alt="图片" src="https://github.com/user-attachments/assets/107e07bd-f35f-4943-9237-6aca65ed4f6b" />

JSON管理
<img width="1315" height="883" alt="图片" src="https://github.com/user-attachments/assets/e2bf9b6d-32c7-4bd2-9a06-53ac3c775f6a" />



## 安装与使用

1. 安装用户脚本管理器：
   - Chrome / Edge：[Tampermonkey](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo)
   - Firefox：[Tampermonkey](https://addons.mozilla.org/firefox/addon/tampermonkey/) 或 [Violentmonkey](https://addons.mozilla.org/en-US/firefox/addon/violentmonkey/)
2. 点击[一键安装](https://github.com/BlueMap1e/MCModder-Lite/releases/latest/download/mcmodder-lite.user.js)并在管理器中确认；若无反应，可前往 [Releases](https://github.com/BlueMap1e/MCModder-Lite/releases/latest) 下载 `mcmodder-lite.user.js` 手动拖入安装。
3. 打开百科任意页面即可生效。设置入口：**个人中心 → 设置 → 脚本设置**。

脚本通过头部的 `@updateURL` 从 GitHub Releases 自动检查更新；更新后若页面样式未刷新，重新加载页面即可。

## 主要功能

所有功能均按页面与场景分组收入设置面板，默认开启常用项、关闭高侵入性选项，完整说明以设置面板为准（版本变更见 [CHANGELOG.md](./CHANGELOG.md)）：

- **外观与夜间模式**：覆盖主站、BBS 社群与实用工具的深色主题、主题色预设、背景图池与页面去噪。
- **浏览与资料页**：首页自定义（最近浏览 / 置顶模组）、表格样式与对齐优化、链接预览等。
- **编辑与编审**：Markdown / HTML 双向编辑、代码高亮、差异对比、JSON 导入工作区、审核分屏与列表增强等。
- **日常辅助**：自动签到、可选广告屏蔽等。

> 后台与审核类功能依赖百科编辑员权限，无权限时对应页面不可达属正常现象。脚本主要面向桌面端浏览器设计，移动端仅保留防误伤的基础兼容。

## 本地开发

使用 TypeScript + Vue 3 + Vite（`vite-plugin-monkey`）构建为单文件用户脚本：

```bash
npm install
npm run dev         # 启动开发服务器，装入管理器后支持热更新
npm run build       # 类型检查并构建 dist/mcmodder-lite.user.js
npm run test:logic  # 运行纯逻辑单元测试
npm run check       # 完整门禁（lint / 格式 / 循环依赖 / 构建 / smoke）
```

项目约定与架构说明见 [AGENTS.md](./AGENTS.md)。

## 反馈与许可

- 问题反馈与建议请提交 [Issue](https://github.com/BlueMap1e/MCModder-Lite/issues)，附上脚本版本、浏览器环境与复现步骤。
- 本项目基于 [AGPL-3.0](./LICENSE) 开源，上游版权归 [Charcoal-Black](https://github.com/Charcoal-Black) 及原项目贡献者所有。
