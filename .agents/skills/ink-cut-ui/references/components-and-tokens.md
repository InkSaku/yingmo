# 组件与浅深色令牌词典（Components & Tokens）

本手册给出 `ink-cut-ui` 的完整浅深双色 CSS 令牌、8 类核心组件骨架，以及**哪些区域该用硬墨木刻、哪些区域该退回安静排印**的边界规范。

---

## 1. 浅深双色核心令牌（双选择器必成对写）

任何深色覆盖**必须同时写** `:root[data-theme="dark"]` 与 `@media (prefers-color-scheme: dark) { :root:not([data-theme]) ... }`，保证手动切深色和「跟随系统」完全一致。

```css
/* 纸与墨（复用全站 tokens.css，不另造杂色） */
/* 浅纸 #F5F3EB · 暖纸件 #FAF8F0 · 实墨 #141414 · 亮蓝 #0085FC · 次字 #6E6A61 */

.ink-surface {
  --wood-shadow: 0 3px 0 #141414;
  --wood-plate-shadow: 2px 2px 0 #141414;
  --dock-shadow: 0 5px 0 #141414, 0 18px 36px rgb(20 20 20 / 16%);
  --bubble-shadow: 0 4px 0 #141414, 0 14px 28px rgb(20 20 20 / 20%);
}

:root[data-theme="dark"] .ink-surface {
  /* 暖纸实体 + 2px 硬墨内边 + 1.5px 柔白模切外廓 + 实底黑影 */
  --wood-shadow: 0 0 0 1.5px rgb(250 248 240 / 80%), 0 3px 0 #000;
  --wood-plate-shadow: 0 0 0 1.1px rgb(250 248 240 / 68%), 2px 2px 0 #000;
  --dock-shadow: 0 0 0 2px rgb(250 248 240 / 85%), 0 20px 48px rgb(0 0 0 / 56%);
  --bubble-shadow: 0 0 0 1.5px rgb(250 248 240 / 82%), 0 16px 36px rgb(0 0 0 / 54%);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) .ink-surface {
    --wood-shadow: 0 0 0 1.5px rgb(250 248 240 / 80%), 0 3px 0 #000;
    --wood-plate-shadow: 0 0 0 1.1px rgb(250 248 240 / 68%), 2px 2px 0 #000;
    --dock-shadow: 0 0 0 2px rgb(250 248 240 / 85%), 0 20px 48px rgb(0 0 0 / 56%);
    --bubble-shadow: 0 0 0 1.5px rgb(250 248 240 / 82%), 0 16px 36px rgb(0 0 0 / 54%);
  }
}
```

**深色模式设计原则**：在 `#141414` 夜纸上，暖纸控件（`#FAF8F0`）依靠「`2px solid #141414` 内黑边 + `1.5px rgb(250 248 240 / 80%)` 外白廓」形成类似版画模切贴纸的双重边缘。它和深色页面里的暖纸插画卡、版画贴纸共享同一种物理语言，绝不把木刻控件降级成灰蒙蒙的暗透明框。

---

## 2. 八大核心控件规格

> **避坑守则**：新写木刻控件时，**绝不要同时挂通用的软灰药丸类（如 `.ps-chip`、`.ps-pill`、`.ps-tab`）**。通用类往往自带大圆角、浅灰背景、最小高度与悬停覆盖，叠在一起必然产生优先级冲突。请使用独立的语义类前缀（如 `.wood-*` 或项目自定义的组件前缀，避免侵入基础主题前缀）。

### ① 硬墨返航印（Return Stamp + 三行 `.ps-logo`）
- 尺寸：`36×36px`（手机 `34×34px`），`border-radius: 11px`（手机 `10px`）。
- 外观：`background: #faf8f0; border: 2px solid #141414; box-shadow: var(--wood-shadow);`
- 内部：`<StudioInkMark name="back" size={22} />`，右侧 `gap: 13px` 接三行衬线 `.ps-logo`。

### ② 去壳状态款识（Unboxed Status Colophon）
- **严禁加外框、严禁加灰背景胶囊**。
- 结构：直接放四层版画 `<InkDropSticker width={24px} tilt="7deg" dotColor={...} />` + `font-weight: 600` 主状态 + `opacity: .34` 中点 `·` + `--ps-text-muted` 精确辅助计数。
- 蜡笔点色语义：已保存/正常 `#23884C`（绿）· 有改动/保存中 `#EAB916`（黄）· 离线/冲突/失败 `#DF3E2D`（红，同时主状态字切 `--ps-signal-error`）。
- 父容器**不可写 `overflow: hidden`**，避免裁掉贴纸的 `drop-shadow`；只把 `min-inline-size: 0; overflow: hidden; text-overflow: ellipsis;` 写在 `.studio-status-main` 文字节点上。

### ③ 暖纸硬墨分段框（Segmented Frame）
- 外框：`padding: 3px; border-radius: 12px; background: #faf8f0; border: 2px solid #141414; box-shadow: var(--wood-shadow); gap: 3px;`
- 按钮：`min-block-size: 28px; padding: 4px 13px; border-radius: 8px; font-size: .79rem; font-weight: 600; color: #6e6a61; white-space: nowrap;`
- 激活态 `[aria-pressed="true"]`：`background: #141414; color: #faf8f0;` — **刻意不加亮蓝偏影**，避免与右侧主 CTA 抢焦点。

### ④ 木刻工具钮（Woodcut Tool Button）
- 高度与圆角：`min-block-size: 36px; border-radius: 11px; padding: 0 12px 0 8px;`（无图标纯文字如「保存草稿」用 `padding-inline: 12px`）。
- 表面：`background: #faf8f0; color: #141414; border: 2px solid #141414; box-shadow: var(--wood-shadow);`
- 展开/激活态 `[aria-expanded="true"]`：`box-shadow: 2px 3px 0 #0085fc;`

### ⑤ 物理键帽（Physical Keycap）
- `min-block-size: 36px; min-inline-size: 42px; padding: 0 10px; border-radius: 10px;`
- `font-family: var(--ps-font-mono); font-size: .76rem; font-weight: 600;`
- 与工具钮同材质；在 `@media (max-width: 1080px)` 与 `@media (pointer: coarse)` 自动 `display: none`。

### ⑥ 唯一亮蓝偏影主按钮（Primary CTA）
- 同操作区**只能有 1 枚**，可用于 `<button>` 或 `<Link>`（记得带 `text-decoration: none`）。
- 浅色：`min-block-size: 38px; padding: 0 6px 0 16px; border-radius: 999px; background: #141414; color: #faf8f0; border: 2px solid #141414; box-shadow: 3px 3px 0 #0085fc;`
- 深色反白：`background: #faf8f0; color: #141414; border-color: #faf8f0; box-shadow: 3px 3px 0 #0085fc;`
- 内置圆形箭头徽章：浅色 `24×24px` 暖白圆黑箭（`→` / `↗`），深色反为实墨圆白箭。

### ⑦ 无灰壳木刻书签入口（Unboxed Woodcut Bookmark Link）
- 用在正文眉区、卡片辅助入口或空状态轻动作，彻底取代 `+ 添加…` 浅灰药丸。
- 按钮本体透明无框：`background: transparent; border: 0; gap: 8px; font-size: .82rem; font-weight: 600; color: var(--ps-text);`
- 左侧标牌（`.wood-bookmark-plate`）：`28×28px; border-radius: 8px; background: #faf8f0; border: 1.6px solid #141414; box-shadow: var(--wood-plate-shadow);`，内置 `20px` 粗墨标。悬停时仅标牌轻抬并翻亮蓝硬影（`2px 2px 0 #0085fc`）。

### ⑧ 硬墨暖纸悬浮工具坞与活字印章（Floating Tray Dock & Letterpress Stamp）
- 托盘：`padding: 6px 12px; border-radius: 18px; background: #faf8f0; border: 2.2px solid #141414; box-shadow: var(--dock-shadow);`
- 图标按钮：`38×36px`，悬停仅出现内凹 `1.6px solid #141414` 印框 + `rgb(20 20 20 / 7%)` 轻墨底与顶部硬墨边气泡提示（`data-tip`）。
- 活字印章钮（如 `宋 / 黑 / 码`）：`28×28px; border-radius: 8px`，激活态 `background: #141414; color: #faf8f0; box-shadow: 2px 2px 0 #0085fc;`——与顶栏主 CTA 的蓝偏影一上一下构成整页视觉锚点。

---

## 3. 克制边界：哪里用木刻硬边，哪里退回安静排印？

**如果页面上每一条输入框、每一行列表都套 `2px` 粗黑框 + 硬阴影，页面会瞬间退化成吵闹的“新粗野主义漫画风”，丢掉编辑杂志的书卷气。** 遵守以下分层边界：

| 层次 | 视觉处理 | 原因 |
| --- | --- | --- |
| **导航与动作把手**（顶栏、工具坞、划词气泡、手机底栏、眉区快捷书签、双栏插入图标牌、`⌘K` 图标牌） | **用 `ink-cut-ui` 硬墨暖纸控件** | 这些是高频触达、最体现站点个性的实体文具 |
| **阅读正文、表单字段、抽屉/弹窗内部、文章列表行** | **退回 `paper-story-ui` 安静排印**（`1px` `--ps-hairline` 发丝线、充足留白、大号清晰字级） | 让文字、照片与表单内容唱主角，不被粗框割裂视线 |
| **照片/题图上的悬浮操作**（如 `更换题图` / `移除`） | **用深色毛玻璃小胶囊**（`rgb(20 20 20 / 78%)` + `backdrop-filter: blur(8px)`） | 压在真实影像或插画上时，毛玻璃最不抢画面 |
| **首页已定稿亮点**（`NibSticker`、`InkDropSticker`、三行 `.ps-logo`、首页剧场） | **原样敬重，绝不魔改** | 它们是全站母本；功能页向它们致敬对齐，而不是反过来破坏它们 |
