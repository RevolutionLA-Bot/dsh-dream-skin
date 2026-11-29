# DSH 0.2.3-alpha.3 隔离适配验证（2026-11-29）

本文件记录一次真实、可复核的预发布适配，不把 peer 窗口判定当作运行时证明。
隔离目录位于维护机临时目录，未修改正式 web / desktop profile。

## 环境与读取器

- `@deepseek-ai/dsh@0.2.3-alpha.3`：npm 官方 tarball，隔离安装 749 个依赖包。
- 宿主要求 Node `^24.22.3 || >=26.13.1`；启动使用系统 Node v24.19.0，不使用 WorkBuddy 的 Node 22。
- 主题调色板从 `design_platform_css_default` 移入 `"src/styles/design-platform.css": {text: context => `…`}`；`host-colour-tokens` 两代都读，未知形态与空调色板均抛错。
- 模块 CSS 同样进入资源表；`wash-cascade` 新增按 `text: context =>` 边界的读取器，拒绝插值与未终止模板。rc.5 回归未变。

## 静态与计算样式读数

- 临时 census：378 个代码包 / 1726 文件 / 3140 token；forward colour gap 仍为 34。与 rc.5 的 337 / 1526 / 3055 差异是宿主依赖树和文案变化，不把整份 alpha census 覆盖到稳定版冻结基线。
- `host.sidefoot`：9/9，0 skip。
- `wash-cascade`：真实 Chromium 全绿，corner / fade / side / frost / desktop / coexist 全组通过，聊天滚动 mask 保持宿主值。
- rc.5 同一组门复跑也通过。

## 真实 alpha Web 运行

使用独立 `DSH_HOME`、Node 24、宿主 web profile，把当前工作树以 link 加入
`dsh.profile.bundles` 后启动。页面 combo URL 中实际包含 `dsh-dream-skin/client.js`。

- 插件出现在“已安装插件”，开关为启用，皮肤已绘制。
- `window.__DSH_DREAM_SKIN_STATUS__.status = ready`；旧 `_fade` 退役面按既有记账报告，无未捕获异常。
- 设置 → 个性化皮肤：只有一个调色板图标；主题、玻璃、壁纸、导入导出全部控件渲染。
- 滚动容器 `.VOzbGW_options`：scrollTop 0 → 943（可滚动范围 943）。
- 选择“极光青”：状态变 `skin: aurora`，对话框保持打开。
- 切到“通用设置”再返回“个性化皮肤”：两侧均正常，未出现宿主剔除 slot 或页面卡死。

## 边界

- 这是 alpha.3 的一次 Windows / Chromium 实测，不承诺未来 alpha 自动兼容；宿主出新版仍须重测。
- 未验证 alpha 的 macOS 与桌面壳，也未把正式 profile 升到 alpha。
- 自动化探索阶段曾混用两套浏览器造成设置状态误判；最终结论只采用单实例 CDP 完整流程的读数。
