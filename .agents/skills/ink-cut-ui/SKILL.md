---
name: ink-cut-ui
description: >-
  Coarse ink-cut woodcut component, bespoke SVG icon, and tactile micro-interaction
  craft system for warm-paper / dark-night editorial interfaces (bridging paper-story-ui
  and ink-wit-poster). Use whenever designing, building, or polishing UI components,
  toolbars, buttons, segmented switches, docks, popovers, drawers, command palettes,
  dialogs, status colophons, mobile action bars, or custom SVG icons in personal blogs,
  creative tools, or any site sharing the warm-paper + coarse-ink + localized electric-blue
  (#0085FC) aesthetic; also use whenever replacing generic thin-line icons, bland grey
  translucent pills, or flat SaaS controls with tactile woodcut stationery craft.
metadata:
  version: "1.0.0"
---

# Ink-Cut UI（粗墨木刻组件与交互工艺）

> **一句话**：把 `ink-wit-poster` 的粗墨刀味与 `paper-story-ui` 的暖纸版画质感，落到每一个按钮、图标、工具栏、弹层与微交互里——让功能页和首页长出同一副骨相。

`paper-story-ui` 管**页面骨架与滚动剧场**，`ink-wit-poster` 管**海报与文章插画**，本技能填补中间最容易沦为平庸模板的一层：**交互组件、自绘图标、控件层级与触感微交互**。网站有没有灵魂，往往不是看首页大图，而是看写作页、后台、列表、弹窗里那些容易被敷衍的按钮与图标。

---

## 1. 先看图，再动笔（视觉基准）

动手设计或改动组件前，**先用 `read_file` 查看 `assets/` 里的基准图**，把眼睛校准到这套线重、留白、硬投影与深色双轮廓上，再写代码：

| 锚点图 | 校准目标 |
| --- | --- |
| [anchor-before-vs-after.png](./assets/anchor-before-vs-after.png) | **正反对照**：彻底理解什么是要消灭的「灰药丸泛滥」，以及什么是「硬墨印章 + 去壳墨滴 + 唯一蓝影主按钮」 |
| [anchor-icons-sheet.png](./assets/anchor-icons-sheet.png) | **图标手艺**：`44×44` 粗墨木刻标（`2.6–4.2px` 轮廓、斜线木刻影线、暖白内衬、每枚一处 `#0085FC` 亮蓝巧思） |
| [anchor-light-editor.png](./assets/anchor-light-editor.png) | **浅色整页呼应**：暖纸 `#F5F3EB` 上顶栏、无灰壳刊头、左侧版画笔尖与底部暖纸工具坞如何上下贯通 |
| [anchor-dark-article.png](./assets/anchor-dark-article.png) | **深色夜纸同构**：炭黑 `#141414` 夜纸上，暖纸控件用「`2px` 墨边 + `1.5px` 柔白模切外廓」与深色暖纸插画卡呼应 |
| [anchor-mobile-dirty.png](./assets/anchor-mobile-dirty.png) | **手机 `390px` 极限预算**：两行顶栏 + 四钮齐出不折行不溢出 + 未裁切墨滴柔影 + `≥ 40px` 触控热区 |

---

## 2. 七条组件铁律

1. **终结「灰药丸泛滥」**：不要在 180px 高度内塞满一排浅灰半透明圆胶囊（`rgb(20 20 20 / 4%)` + `1px` 细灰边）。高识别度的版画贴纸（如 `InkDropSticker`、`NibSticker`）自带模切纸边，**直接落纸呼吸，绝不再套灰塑料壳**。
2. **绝不用细线通用图标**：禁止 `1.45px` 等宽细线稿，禁止照搬 Lucide / Heroicons / Feather 模板味。所有功能图标按 [svg-icon-spec.md](./references/svg-icon-spec.md) 自绘粗墨木刻标（或退回克制的纯排印/活字印章，绝不拿敷衍细线凑数）。
3. **亮蓝 `#0085FC` 极度克制**：电光蓝是点睛色，不是主题色。全屏只允许出现在三处：
   - ① 每枚粗墨图标里**唯一一处**带巧思的物件部件（太阳、书签丝带、运行块、滑钮、墨珠）；
   - ② 顶栏唯一主按钮（`3px 3px 0 #0085FC`）与底栏激活活字印章（`2px 2px 0 #0085FC`）的硬偏影；
   - ③ 桌面细指针悬停/展开工具按钮时的即时偏影反馈。
   - **严禁**把正文链接、次级标签、大面积底色或相邻两个控件同时染蓝。
4. **硬墨版画边，不靠模糊漂浮**：
   - 浅色暖纸 `#F5F3EB`：控件用 `#FAF8F0` 暖纸底 + `2px solid #141414` 硬墨边 + `0 3px 0 #141414`（或 `2px 2px 0 #141414`）硬版画投影。
   - 保持深色夜纸 `#141414` 上的暖纸实体感：**不要把木刻控件染成浑浊深灰或黑坨坨**；保持 `#FAF8F0` 暖纸实体，外围包一圈 `0 0 0 1.5px rgb(250 248 240 / 80%), 0 3px 0 #000` 柔白模切双轮廓，让顶栏、底部工具坞、插画卡与贴纸成为同一批落在黑纸桌上的纸制品。
5. **同一工具组只有一个实心主角**：次级工具用「暖纸底 + 硬墨边」，分段切换激活项用「实心墨底 `#141414`、**不加蓝影**」，**唯一的主行动按钮（CTA）**独占「实心墨底（深色反白暖纸）+ 亮蓝偏影 + 圆形箭头徽章」。视线一眼落到主按钮。
6. **诚实信息与零重复**：状态区只报真实状态、时间与精确数字，不编造伪文艺修辞；同一屏不把「新草稿」与「草稿」写两遍；眉区没有可展示信息时直接不渲染，不留空条。
7. **物理手感与诚实降级**：交互按实体文具的力学写——悬停轻抬 `1px` 并点亮蓝偏影，按下沉 `1px` 压实底影，返回印左移 `-2px`；触屏（`pointer: coarse`）保底 `≥ 40px` 热区与 `390px` 零溢出；`prefers-reduced-motion: reduce` 立即清空所有过渡、呼吸动画与打字淡出。

---

## 3. 组件词汇速查

具体 CSS 数值、浅深色规则与 DOM 结构见 [components-and-tokens.md](./references/components-and-tokens.md)。

| 组件角色 | 形态 | 适用场景 |
| --- | --- | --- |
| **硬墨返航印** | `36×36` 暖纸圆角印 + `2px` 墨边 + 粗墨左箭 + 三行 `.ps-logo` | 离开独立工作台、返回列表或首页 |
| **去壳状态款识** | 无外框版画贴纸（`InkDropSticker` 彩色蜡笔点）+ 粗细有别的真实状态文字 | 保存状态、同步进度、字数、在线/冲突提示 |
| **硬墨分段框** | 暖纸外框内嵌纯墨反白切换项（无蓝影），`white-space: nowrap` | 二选一 / 三选一视图与筛选切换（如 `写作 / 校样`） |
| **木刻工具钮** | 暖纸硬墨按钮 + `21px` 粗墨标 + 简短中文标签；展开态切亮蓝偏影 | 抽屉开关（`设置`）、单步辅助动作（`保存草稿`） |
| **物理键帽** | 暖纸硬墨等宽方钮（`⌘K`），按下垂直塌陷 `1px`；`≤1080px` 与触屏自动隐藏 | 桌面快捷键与指令面板入口 |
| **唯一蓝影主按钮** | 实心墨底（深色暖纸反白）+ 圆形反色**雕版实心楔箭**（`InkArrow`）+ `3px 3px 0 #0085FC` 偏影 | 每块操作区唯一主行动（`发布`、`读这一篇`、`登录`、`最近写完的几篇`） |
| **雕版实心楔箭** | `32×32` 实心燕尾楔形剪影（`currentColor`），大圆盘/方键（`≥20px`）用 `<mask>` 刻出雕刀高光缝 | A 级主 CTA 圆盘 / 灯箱翻页方键 / 上下篇方印；B 级硬墨工具钮内伴随箭；C 级高频列表与行内文字禁用 |
| **无灰壳木刻书签入口** | 透明底文字行 + `28×28` 小木刻标牌（`1.6px` 墨边 + `2px` 影，悬停翻蓝影） | 正文眉区或卡片内的轻捷次级入口（`添加题图`、`导入 .ipynb`） |
| **硬墨悬浮工具坞** | `2.2px` 硬墨暖纸圆角托盘 + `28–30px` 粗墨工具标 + 右侧活字印章钮 | 桌面编辑悬浮条、划词浮动书签牌、双栏插入弹层、手机底栏 |

---

## 4. 标准工作流程

1. **先答三问，再做减法**：这一页 / 这一块组件的唯一任务是什么？哪一个是唯一主按钮？哪几个信息在重复或多余（先砍掉多余灰胶囊与重复标签）？
2. **先看图校准，决定是否出对比稿**：打开 `assets/` 锚点图。若要为新功能新增一组（≥ 3 枚）新图标，或重做一整个核心控件区，**先出高保真视觉对比板给用户拍板**，确认方向后再进业务代码，避免反复返工。
3. **按规范落图与落码**：
   - 新图标严格执行 [svg-icon-spec.md](./references/svg-icon-spec.md)（`viewBox="0 0 44 44"`、`useId()` 隔离斜线 `pattern`、检查 `20px` 与 `30px` 缩略可读性）。
   - 新控件复用 [components-and-tokens.md](./references/components-and-tokens.md) 的令牌与浅深双轮廓结构，**绝不把通用 `.ps-chip` / `.ps-pill` 的大圆角软灰规则混进木刻硬边控件**，避免 CSS 优先级打架。
   - 保持项目既有分层与约束：不用 Tailwind、不用第三方图标库、不修改已有首页/公开页中已定稿的亮点部件（除非明确要求）。
4. **算清 `390px` 手机带宽与降级**：按 [motion-and-qa.md](./references/motion-and-qa.md) 算完最极端状态（最多按钮同时出现时）的像素总宽，确认 `scrollWidth <= innerWidth`、`≥ 40px` 触控热区、贴纸投影不被父级 `overflow: hidden` 裁切、键盘焦点可见、减少动态下无多余位移。
5. **实机 2× 截图自审**：改动后必须实际渲染并逐张检查 `1440×900` 与 `390×844` 的浅色、深色、交互展开态与极限状态截图，**自己挑出像素级瑕疵并修掉，再交卷**。

---

## 5. Do / Don't

| Do（要这样） | Don't（绝不要） |
| --- | --- |
| 顶栏、眉区、弹层、底栏共用同一套硬墨暖纸语汇，上下呼应 | 底部画得很用心，顶部顺手放一排通用浅灰圆药丸 |
| 版画贴纸直接落纸，留足柔影呼吸空间 | 给贴纸外面再套一层 1px 灰边胶囊，或在父容器写 `overflow: hidden` 裁掉柔影 |
| 图标有粗墨骨相、木刻影线和一处亮蓝机智细节；实体圆盘/方钮内用自绘**雕版实心楔箭** | 用 `1.45px` 细线通用矢量图标，或在 24–44px 大圆盘/方钮里塞一根单薄的系统字体 `→` |
| 高频列表卡、行内接续引语与顶栏纯字导航保留轻盈克制的排版箭头（C 级） | 给每一张归档卡片、列表行和行内引语都套上粗黑重箭，让阅读流变得喧闹 |
| 亮蓝只点在图标细节、唯一主按钮偏影与激活印章 | 整个工具栏到处冒蓝字、蓝框、双蓝影互相打架 |
| 深色模式用「暖纸实体 + 墨边 + 柔白模切外廓」保持手工纸件感 | 深色模式下把按钮染成脏灰透明块，失去清晰轮廓 |
| 所有按钮和标签标 `white-space: nowrap`，手机极端态算清总宽 | 中文两字按钮在窄屏被挤成竖排两行，或出现横向滚动条 |

---

## 6. 参考手册索引（按需阅读）

- **画新图标或审查 SVG 时读**：[references/svg-icon-spec.md](./references/svg-icon-spec.md) — `44×44` 画布网格、笔触阶梯、木刻斜线 `useId()` 模板、13 枚既有图标档案与新增图标自检。
- **搭顶栏、按钮、弹层、抽屉、底栏时读**：[references/components-and-tokens.md](./references/components-and-tokens.md) — 完整浅深双色 CSS 令牌、8 大控件代码骨架、反样式冲突守则与容器配对规则。
- **调动效、移动端布局与视觉验收时读**：[references/motion-and-qa.md](./references/motion-and-qa.md) — 实体按键物理参数、`390px` 宽度预算公式、键盘/触屏/减少动态清单与截图自审排坑表。
