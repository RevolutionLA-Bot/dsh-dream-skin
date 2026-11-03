# HOL 验证后续 · 发布物料（Launch Kit）

> 来源邮件：`revolutionla/dsh-dream-skin is verified: your next steps`（HOL，2026-11-03）
> 插件已通过 owner 验证（Verified owner ✓）。本文件汇总「把插件推到更多开发者面前」所需的物料，
> 对应邮件里的 3 个步骤。Step 1 需本人登录 HOL owner hub 发布；Step 2 的徽章已合并进 README（见下）；
> Step 3 的博客短文见文末，复制提交即可。

---

## Step 1 · 发布落地页（Launch page）—— 需本人登录 HOL 操作

HOL owner hub：<https://hol.org/guard/plugins>（用 GitHub 登录后，在列表里找到 dsh-dream-skin → Publish）。

把下面的文案直接粘进对应字段即可。

**一行简介（One-liner）**
> DeepSeek Harness 的原生换肤插件：8 套主题、壁纸弥散光、克制强调色、可分享主题包——一条 `--dsw-*` token 生态内的优雅实现。

**短描述（Short description，≤ 280 字符）**
> 为 DeepSeek Harness 换上一张克制、清透、有质感的脸。原生换肤 · 背景壁纸 · 强调色 · 主题包，纯原生实现，不因 DSH 更新失效。

**分类（Category）**
> Developer Tools → Theming / Appearance

**标签（Tags）**
> `dsh` · `deepseek-harness` · `themes` · `skin` · `wallpaper` · `accent-color` · `token-theming` · `productivity`

**三大亮点（Highlights，3 条）**
1. 🎨 8 套原创主题（Mirage 幻梦系列），浅色 / 深色兼顾，每套自带专属弥散光背景。
2. 🖼️ 壁纸 + 弥散光 + 克制强调色，想要的样子自己捏，且随开随关、一键还原。
3. 🔒 纯原生、无注入、不改安装包——DSH 更新后皮肤照常生效（同类工具做不到）。

**信任信号（Trust signals，可勾选展示）**
- 已验证 owner（邮件已确认 ✓）
- 8 语言界面 + WCAG 对比度审计
- 计算样式门 + 漂移探针，回归当场翻红

---

## Step 2 · README 验证徽章（Verified badge）—— 已完成 ✅

徽章已加入 `README.md` 顶部 badges 区（紧跟 DSH Insights 健康徽章之后）：

```markdown
[![Verified on HOL](https://hol.org/registry/plugins/RevolutionLA%2Fdsh-dream-skin?metric=trust&style=for-the-badge)](https://hol.org/registry/plugins/RevolutionLA%2Fdsh-dream-skin)
```

> 注：HOL 邮件提到「我们也可以开 PR 加徽章，你合并」。若 HOL 侧后续自动开了重复 PR，
> 保留其一即可（两枚指向同一注册表页面，语义一致）。

---

## Step 3 · HOL 博客短文（Blog story）—— 复制提交，待 HOL 审核

> 提交入口在 HOL owner hub 的插件页 → "Write a story"。以下为草稿，可按语气微调后粘贴。

---

# dsh-dream-skin：给写代码的地方，换一张安静的脸

**TL;DR** — dsh-dream-skin 是 DeepSeek Harness（DSH）的原生换肤插件：8 套设计师调校的主题、壁纸与弥散光、克制可控的强调色、可分享的主题包，全部跑在一条 `--dsw-*` token 生态里。装一次，用很久，且**不因 DSH 更新而失效**。

## 它解决什么问题

写代码的地方，本该很安静。但默认界面要么是千篇一律的灰，要么为了"好看"把整屏塞满高饱和色，反而更吵。

dsh-dream-skin 想做的是第三种选择：**克制、清透、有质感**。不是把皮肤堆成烟花，而是让每一个 token 都处在"刚好舒服"的位置。

## 两种玩法，一条插件

- **开箱即用的优雅**：内置 8 套 Mirage 幻梦系列预设（浅色 / 深色兼顾），每套自带专属弥散光背景。戴上即高级，无需调参。
- **随你掌控的 DIY**：在预设之上换壁纸（本地图 / URL / 渐变）、叠强调色、拖入或分享主题包——内部每个 token 都能摸到，想要的样子自己捏。

两层完全独立、互不干扰：预设决定材质与底色，DIY 是纯叠加（`overrideTokens`），随开随关、一键还原。

## 它"工程上"硬在哪里

这不是又一个"改几行 CSS 变量"的玩具：

- **纯原生，无注入**：不改 DSH 安装包、不劫持运行时。DSH 更新后皮肤照常生效——这是它和同类工具最本质的区别。
- **抗 host token 漂移**：内置锚点漂移探针，宿主（DSH）重掷类名哈希时会被检测到并报警，而不是静默失效。
- **计算样式门 + 漂移门**：把"圆角、渐变、对话框透明度"这类视觉契约写进可失败的自动化门，回归当场翻红。
- **8 语言、对比度审计**：每套皮肤都过了 WCAG 对比度与可读性审计；界面文案覆盖 8 种语言。

## 谁该装

- 长期活在 DSH / DeepSeek Harness 里的开发者；
- 在意工作区"安静感"和专注度的人；
- 想让工具长得像自己，又不想冒险改安装包的人。

## 现在就试

一行安装，零配置上手。装上后去 **设置 → 个性化皮肤** 切一套，或导入别人的主题包。

> 写代码的地方，可以很安静。
