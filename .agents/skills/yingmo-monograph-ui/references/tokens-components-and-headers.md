# 令牌、三态书眉与零框组件词典（Tokens, Headers & Components）

本手册给出公开阅读站可直接复用的标准令牌、三态自适应书眉与全部无框/直角交互组件。

---

## 1. 完整双主题令牌（支持手动切换 + 系统自动跟随）

在项目正式样式中，深色模式必须**同时覆盖** `:root[data-theme="dark"]` 与 `@media (prefers-color-scheme: dark) { :root:not([data-theme]) }`，保证「跟随系统 / 浅色纸面 / 炭黑夜纸」三态切换严丝合缝：

```css
:root {
  color-scheme: light;
  --mono-paper: #fbfaf6;
  --mono-elevated: #f5f3ec;
  --mono-darkroom: #0c0b09;
  --mono-ink: #121210;
  --mono-body: #33312c;
  --mono-muted: #5d5950;
  --mono-faint: #736e64;
  --mono-slash: rgb(18 18 16 / 34%);
  --mono-hairline: rgb(18 18 16 / 9%);
  --mono-hairline-strong: rgb(18 18 16 / 18%);
  --mono-on-photo: #f5f1e8;
  --mono-danger: #992b22;
  --mono-spine-shadow: linear-gradient(to right, rgb(18 18 16 / 3.8%) 0%, rgb(18 18 16 / 1.2%) 38%, transparent 100%);
  --mono-spine-line: rgb(18 18 16 / 8%);
  --mono-sheet-shadow: 0 20px 48px rgb(18 18 16 / 14%), 0 2px 8px rgb(18 18 16 / 6%);

  --mono-serif: 'Noto Serif SC', 'Songti SC', 'Source Han Serif SC', Georgia, serif;
  --mono-num: 'Instrument Serif', Georgia, serif;
  --mono-code: ui-monospace, 'SF Mono', Consolas, monospace;
  --mono-sans: 'Plus Jakarta Sans', 'PingFang SC', 'HarmonyOS Sans SC', system-ui, sans-serif;

  --mono-ease-paper: cubic-bezier(.22, 1, .36, 1);
  --mono-ease-lens: cubic-bezier(.16, 1, .3, 1);
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --mono-paper: #141413;
  --mono-elevated: #1c1c1a;
  --mono-ink: #f2efe6;
  --mono-body: #d0cbc0;
  --mono-muted: #a59f92;
  --mono-faint: #8b8579;
  --mono-slash: rgb(242 239 230 / 32%);
  --mono-hairline: rgb(242 239 230 / 10%);
  --mono-hairline-strong: rgb(242 239 230 / 22%);
  --mono-danger: #ec8879;
  --mono-spine-shadow: linear-gradient(to right, rgb(0 0 0 / 28%) 0%, transparent 100%);
  --mono-spine-line: rgb(242 239 230 / 9%);
  --mono-sheet-shadow: 0 24px 56px rgb(0 0 0 / 62%), 0 0 0 1px rgb(242 239 230 / 12%);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
    color-scheme: dark;
    --mono-paper: #141413;
    --mono-elevated: #1c1c1a;
    --mono-ink: #f2efe6;
    --mono-body: #d0cbc0;
    --mono-muted: #a59f92;
    --mono-faint: #8b8579;
    --mono-slash: rgb(242 239 230 / 32%);
    --mono-hairline: rgb(242 239 230 / 10%);
    --mono-hairline-strong: rgb(242 239 230 / 22%);
    --mono-danger: #ec8879;
    --mono-spine-shadow: linear-gradient(to right, rgb(0 0 0 / 28%) 0%, transparent 100%);
    --mono-spine-line: rgb(242 239 230 / 9%);
    --mono-sheet-shadow: 0 24px 56px rgb(0 0 0 / 62%), 0 0 0 1px rgb(242 239 230 / 12%);
  }
}
```

---

## 2. 三态自适应公开书眉（`Shell.jsx` + `layout.css`）

全站公开页严禁单页私造不同结构的顶栏，统一通过 `<Header variant="..." />` 的三种上下文模式适配任意首屏构图：

| 模式 `variant` | 适用页面构图 | 首屏静止态（`scrollY = 0`） | 滚动后过渡态 |
| --- | --- | --- | --- |
| **`paper`**（默认） | 暖纸直接起首的页面（`/posts`、`/notes`、`/album`、`/categories`、`/tags`、`/search`、`/about`、认证页、404） | `54px` 单行，92% 暖纸毛玻璃 + 极淡底边，墨字显示；向下滚收起、回滚浮现（展开 `索引` 纸签时锁定不收起） | 保持纸面毛玻璃 |
| **`cinema`**（宽幅扉页） | 首屏 `100svh` 全出血实拍扉页（如已拍板的**首页 `/` 方案 B**，或宽幅摄影专题开篇） | `56px` 全宽透底 + 顶部轻暗纱，品牌、4 项导航与工具组全部呈 `#F5F1E8` 暖白反白 | 滚过首屏大图下缘（`scrollY > heroHeight - 56`）赋予 `.is-past-cover`，整条平滑切换为暖纸（或夜纸）毛玻璃 + 深墨字 |
| **`split`**（对开画册） | 50/50 左全出血封面 + 右暖纸目录（如 `/archive`） | `56px` 双半屏 Grid：左半屏反白压实拍并带刻度针，右半屏透底墨字 | 桌面滚过 `24px`（`.is-scrolled`）仅给**右半屏**铺 97% 暖纸纱（注意用 `@media (min-width: 981px)` 限定，防止窄屏出现双色接缝！）；手机 `≤980px` 滚过顶部封面（`.is-past-cover`）整条无缝换纸色 |

### 书眉右侧固定语汇
- **主导航（仅已登录读者显示）**：`文章` · `随记` · `相册` · `归档`（当前路由 `[aria-current="page"]` 底部居中落一枚 `3×3px` 实墨圆点；`≤720px` 或 `split ≤980px` 隐藏，统一进 `索引`）。
- **工具组**：15px `1.5px` 细线几何 `搜索` 图标 + `三态主题` 图标（细指针悬停旋转 `180deg`）+ `11px` 竖丝线 + `索引 ···`（展开三点中点上浮 `-2.5px`）。
- **未登录访客态**：隐藏读者导航与 `索引`，在主题钮右侧放纯排印文本入口 `登录`（悬停细下划线）。
- **书签纸签**由 `索引 ···` 打开，宽 `224px`，底色 `--mono-elevated`，浅色仅用 `--mono-sheet-shadow` 单层软影（零边框）。导航区收纳首页、文章、随记、相册、归档、关于与续火花。纸签显示当前主题名，账号区显示登录角色与原位二次确认「退出」（首次点变暗朱红「确认退出」，3.5 秒或 `Esc` 自动取消并归还焦点）。只有作者登录后，账号区才显示「写作后台」。

---

## 3. 零框与直角组件词典

### 3.1 动作按钮三阶（彻底取代 `.wood-cta` / `.wood-tool-btn`）

```css
/* 一级主动作：全屏最多 1 枚，纯墨直角反白，零边框零蓝影 */
.mono-btn-solid {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-block-size: 40px;
  padding: 0 22px;
  border: 1px solid var(--mono-ink);
  border-radius: 0;
  background: var(--mono-ink);
  color: var(--mono-paper);
  font-family: var(--mono-serif);
  font-size: .85rem;
  font-weight: 400;
  letter-spacing: .06em;
  white-space: nowrap;
  cursor: pointer;
  transition: opacity .18s ease;
}
@media (hover: hover) and (pointer: fine) {
  .mono-btn-solid:hover { opacity: .84; }
}
/* 压在暗房实拍上的主动作变体（如首页方案 B 首屏） */
.mono-btn-solid--on-photo {
  border-color: #f5f1e8;
  background: #f5f1e8;
  color: #121210;
}

/* 二级细线动作：直角 1px 强发丝线框 */
.mono-btn-line {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-block-size: 40px;
  padding: 0 18px;
  border: 1px solid var(--mono-hairline-strong);
  border-radius: 0;
  background: transparent;
  color: var(--mono-ink);
  font-family: var(--mono-serif);
  font-size: .85rem;
  font-weight: 300;
  letter-spacing: .05em;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color .18s ease;
}
@media (hover: hover) and (pointer: fine) {
  .mono-btn-line:hover { border-color: var(--mono-ink); }
}

/* 三级文本书签：无框细下划线 */
.mono-link {
  display: inline-flex;
  align-items: center;
  min-block-size: 38px;
  font-family: var(--mono-serif);
  font-size: .85rem;
  font-weight: 300;
  color: var(--mono-muted);
  text-decoration: underline;
  text-decoration-color: var(--mono-hairline-strong);
  text-underline-offset: .28em;
  white-space: nowrap;
  transition: color .18s ease, text-decoration-color .18s ease;
}
@media (hover: hover) and (pointer: fine) {
  .mono-link:hover {
    color: var(--mono-ink);
    text-decoration-color: var(--mono-ink);
  }
}
```

### 3.2 基线页签与等宽检字尺（取代粗黑分段盒 `.wood-seg`）
- **同门视图 / 分类切换**：纯文字横排，`gap: 14px–22px`，默认 `--mono-faint` `font-weight: 300`，当前项 `[aria-current="page"]` 或 `[aria-pressed="true"]` 转 `--mono-ink` `font-weight: 400` 并在底部画 `1px` 实墨线。带数量时用语义 `<sup class="mono-sup">` 等宽数字右上角轻挂。
- **月份 / 字母检字尺**：`--mono-code` `0.73rem` 横排，空项 `opacity: 0.34` 且不响应点击，窄屏 `≤640px` 设为单行无滚动条横滑（`overflow-x: auto; scrollbar-width: none`）。

### 3.3 极简底线输入与信笺表单（搜索 / 登录认证五页）
- **输入栏**：透明底、零左右上边框，仅留 `border-block-end: 1px solid var(--mono-hairline-strong)`，`:focus` 时平滑加深为 `var(--mono-ink)`（不叠蓝色发光外环）；触屏设备确保输入字号 `font-size: 1rem`（16px）防止 iOS Safari 自动放大视口。
- **认证页信笺容器**：告别旧版 `2px` 黑框 + `5px` 硬黑阴影 + 顶部漫画插画；改为素雅纸面居左或居中单栏（宽 `min(420px, 100%)`），仅用标题、一句简短说明、底线输入组、纯墨直角提交钮与细下划线辅助链接成版。

### 3.4 书末安静版记尾页（Colophon End-Piece，取代半调墨浪页脚）
每一页底部以一道 `1px solid var(--mono-hairline)` 轻收：
- 若有分页：上方排 `← 前一页` · `01 02`（当前页底加 `1px` 墨线）· `后一页 →`；单页则静默印出本范围收录数与年份跨度。
- 最底行：左印一句诚实版记（如 `映墨 · 按北京时间编年留存` 或 `映墨 · 写文章，拍照片`），右置 `↑ 回到卷首` 与 **14px 菱形五点书花 SVG**：
  ```html
  <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
    <circle cx="7" cy="2" r="1.15" />
    <circle cx="2" cy="7" r="1.15" />
    <circle cx="12" cy="7" r="1.15" />
    <circle cx="7" cy="12" r="1.15" />
    <circle cx="7" cy="7" r="1.15" />
  </svg>
  ```
