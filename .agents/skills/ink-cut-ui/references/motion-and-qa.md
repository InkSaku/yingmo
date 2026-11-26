# 触感微交互、移动端预算与视觉验收（Motion & QA）

好看的静态图不等于好用的组件。本手册规定 `ink-cut-ui` 的物理交互手感、手机端宽度数学、无障碍底线，以及已踩过真坑的截图自审清单。

---

## 1. 实体文具物理手感（Motion Physics）

微交互遵循实体木刻印章与机械键帽的物理隐喻：**悬停轻提亮蓝影，按下塌陷压实影，绝不做无意义的缩放弹跳或缓慢渐变**。

所有悬停效果必须包在 `@media (hover: hover) and (pointer: fine)` 里，避免触屏点完卡在悬停态：

| 控件 | `:hover`（细指针） | `:active`（按下瞬间） | 缓动曲线与时长 |
| --- | --- | --- | --- |
| 硬墨返航印 `.studio-return-stamp` | `translate(-2px, -1px)` + `box-shadow: 2px 3px 0 #0085fc` | `translate(0, 1px)` + `box-shadow: 0 1px 0 #141414` | `.22s var(--ps-ease-spring)` |
| 工具钮 / 键帽 `.wood-tool-btn` / `.wood-keycap` | `translateY(-1px)` + `box-shadow: 2px 3px 0 #0085fc` | `translateY(1px)` + `box-shadow: 0 1px 0 #141414` | `.18s var(--ps-ease-spring)` |
| 唯一主按钮 `.wood-cta` | `translate(-1px, -1px)` + `box-shadow: 4px 4px 0 #0085fc`；内部圆箭 `translateX(1.5px)` | `translate(1px, 1px)` + `box-shadow: 1.5px 1.5px 0 #0085fc` | `.2s var(--ps-ease-spring)` |
| 眉区木刻书签牌 `.wood-bookmark-plate` | `translate(-1px, -1px)` + `box-shadow: 2px 2px 0 #0085fc` | 父按钮在触屏下 `opacity: .7` | `.2s var(--ps-ease-spring)` |
| 分段非激活项 `.wood-seg-btn` | `color: #141414; background: rgb(20 20 20 / 7%)` | 切换即反白 | `.18s ease` |
| 工具坞图标 `.studio-dock-btn` | `translateY(-1px)` + `inset 0 0 0 1.6px #141414` + 顶部硬墨边气泡 | 直接触发 | `.16s ease` |

- **打字静默模式（写作类页面）**：仅桌面细指针在连续输入时轻淡顶栏/眉区/工具坞（`opacity: .14–.16`），指针移动 `> 6px`、聚焦顶栏或按 `Esc` 立即唤醒。`@media (pointer: coarse)` 与 `@media (prefers-reduced-motion: reduce)` 下**强制 `opacity: 1` 不隐退**。
- **键盘焦点**：全部 `.wood-*` 控件与链接统一配 `:focus-visible { outline: 2px solid var(--ps-focus); outline-offset: 2px; }`，且可纯键盘 Tab 遍历、`Esc` 关闭任何弹层/抽屉/面板。
- **减少动态（`prefers-reduced-motion: reduce`）**：所有木刻控件 `transition: none`，保存中墨滴呼吸动画 `animation: none`，浮动工具坞无位移。

---

## 2. 手机 `390×844` 宽度预算公式

手机端绝对不允许横向溢出（`scrollWidth > innerWidth`）或中文二字按钮折成两行。在设计新顶栏或操作栏前，**先拿纸笔算极限状态的像素总宽**（以 `390px` 视口、左右 `20px` 页边 = **`350px` 可用宽度**为基准）：

- **双行顶栏范式**（`≤ 640px`）：
  - **第一行**（`grid-template-columns: auto minmax(0, 1fr)`）：左返航印章 + 紧凑字标（`~106px`），右去壳墨滴状态款识（`~175px`，主状态节点自带 `min-inline-size: 0; overflow: hidden; text-overflow: ellipsis`）。总宽 `~291px ≤ 350px`。
  - **第二行**（`grid-column: 1 / -1; justify-content: space-between`）：左分段切换（`写作|校样` `~98px`），右动作组（`设置` `~70px` + 极限态出现的 `保存草稿` `~70px` + `发布 →` `~82px` + 间距 `14px`）。总宽 `~334px ≤ 350px`，**即使四钮齐出仍留 `13px+` 呼吸间隙**。
- **触控热区铁律**：`@media (max-width: 640px)` 与 `@media (pointer: coarse)` 下，主按钮、工具钮、书签入口、底栏木刻格全部 `min-block-size: 40px`（理想 `42–44px`），分段按钮 `≥ 34px`（含外框 `≥ 44px`）。
- **底部快捷条**：`≤ 640px` 隐藏桌面悬浮工具坞与 `⌘K` 键帽，改用贴底横向滚动的 `42×42px` 暖纸硬墨木刻格（`padding-block-end: env(safe-area-inset-bottom)`），底部舞台留足 `≥ 5.5rem` 底距防止正文末行被遮挡。

---

## 3. 已验证排坑表（每次视觉自审逐条打勾）

以下 7 条全部来自真实踩坑，提交前必须肉眼核对 2× 截图：

1. **父容器 `overflow: hidden` 裁切版画柔影**：给放着 `InkDropSticker` 或硬投影按钮的父格写 `overflow: hidden`，会在浅色暖纸上切出一道明显的脏灰矩形边。→ **解法**：父格保持 `overflow: visible`，仅对文字 `<span>` 做 `min-inline-size: 0; overflow: hidden; text-overflow: ellipsis;`。
2. **中文字在窄屏或分段框里竖排换行**：按钮没写 `white-space: nowrap` 时，「写作」「校样」在 720px 分屏或手机端极易折成竖排两字。→ **解法**：所有短标签按钮标死 `white-space: nowrap`。
3. **同一条栏里两个蓝影互相打架**：如果分段激活项和主按钮都带 `#0085FC` 偏影，视觉焦点立刻散掉。→ **解法**：分段激活项只做纯墨反白，蓝偏影留给唯一主 CTA。
4. **同屏信息说两遍**：顶栏写着「新草稿」，底下 60px 的眉区又挂一枚「草稿」灰药丸。→ **解法**：眉区不再重复普通草稿状态，只呈现非平凡状态（仅自己 / 已归档 / 系列接续）或无灰壳木刻动作入口。
5. **通用 `.ps-chip` / `.ps-pill` / `.ps-tab` 样式串扰**：旧通用类在 `.studio` 里强制 `min-block-size: 42px` 或 `border-radius: 999px`，挂在木刻控件上会导致比例失调。→ **解法**：木刻控件独立命名，不混挂旧通用药丸类。
6. **深色模式漏写系统偏好镜像**：只写 `:root[data-theme="dark"]` 忘了 `@media (prefers-color-scheme: dark) { :root:not([data-theme]) ... }`，导致系统自动深色下丢失柔白模切外廓或反白主按钮。→ **解法**：每次深色规则必须成对编写。
7. **未做实机极限态截图**：只截「空稿浅色桌面」看不出「手机四钮齐出」「深色带题图」「抽屉展开」「减少动态」的问题。→ **解法**：按下列矩阵完整拍 2× PNG 并逐张用 `read_file` 肉眼检查。

---

## 4. 视觉验收矩阵（最低要求）

- **桌面 `1440×900`（2×）**：浅色空态、深色空态、浅色真实内容态、深色真实内容态、展开态（分屏/抽屉/弹层/脏稿态）、`prefers-reduced-motion: reduce`。
- **手机 `390×844`（2×）**：浅色、深色、内容态、**最多按钮同时出现的极限态**。
- **回归检查**：确认未误伤首页 `/`、文章阅读页或后台列表页的既有布局与贴纸。
- **硬指标**：`scrollWidth <= innerWidth`（零横向溢出）、控制台 0 报错、`npm run check`（`eslint --max-warnings=0` + 构建 + 包体预算）通过、后端测试通过。
