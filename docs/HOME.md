# 首页

## 暗房扉页（D-076、D-210）

首页固定一张西湖实拍。细宋体「映墨」竖排在左下方的倒影里，右下角一支笔迹箭头指向「最近写的」。桌面保留两侧树影，手机让水边的亭子落在画面中间，右侧留出垂柳。个人宣言放在关于页（D-087）。

原片 `web/src/assets/home/west-lake.webp` 用于生成分享图。同目录的展示图保留原片的 ICC 色彩配置。宽高比不超过 2∶3 时用竖版（原片从左侧 824 px 处截取 1140 × 1707），其他窗口按需用 1600 或 2400 px 宽的横版。`api/app/share_preview.py` 和 `web/src/ui/HomeCover.jsx` 使用同一组选图条件，浏览器只预加载一张。等待时显示内联缩样。

滚动时题字在书眉前淡出，书眉随纸面切到浅色或深色。内页直接展示「最近写的」与「照片」（D-139）。实现见 `web/src/pages/WelcomePage.jsx`、`web/src/data/useHomeShowcase.js` 和 `web/src/styles/home.css`。[封面对照与滚动截图](../qa-output/west-lake/index.html)

## 早期首页与版画资产

> **2026-11-30 版本（D-069）**：首页改为四拍大首页，使用思源宋体 Heavy。下方记录当时的文案、分镜和版画导出过程。

| 拍 | 段落 | 文案与要点 |
|---|---|---|
| ① | 首屏锁排 | 第一行 `拆开看` ＋ 笔尖贴纸（`HeroPen` 笔架，悬停提示「拿起钢笔，在首屏写几笔」）；第二行右侧 `再写清楚`；均无句末标点。可批注的词：`拆开看`（圈）、`再写清楚`（波浪线）、导语里的 `没想明白的弯路`（下划线） |
| ① | 首屏导语 | `映墨是一个计算机研究生的自习室与暗房。把读过的论文推导、跑通的最小代码实现、没想明白的弯路，连同路上拍下的胶片照片，整理成过几个月依然能顺着读懂的说明书。`（只用一种墨色，`胶片照片` 链到相册） |
| ① | 首屏按钮 | 游客 `登录阅读` / 已登录 `读最近的文章`；`00:15 短片`（在夜章原位播放）。页头游客按钮为 `登录` |
| ① | 书墙题画 | `hero-study.webp` 通栏，无框、无说明 |
| ② | 夜章标题 | `打开黑盒　留住过程` ＋ `同一个问题，两种样子。`；切换钮 `表面看到` / `拆开记住` |
| ② | 黑盒说明 | 合上：`外部黑盒` · `别人看到的，是一段能跑的代码、一个黑盒模块和一页整理好的笔记。` 拆开：`内部结构` · `自己记住的，是一层层打开黑盒、看清里面的连线，和把直觉写出来的过程。` |
| ② | 读 / 算 / 写 | `读`：论文、源码与老教材，搭梯子一层层往里翻。`算`：把绕在一起的线头理顺成墨轨，写通再重跑。`写`：从一滴墨开始，把直觉与踩过的坑落在纸上。 |
| ③ | 最新一篇 | 登录后：`最新一篇 · 日期 · 分类`、文章标题、摘要首句、`读这一篇` / `全部文章 →`。游客：`文章与照片 · 登录后可读`、`推开它 / 进去读`、`正文和实拍照片只对登录的读者开放。注册只需要一个邮箱。`、`登录阅读` / `没有账号？用邮箱注册` |
| ④ | 暖纸封底 | `不定期更新，写完一篇算一篇。写错的推导和代码，会在原文里直接改正，并写明改了什么。`；去处（登录后 `文章 随记 相册 归档 关于`，游客 `登录 用邮箱注册`）；压印字标 `映墨`；`回到顶部 ↑`；`© 2026 映墨 · 代码和字都是自己写的` |

> **2026-11-25 架构更新（D-049）**：首页 `/` 已重构为「独立专刊 · `bestdesignsonx` 融合版」（代码见 `web/src/pages/WelcomePage.jsx`、`web/src/ui/HomeDarkroomStage.jsx`、`web/src/data/useHomeShowcase.js`、`web/src/motion/useHomeMotion.js`、`web/src/styles/home.css`）。页面恢复 `#121211` 炭黑暗房夜章与全宽巨幅字标尾页，完整复用下表核心粗墨透明版画（`H1`、`D1`、`D2`、`F0`、`T1`–`T3` 与 `yingmo-reel.mp4`）及 `HeroPen` / X 光透视 / 4 幕短片三套互动，并按 D-040 接入登录后实时文章与暗房底片橱窗；原 3 尊灰泥小人、底部五色蜡笔画板、居中悬浮胶囊与 270vh 剧场一已撤下（详见 `docs/DECISIONS.md` D-049）。下方保留全套版画抠图规范与提示词清单供后续重导出查阅。

首页 `/` 的版画资产与校验依据。2026-11-22 定稿粗墨透明实体物件体系（**D-041**），13 张首页粗墨插画导出为保留内部 `#FAF8F0` 纸白的透明 RGBA WebP（同时保留一份不透明 `hero-study.jpg` 供后端生成分享预览图）。

> 先读 `docs/ROADMAP.md` 的 `B4.5` 与 `docs/DECISIONS.md` 的 `D-041`。这里记录首页的正式文案、透明物件抠图校准规则、页面与动效实现以及验收步骤。

---

## 一、运行状态与资产

### 1. 当前运行态

首页 `WelcomePage.jsx` 已全面接入 `web/src/assets/story/ink/*.webp` 透明实体物件与新版文案；原夜章区域改为由发丝线与墨滴贴纸分隔的纸面主章节（`.story-chapter`）。`api/app/share_preview.py` 继续使用 `web/src/assets/story/ink/hero-study.jpg` 生成横版与方形分享图。

### 2. 已就位产物
| 资产 / 脚本 | 状态 | 位置与说明 |
|---|---|---|
| **13 张高清原稿** | **已齐备** | `web/src/assets/story/incoming/` 中按 `H1.jpg`、`D1.png`、`D2.png`、`F0.png`、`T1.png`、`T2.png`、`T3.jpg`、`C1.png`–`C6.png` 归档（旧版 `H1-keycap-backup.png` 保留备份，脚本按精确主干名匹配 `H1.jpg`） |
| **透明物件导出脚本** | **已就位** | `web/scripts/images/calibrate-ink-story.py`（仅依赖标准库与 Pillow；按 `flood` / `wire_open` / `holes_top` / `holes_seeds` 抠除外部纸底，2px 边缘反混合去白边，保留内部 `#FAF8F0` 实体纸白，导出 18 个透明 RGBA `.webp` + 1 份 `hero-study.jpg` 分享大图并校验 1:1 安全区） |
| **首页资源目录 `ink/`** | **已验证** | `web/src/assets/story/ink/` 下 18 个透明 `.webp`、1 份 `hero-study.jpg` 与 15.5s 品牌短片 `yingmo-reel.mp4` 均已完成视觉与色彩校准（已清理旧款 `.jpg` 导出避免混淆） |
| **作者黏土化身（3 尊）** | **已齐备并校准** | `web/src/assets/story/author-clay.jpg`（原有化身）、`author-clay-code.jpg`（戴耳机敲代码）、`author-clay-done.jpg`（站立点赞+星），经 `web/scripts/images/calibrate-author-clays.py` 校准为 `1200×1200` 严格 `#FFFFFF` 纯白底、同一暖灰泥色与 `y=980/981` 底部基线，页面 `mix-blend-mode: multiply` 叠纸（原稿归档 `incoming/author-clay-*-raw.png`） |
| **画风 skill 与参考图** | **在本地磁盘** | `~/Documents/skills/ink-wit-poster/`（内含 `SKILL.md`、`style-anchor.png`、`reference-function.png`、`reference-material.png`） |

### 3. 原图生成与抠图记录

新增图片按第六节的提示词生成，`D2` 已按方案 A 重绘并以定稿 `D1` 为结构参考，保持同一黑盒透视与比例（原复古机械稿归档为 `D2-mech-backup.png`）。`calibrate-ink-story.py` 对 `C2` / `T2` 自动镂空线圈与齿孔并避开蓝条内白字，`C3` 镂空顶部绕绳圈并保留圆形表盘，`C4` 镂空茶杯把孔，`D2` 用 `holes_seeds` 镂空盒盖左沿外的神经网络连线网格背景，`D1` 与 `D2` 采用同比例原帧对齐且 `D1` 纵向微调 `-1%` 贴合盒底。最新全纸面透明物件截图矩阵、双剧场胶片条及 `curl` 验证在 `qa-output/b4-5-paper/`。

---

## 二、三问（D-041 计算机研究生版）

- **唯一任务**：让第一次点开网站的访客一眼看懂这是一个计算机专业研究生的个人博客，记录怎样把概念、代码与研究过程拆开并写清楚，然后顺畅去读文章。
- **首屏三样**：「拆开看 ［钢笔尖贴纸 `NibSticker`，也是钢笔的笔架，见 D-043］ / 再写清楚」两行瑞士锁排、一句交代计算机研究生学习记录定位的副标题、宽幅沉静的透明主视觉插画 `H1`（`hero-study.webp`：推开并立重书走入深处的独行者，无边框、无悬浮投影，像直接印在暖纸上）。
- **其余去处**：剧场一「留下来」（6 件无框悬浮学习小物 + 8 件手绘计算机草稿星爆碎片 + 放射墨痕，按「蓄力 → 迸发 → 悬停」沿径向爆发配合逐字点亮）、剧场二「表面看到 / 拆开记住」（同框黑盒原地 X 光透视镜 + 随滚动圆形展开 + `01 论文` / `02 神经网络` / `03 代码` 三处可点蓝图批注）、衬线换气段、纸面主章节（`.story-chapter`：双宣言、16:9 出版物检片台与 15.5s 品牌短片 `EditorialFilm`、`4:3 / 1:1 / 3:3.8` 三栏「读 / 算 / 写」、炭黑巨字收尾胶囊直达 `/login` 或 `/posts`）、三尊哑光灰泥塑「一个人。 / 三种状态。」（`.ps-people` 三列左对齐版式）、手绘画板。实拍摄影留在 `/album`，文章配图在 `/posts/:slug` 各自承载。

---

## 三、完整故事线与文案定稿表

字标第三行保持 `Shell.jsx` 现状：**「映墨 / yingmo / 一个人的博客」**。
首屏第二行受 `web/src/styles/paper.css` L336 限制（`≤ 6 个汉字` 以免窄屏折行），当前 **「再写清楚」为 4 个汉字**，安全合规。

| # | 段落 | 文案（`WelcomePage.jsx` 直接照抄此表） |
|---|---|---|
| — | 悬浮胶囊 | 游客：`登录阅读 →` · 已登录：`读最近的文章 →` |
| ① | 首屏锁排 | 第一行：`拆开看` ＋ `<HeroPen />`（笔尖贴纸做笔架）· 第二行：`再写清楚` · 可批注的词：`拆开看`（圈）、`再写清楚`（蓝色波浪线）、副标题里的 `学习过程` `想明白`（下划线）与 `没想明白`（圈） · 拿笔后的底部提示：`按住写字 · 点标题批注 · Esc 放回` |
| ① | 首屏副标题 | `映墨是我的博客。记录一个计算机专业研究生的学习过程，把想明白和没想明白的都写下来。` |
| ② | 信念句（剧场一，逐字点亮） | `跑通的实验和写完的代码只是结果，背后推过的式子、走过的弯路和改了又改的念头，很少被看见。` |
| ③ | 对照剧场（剧场二） | 小标：`同一个问题，两种样子` · 切换钮：`表面看到` / `拆开记住` |
| ③ | 角标 A / 说明 A | 角标：`01 · 外部黑盒` · 说明：`别人看到的，是一段能跑的代码、一个黑盒模块和一页整理好的笔记。` |
| ③ | 角标 B / 说明 B | 角标：`02 · 内部结构` · 说明：`自己记住的，是一层层打开黑盒、看清里面的连线和把直觉写出来的过程。` |
| ④ | 衬线换气段 | `读懂一篇论文或一段代码，往往只在一瞬间；但从模糊到写清楚，要走过很多页草稿。写下来，是为了很久以后还能顺着当时是怎么想明白的。` |
| ⑤ | 宣言一 | 标签：`为什么写下来` · 标题：`写给自己看的说明书。` · 正文：`从论文、公式到实现细节，把当时怎么推过去、在哪里卡住写清楚。`〈压低〉`不追热点，不搬运速成清单，`〈/压低〉`只记真正动手拆过、验证过的东西。` |
| ⑤ | 宣言二 | 标签：`网站本身` · 标题：`这里也是一份自留代码。` · 正文：`从界面排版到后端渲染都自己写，留给以后的自己翻，也留给顺路找答案的人。` |
| ⑥ | 品牌短片（四幕检片台） | 封面：`SHORT FILM · 00:15 / 拆开映墨`（`F0` 望远镜）· 展开播放 15.5s `1080p 60fps` 原生 `<video>`（`yingmo-reel.mp4`）· 四段章节条：`01 读 · 望远镜与翻书` / `02 拆 · 拆开黑盒` / `03 算 · 梳成代码` / `04 写 · 落笔成文` · 顶栏带直达 `/posts` 或 `/login` 的读文章入口 |
| ⑦ | 三栏 | **读**（4:3）：`论文、源码与老教材，一层一层往里翻。` · **算**（1:1）：`把绕在一起的线头理顺，写代码、改错、再重跑一遍。` · **写**（3:3.8）：`从一滴墨开始，把直觉、推导和踩过的坑落在纸上。` |
| ⑧ | 巨字收尾与注脚 | 巨字：`去读` ＋ 炭黑胶囊（游客：`登录后读文章 →` · 已登录：`最近写完的几篇 →`）＋ 巨字：`映墨` · 注脚：`不定期更新，写完一篇算一篇。写错的推导和代码会在原文里直接修正，并写明改了什么。` |
| ⑨ | 人物段 | 标题：`一个人。<span>三种状态。</span>` · `.ps-people` 三列左对齐（`author-clay.jpg` / `author-clay-code.jpg` / `author-clay-done.jpg`）：① **映墨的作者**（`计算机在读研究生 · 替我出镜的化身`）：`映墨最初是几个朋友共用的记录空间，后来索性留成自己的自习室。不放照片，就让这只灰泥小家伙替我待在这里。` ② **戴上耳机**（`读论文 · 敲代码 · 改这个站`）：`大多数时候是在看推导、查报错、把一行行代码写通。这个博客从前后端到排版也这样慢慢磨出来，卡住的地方一起记着。` ③ **跑通留档**（`验证过 · 写清楚 · 留给以后`）：`写字和做实验一样，很难一次跑对。好不容易走通一条路，就趁还没忘写明白、存进档里，给过几个月的自己和路过的人翻。` |
| ⑩ | 画板与页脚 | 提示：`画下你最近在拆解的模型、架构或草稿。` · 小字：`按住拖动就能画，保存只存在你自己的电脑上。` · 页脚：`© 映墨 2026` ＋ 链接（`为什么` / `首页` / 登录后加 `文章` `相册`）＋ `代码和字都是自己写的` |

---

## 四、视觉与代码落地规范（含已排查出的关键坑点）

### 1. 贴纸组件 `NibSticker`（`web/src/ui/Primitives.jsx`）
- 复用 `Primitives.jsx` 内置的 `StickerFrame`（与 `CameraSticker`、`InkDropSticker` 相同的四层版画模切结构：`#FAF8F0` 米白模切外沿 → `#141414` / `#181817` 炭黑主体 → SVG `#ps-stipple` 颗粒网点 → 细节高光与局部色点）。
- **钢笔尖造型要点**：`viewBox="0 0 118 124"`，微倾斜放置（默认 `tilt="-8deg"`），由宽厚笔肩向上收束成饱满笔尖，中间保留清晰的 `#FAF8F0` 透气圆孔与笔尖中缝，尖端或笔环缀一点极克制的墨水点（可用 `#2968D8` 或 `#DF3E2D` 点睛，大小与相机贴纸正面红点相当），笔舌下端刻 2–3 条平直横纹。
- **严禁删除 `CameraSticker`**：`web/src/pages/AlbumPage.jsx`（相册页头）与 `web/src/pages/DevKit.jsx` 仍在使用 `CameraSticker`。可在 `DevKit.jsx` 并排加上 `<NibSticker />` 方便检查。
- 核对 `web/src/styles/paper.css` L468：`.ps-hero-top .sticker { width: clamp(92px, 10.4vw, 156px); }` 现按偏横版的相机设定；竖长比例的钢笔尖建议收窄为 `clamp(78px, 8.6vw, 126px)`（保持在 `paper.css` 或 `story.css` 对 `.ps-hero-top .sticker--nib` 做单行覆写），以免首屏锁排文字被竖贴纸顶得过高。

### 2. 全页无框透明物件规范（`WelcomePage.jsx` + `web/src/styles/story.css`）
- **抠图与轮廓柔影**：13 张透明 RGBA `.webp` 保留物体内部暖白 `#FAF8F0`，不再包任何方框、白底卡片或矩形边框；所有物件直接用 CSS `filter: drop-shadow(...)` 沿实体轮廓投下暖灰阴影，并在 `:hover` 时呈现轻盈抬起 + 阴影拉远微动效（`@media (prefers-reduced-motion: reduce)` 下关闭）。
- **首屏 `.ps-media[data-illustration]`**：透明底、顶部仅留 `1px` 发丝分隔线、`overflow: visible`；桌面端抬高至 `height: clamp(360px, 52vh, 560px)`（`object-position: center bottom`），并去掉悬浮投影与悬停抬升微动效，保持如直接印在暖纸上的宽幅沉静感；手机 680px 以下改为自适应高度（`height: auto`），`NibSticker` 缩至 `64px` 宽以拉开两行锁排呼吸感。
- **剧场一拼贴 `.ps-snap[data-illustration]` 与思维星爆（`BeliefSparks.jsx`）**：无框透明悬浮小物悬停时轻微上抬放大；剧场启用 `data-ps-burst="true"` 径向思维星爆编排（6 件主物件 + 8 件手绘 CS 公式/涂鸦/星芒草稿碎片 `.belief-spark` + 放射短墨痕 `BeliefBurstRays`，按「蓄力 `0–0.25` → 迸发 `0.25–0.72` → 悬停 `0.72–1`」从中央句背后沿向量放射散开并减速落定，手机 680px 下精简为 4+4 件并独立定位）；`WelcomePage.jsx` 的 `splitIlluminatedTokens` 将后置中文标点并入前字 `<span>` 并标上 `data-punct`，配合 `.story:lang(zh) .ps-quote { max-width: min(16.5em, 100%); }` 与 `.ps-quote .ps-word[data-punct] { white-space: nowrap; }`，消除行首孤立逗号且手机 390px 不裁切。
- **剧场二原地 X 光透视与三点批注（`BlackboxInspector.jsx` + `story-motion.js`）**：`.blackbox-stage` 将 `D1` 与 `D2` 原地叠放，桌面 `.blackbox-stage` 宽 `min(620px, 50vw)`（`≤1320px` `min(560px, 68vw)`、`≤960px` `min(460px, 82vw)`、`≤680px` `min(350px, 92vw)`）。闭合阶段（`p < 0.44`）光标移动或触摸按住拖动可开启圆形 `X-RAY` 透视镜偷看盒内；随滚动进入 `0.38–0.76` 圆形蒙版从中心撑满全盒切换至打开态，之后顺势浮出 `01 论文` / `02 神经网络` / `03 代码` 三枚批注圆点（手机收束为编号圆标）并与右侧 / 底部说明区三枚芯片联动（支持点击锁定、悬停预览、键盘操作与 `prefers-reduced-motion` 无闪烁降级）；底标 `.blackbox-tag` 居中落于 `bottom: -14px`。

### 3. 全暖纸章节与出版物检片台（`.story-chapter` + `EditorialFilm.jsx`）
原 `.ps-night` 章节改为 `<section className="ps-day story-chapter" id="why">`，全页统一保持 `#F5F3EB` 暖米纸，通用 `.ps-night` 规则仍保留在 `paper.css` 不影响其他复用：
1. **分界线与文字层级**：`.story-chapter` 以顶部 `1px var(--ps-hairline)` 和骑线墨滴 `<InkDropSticker className="ps-sticker--boundary" />` 分界；副文、标签与三栏说明统一用 `--ps-text-muted`（4.85:1 对比度）。
2. **品牌短片 `.reel`（替代原 `.ps-film` 静态轮播与早先 Canvas 版画）**：
   - 保留 `F0` 望远镜封面（`SHORT FILM · 00:15`）与右下实心炭黑圆钮，保留点开播放的仪式感；
   - 展开后接入 `1080p 60fps` 原生 `<video>`（`yingmo-reel.mp4`，精确 `#F5F3EB` 底色 + `-movflags +faststart` + `preload="none"`），外框采用无相机边框与无重复准星的出版物检片台：底栏取消原生 `<input type="range">` 与蜡笔黄条，改为 4 段可点章节细轨（当前段用 `#0085FC` 推进，已完成段用 `#141414` 保持），顶栏右侧附去读入口、支持播放/暂停/重播与静音切换。
3. **三栏 `.ps-trio-media` 与炭黑巨字收尾**：三栏完全无框带轮廓投影，悬停轻抬；收尾 `.story-chapter .ps-capsule` 反转为炭黑实心胶囊配米纸圆钮，保证清晰点击焦点。

### 4. 后端首页分享预览同步（`api/app/share_preview.py` L22–24）
切换 `WelcomePage.jsx` 的同时，必须更新 `api/app/share_preview.py` 顶部常量：
- `HOME_PHOTO = WEB_ROOT / "src/assets/story/ink/hero-study.jpg"`
- `HOME_DESCRIPTION = "映墨是我的博客。记录一个计算机专业研究生的学习过程，把想明白和没想明白的都写下来。"`
- `HOME_PHOTO_ALT = "一排并立的厚重黑墨书脊从中央缓缓推开，露出亮蓝印刷字符纹理的通道，一个安静的独行剪影正迈步走入深处"`（与实际生成成品保持一致）

---

## 五、全套 13 张插画清单与分批顺序

- **全部使用 `ink-wit-poster` 风格**，**零标题文字 / 零悬浮数字**（除局部亮蓝 `#0085FC` 区域内的细印刷字母与数字纹理外）。
- **严格避开已有测试库文章题图与 404**：不得复用文章 `#31`（单座三头台灯书本）、`#33`（书页变齿轮）、`#35`（眼镜里的钥匙）以及 `404`（出走的纸页人）来充当首页固定板块，以免读者进入 `/posts` 时撞图。

| 批次 | 编号 | 位置 | 画幅 | 导出文件名 & 尺寸 | 抠图与对齐 | 物件隐喻（不撞库） | 状态 |
|---|---|---|---|---|---|---|---|
| 第一批 | **H1** | 首屏主图 + 分享图 | 宽幅透明 (`1600×720`) + 16:9 分享图（核心门槛与人物居中 1:1） | `hero-study.webp` (`1600×720`) / `hero-study-1360.webp` (`1080×486`) / `hero-study.jpg` (`2800×1575`) | `flood` 紧框透明 WebP + 不透明 `#FBF9F7` 分享大图 | 一排并立厚重黑墨书脊从中央推开，露出亮蓝字符通道，独行剪影迈步走入深处（与 404 同系静默叙事而不撞图） | 已生成并导出 |
| 第一批 | **F0** | 短片封面 + 第 1 镜 | 16:9 | `film-cover-blackbox.webp` (`1440×810`) / `film-1.webp` | `flood` 透明 WebP | 拧开成两截的墨黑望远镜镜筒，中间抽展出一整卷整齐的折叠蓝图长卷 | 已生成并导出 |
| 第一批 | **D1** | 剧场二「表面看到」+ 第 2 镜 | 4:3 | `two-views-a-surface.webp` (`1200×900`) / `film-2.webp` | `flood` 透明 WebP（与 D2 同框对齐，`y_shift=-1%`） | 合上且光滑密封的哑光黑盒设备，正面有两枚搭扣与细小蓝条铭牌 | 已生成并导出 |
| 第一批 | **D2** | 剧场二「拆开记住」+ 第 3 镜 | 4:3（同构图对齐 D1） | `two-views-b-inside.webp` (`1200×900`) / `film-3.webp` | `holes_seeds` 镂空左侧连线间隙 + 保留整帧尺度 | **同一视角、同比例的黑盒**顶盖向上翻开、前板放平，盒内立起 3 层粗墨神经网络节点（电光蓝激活通路），左侧斜插双栏论文与折线图草稿，放平的前板内壁嵌 `{ }` 缩进代码块 | 已重绘并导出 |
| 第二批 | **T1** | 三栏「读」 | 4:3 | `trio-1-read.webp` (`960×720`) | `flood` 透明 WebP | 一本摊开的厚书中央，一道木梯顺着书脊斜架进去，纸页成为可一步步深入攀登的阶梯 | 已生成并导出 |
| 第二批 | **T2** | 三栏「算」 | 1:1 | `trio-2-code.webp` (`800×800`) | `wire_open` 镂空线环（保留蓝条内白字） | 一团杂乱打结的粗黑线穿过木梳 / 理线齿，在右侧理顺成平直对齐的四条平行墨轨 | 已生成并导出 |
| 第二批 | **T3** | 三栏「写」+ 第 4 镜 | 3:3.8 竖 | `trio-3-write.webp` (`800×1014`) / `film-4.webp` | `flood` 透明 WebP | 竖立钢笔垂落一滴墨，墨滴丝滑汇入摊开书页并铺满 `#0085FC` 印刷字符纹理 | 已生成并导出 |
| 第三批 | **C1** | 剧场一拼贴（式子 / 推演） | 4:3 | `collage-1.webp` (`640×480`) | `flood` 透明 WebP | 黑板擦横向抹过纸面，留下的涂抹轨迹顺势收敛成三行平直的笔记格线 | 已生成并导出 |
| 第三批 | **C2** | 剧场一拼贴（草稿 / 试错） | 1:1 | `collage-2.webp` (`560×560`) | `wire_open` 镂空丝圈（保留蓝条内白字） | 金属回形针被掰开一端，延伸出的细铁丝刚好绕成一个干脆的方括号与对勾 | 已生成并导出 |
| 第三批 | **C3** | 剧场一拼贴（调试 / 弯路） | 1:1 | `collage-3.webp` (`560×560`) | `holes_top` 镂空上方绕绳圈 | 老式机械秒表上弦柄向上延长，扭出一个先绕弯再回到发条中心的回环带 | 已生成并导出 |
| 第三批 | **C4** | 剧场一拼贴（夜里亮着的桌面） | 4:3 | `collage-4.webp` (`640×480`) | `holes_seeds` 镂空杯把孔 | 陶杯上升的热茶烟气在半空自然收拢，排成两段齐整缩进的代码行条纹 | 已生成并导出 |
| 第三批 | **C5** | 剧场一拼贴（笔记批注） | 5:4 | `collage-5.webp` (`640×512`) | `flood` 透明 WebP | 一枚木衣夹牢牢夹住对折纸卡，纸卡沿折痕展开成一排错落的亮蓝/墨黑书签页 | 已生成并导出 |
| 第三批 | **C6** | 剧场一拼贴（留档整理） | 5:4 | `collage-6.webp` (`640×512`) | `flood` 透明 WebP | 一只立放的档案文件盒侧面带拉环，拉出的内胆纸夹按高低错开成清晰目录台阶 | 已生成并导出 |

---

## 六、可直接复制执行的完整提示词

每次向图像工具提交生成请求时，统一按以下结构拼接（参考文件全部在 `~/Documents/skills/ink-wit-poster/`）：

1. 上传参考图：`style-anchor.png` 标注为 **`PRIMARY STYLE REFERENCE`**（主风格基准）；有标注辅助图时再加一张，生成 **`D2`** 时还要额外附上生成的 `D1` 标注 **`STRUCTURAL ANCHOR`**。
2. 贴入**固定风格块**（从 `ink-wit-poster/SKILL.md` 完整复制，不可省）。
3. 贴入对应章节的**映墨首页覆盖段**（白昼用 `#FBF9F7`，夜章用 `#F5F3EB`）。
4. 贴入具体图号的 **Content 说明**。

### A. 固定风格块（照 `~/Documents/skills/ink-wit-poster/SKILL.md` 保持完整）

```text
Create a finished flat editorial poster with mature, warm, understated visual wit.
Palette: clean warm off-white #FBF9F7, near-black ink #080808, and one localized electric blue #0085FC accent. Keep ample quiet negative space. Paper texture is barely perceptible. Render natural materials using the same paper and black ink; wood, skin, metal and fabric do not introduce extra beige, brown, pink or gray fills.

Draw a single dominant, immediately recognizable everyday object using HEAVY physical black felt-tip and brush-ink strokes. Confident simple contours, irregular pressure, rough edges, local overlapping strokes, pooled ink, a few nearby ink flecks. Keep the object's proportions and weight convincing. Use broad shapes and a few decisive details, with minimal interior hatching. The drawing feels handmade and substantial, never a clean uniform vector icon or a busy shaded engraving.

Build ONE clear visual pun from the object's own part, material, contour or function. Both meanings must share a visible structural element; describe exactly which part becomes what, and keep that connection legible. The transformation must remain visibly connected to the original object and directly express the topic. A familiar object at first glance, an unexpected meaning on the second look. The object performs its absurd little action completely seriously. Warm, intelligent, deadpan humor; the idea remains readable without the headline. Avoid unrelated prop collage, multiple competing jokes, exaggerated comedy faces and children's cartoon styling.

Typography: warm Goudy Bookletter 1911 Regular-style oldstyle serif, softly bracketed serifs, natural letterspacing, tight leading, ordinary sentence case. Refined small sans-serif for any supplied brand or secondary label. Keep the headline visually distinct from the handmade drawing. Follow the requested text language and exact supplied wording.

Place the short headline in the upper area and the main illustration in the middle-to-lower area, leaving breathing room between them. Adapt alignment and balance to the subject. One clear large silhouette, spacious margins, very little secondary copy. Keep the main object and its transformed part complete within the page margins unless the brief explicitly calls for a crop.

Use blue on one small, meaningful part of the object or its transformation. Within that region, fine evenly sized black letters and digits may form a dense printed texture, with a few white characters. Keep glyphs subordinate to the illustration and let them follow its surface. Blue stays a small fraction of the page.

No gradients, 3D rendering, decorative shadows, distressed yellow paper, busy doodle patterns, random arrows or unrequested logos, URLs and numbering. No wall, frame, device or photographed poster mockup around the finished graphic.

If reference images are supplied, follow the designated PRIMARY STYLE REFERENCE for ink weight, roughness, typographic warmth, palette and negative-space rhythm. Any AUXILIARY CONCEPT EXAMPLE demonstrates how a structural transformation can work; it does not supply an extra subject, a new palette or a competing style. Do not average the references, combine their scenes, or copy their wording. Invent the subject and transformation from the current brief, borrowing a reference's literal subject only if the user requests it.
```

### B. 映墨首页覆盖段（按白天 / 黑夜二选一）

**覆盖段 ① · 白昼章节用（`H1`、`D1`、`D2`、`C1`–`C6`）**：

```text
Overrides for the Yingmo blog homepage (DAY CHAPTER, these take precedence over the style block above):
- Illustration only. NO headline, NO title, NO labels, NO footer, NO page numbering, and NO letters or digits anywhere except inside the localized electric blue #0085FC printed-texture region. Ignore typography and headline placement instructions.
- Flat warm off-white paper #FBF9F7 from edge to edge: NO vignette, NO border, NO card shadow, NO texture blotches near corners.
- Leave clean generous paper margins on all four sides so the entire object never touches any edge.
```

**覆盖段 ② · 炭黑夜章 Style B 用（`F0`、`T1`、`T2`、`T3`）**：

```text
Overrides for the Yingmo blog homepage (NIGHT CHAPTER STYLE B, these take precedence over the style block above):
- Illustration only. NO headline, NO title, NO labels, NO footer, NO page numbering, and NO letters or digits anywhere except inside the localized electric blue #0085FC printed-texture region. Ignore typography and headline placement instructions.
- Palette adjustment for dark-room mounted print: use flat warm cream paper #F5F3EB edge-to-edge instead of #FBF9F7, keeping #080808 heavy brush ink and localized electric blue #0085FC.
- Zero vignette, zero border, zero drop shadow; keep generous empty cream margins on all sides.
```

### C. 逐张 Content 说明（12 张新增图和 `T3` 的生成记录）

#### 第一批：核心骨架（`H1`、`D1`、`D2`、`F0`）

**1. `H1` · 首屏大图（16:9 原稿 → 紧框宽幅 `1600×720` 透明 WebP + `2800×1575` 分享图）**

```text
Content: one wide, quiet, deeply contemplative 16:9 horizontal illustration for a computer science graduate student's personal blog ("taking dense things apart to see inside and write clearly").
Wide horizontal composition spanning roughly 72%–82% of canvas width and 58%–68% of canvas height, centered vertically slightly below middle with a subtle broken hand-inked horizontal ground line: draw a stately, solemn horizontal row of 7 to 9 tall, thick, monolithic hardcover books standing upright tightly side-by-side in heavy brush-ink black (#080808) with bold rough contours, sparse spine ribs, and crisp warm off-white paper page highlights along their top edges.
Dead-center in the horizontal row of books, two tall thick volumes hinge and swing smoothly outward like heavy quiet double doors, parting the dense black wall of spines to open a deep, clean, rectangular recessed doorway straight through the center.
Localized electric blue #0085FC: ONLY the recessed inner doorway wall revealed between the two parted center volumes is solid electric blue #0085FC, densely patterned with fine evenly sized black printed letters and digits (plus a few crisp white glyphs) following its flat planes. Everything else uses only #080808 brush ink on flat #FBF9F7 paper.
Lone quiet human figure (matching the exact scale, restraint, and hand-inked outline / off-white body silhouette of not-found.jpg): right in front of / stepping calmly into the parted central doorway, draw ONE small solitary unhurried human figure seen from a three-quarter rear view walking quietly inward toward the blue threshold — serious, unhurried, reflective, zero cartoon face. Keep the parted central doorway, blue inner wall, and lone stepping figure centered in the middle 1:1 square so square share thumbnails frame the focal story cleanly.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY; not-found.jpg is an AUXILIARY CONCEPT EXAMPLE for quiet figure scale and contemplative wide horizontal sweep.
```

**2. `D1` · 剧场二「表面看到」（4:3，白昼 `#FBF9F7` — 先于 `D2` 生成）**

```text
Content: one flat 4:3 horizontal editorial illustration representing "an opaque black box seen from the outside".
Subject: Draw a single, clean matte-black rectangular hardware enclosure (a classic sealed "black box" with a hinged lid seam, two subtle front latches, and flat beveled sides) sitting calmly centered on #FBF9F7 paper in a clear three-quarter isometric view, filling about 50% of canvas width with wide quiet margins all around. The lid is firmly CLOSED and shut. Zero inner detail is visible — it looks sleek, opaque, and finished from the outside.
Localized blue: Use electric blue #0085FC ONLY on one small rectangular front nameplate bezel near the bottom-left face of the box, textured with fine dense black printed letters and digits and a few tiny white characters. Everything else is bold #080808 brush strokes on flat #FBF9F7 paper.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY. Keep framing symmetrical and well-centered so a paired "opened" companion image can match this exact box geometry.
```

**3. `D2` · 剧场二「拆开记住」方案 A 重绘版（4:3，白昼 `#FBF9F7` — 必须把 `D1` 原图一并传给生图工具）**

```text
Content: one flat 4:3 horizontal editorial illustration paired directly with the supplied STRUCTURAL ANCHOR image (D1). It represents "opening the black box to see a neural network, academic paper drafts, and indented source code inside".
CRITICAL ALIGNMENT RULE: Keep the EXACT SAME matte-black rectangular enclosure from the structural anchor (D1) in the lower-center frame (~48–54% chassis width, wide quiet #FBF9F7 margins on all four sides) and the exact three-quarter angle. Now the hinged top lid is swung wide open upright (showing the matte charcoal-black brush-ink lid interior with two silver latch catches on the top rim), and the front wall folds gently forward-downward toward the front-left with the two front latches along its edge.
Visual hierarchy inside the opened box:
- Centerpiece (~70% weight — Neural Network): 2 to 3 staggered dimensional layers of crisp hand-inked circular neuron nodes connected by diagonal graph lines rising from the cavity; highlight ONLY ONE continuous forward pathway (active nodes and connecting edge band) in flat localized electric blue #0085FC.
- Left interior pocket (Academic Paper): 2 overlapping #FBF9F7 sheets with a small dog-ear corner tucked neatly inside the left pocket, rendered with bold shorthand double-column horizontal ink bars and ONE framed curve-chart sketch (no unreadable micro-text).
- Folded-down front flap interior (Source Code): one clean #FBF9F7 plate set on the folded front wall bearing loose hand-brushed indented ink code bars flanked by `{` and `}` braces, with ONE indented line highlighted in flat #0085FC.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE for heavy dry brushwork and ink weight; D1.png is STRUCTURAL ANCHOR ONLY so the closed (D1) and opened (D2) boxes align seamlessly when overlaid.
```

**4. `F0` · 夜章短片封面（16:9，炭黑夜章 Style B `#F5F3EB`）**

```text
Content: one flat 16:9 horizontal editorial illustration for a blog showcase cover representing "unscrewing an instrument to examine what sits inside".
Subject & visual pun: Draw a classic sturdy vintage pocket spyglass / compact brass-and-ink telescope lying cleanly horizontal across the center of the canvas (filling ~68% width, generous #F5F3EB margins all around). The middle barrel joint is unscrewed cleanly apart by a small gap, and emerging directly out of the parted cylinder barrel is an unrolled accordion scroll strip / folded schematic blueprint ribbon that fans gently upward and outward along the gap — the optical tube opens up into an organized technical diagram rather than mere glass lenses.
Localized blue: Use electric blue #0085FC ONLY on the center unfolded panel of that emerging schematic strip, filled with dense fine black printed letters and digits and a few white glyphs. Everything else uses heavy #080808 brush ink on flat #F5F3EB warm cream paper.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY; reference-material.png is an AUXILIARY CONCEPT EXAMPLE of an object smoothly continuing into an unexpected paper-like structure. Do not copy cassette or snail.
```

#### 第二批：夜章三栏补齐（`T1`、`T2`；`T3` 已完成）

**5. `T1` · 夜章三栏「读」（4:3，炭黑夜章 Style B `#F5F3EB`）**

```text
Content: one flat 4:3 horizontal editorial illustration representing "reading papers and source code deeply, step by step".
Subject & visual pun: Draw ONE thick hardcover book lying open on a flat #F5F3EB surface at a gentle front-facing angle. Resting neatly from the front paper up into the opened central V-gutter of the book is a simple wooden step-ladder; as the ladder climbs into the spine, the open folded pages themselves align cleanly like ascending architectural steps leading upward into the depth of the book — making reading look like climbing inside a structure. Keep the entire ladder and book cleanly centered with generous margins.
Localized blue: Use electric blue #0085FC ONLY on the middle rising central spread/step behind the top of the ladder, patterned with fine dense black printed letters and digits and a few white glyphs following the page curve. Everything else uses bold #080808 brush strokes on flat #F5F3EB cream paper.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY.
```

**6. `T2` · 夜章三栏「算」（1:1 正方，炭黑夜章 Style B `#F5F3EB`）**

```text
Content: one flat 1:1 square editorial illustration representing "untangling logic, debugging code and organizing chaos into straight order".
Subject & visual pun: Draw ONE clean heavy brush-ink fine-toothed wooden pocket comb upright in the middle of the frame. On the left side, a loose, unruly knot of thick black ink loops and messy scribbled lines feeds directly into the comb's teeth; passing seamlessly through the comb, the exact same strokes emerge cleanly on the right side as four perfectly straight, evenly spaced horizontal ink tracks. Keep the tangled side, comb, and combed parallel lines as ONE continuous connected silhouette centered inside ample #F5F3EB cream paper margins.
Localized blue: Use electric blue #0085FC ONLY on the rectangular grip spine of the comb itself, filled with dense fine black printed letters and digits and a few white characters. Zero extra props.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY.
```

**7. `T3` · 夜章三栏「写」（3:4 竖版，炭黑夜章 Style B `#F5F3EB`）— 已生成**

- 真实产物已归档至 `web/src/assets/story/incoming/T3.jpg`，并导出至 `web/src/assets/story/ink/trio-3-write.jpg` 与 `web/src/assets/story/ink/film-4.jpg`。无需再次生成。

#### 第三批：剧场一拼贴小卡（`C1`–`C6`，白昼 `#FBF9F7` — 画面极简大轮廓以保证缩略图清晰）

**8. `C1` · 推演抹平（4:3，白昼 `#FBF9F7`）**

```text
Content: one minimal flat 4:3 horizontal editorial illustration built to read clearly even at small thumbnail size (140px wide). Concept: "turning rough erasure drafts into clear ruled lines".
Subject & visual pun: Draw ONE classic wooden felt-backed board eraser angled slightly mid-sweep across center canvas. Behind its trailing bottom edge, a rough smeared ink swath narrows smoothly into three crisp parallel ruled lines trailing to the left — wiping turns messy drafts straight into clean order. Bold heavy #080808 brush outlines, minimal small lines, generous #FBF9F7 paper margins.
Localized blue: Use electric blue #0085FC ONLY on the rectangular wooden handle block along the top of the eraser, textured with fine dense black printed letters and digits and a few white characters.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY.
```

**9. `C2` · 试错与简化（1:1 正方，白昼 `#FBF9F7`）**

```text
Content: one minimal flat 1:1 square editorial illustration built to read clearly even at small thumbnail size (130px wide). Concept: "iterating a messy wire into one clear conclusion".
Subject & visual pun: Draw ONE large, heavy-stroke metal wire paperclip centered cleanly on #FBF9F7 paper. While its outer loop forms a bold recognizable paperclip, its inner bent wire tail springs cleanly up and turns into one sharp, confident handwritten checkmark / angled bracket extending softly above the top of the clip. Simple crisp silhouette with minimal clutter and wide quiet margins.
Localized blue: Use electric blue #0085FC ONLY on a small folded rectangular tab clipped inside the center body of the paperclip, patterned with fine dense black letters and digits and a few white glyphs.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY.
```

**10. `C3` · 走过的弯路（1:1 正方，白昼 `#FBF9F7`）**

```text
Content: one minimal flat 1:1 square editorial illustration built to read clearly even at small thumbnail size (130px wide). Concept: "detours and time spent debugging".
Subject & visual pun: Draw ONE chunky vintage round mechanical stopwatch / pocket timer in bold simple contours on #FBF9F7 paper. Instead of a short top stem loop, its thick winding cord extends cleanly upward into one single graceful tangled detour loop that winds back down into the crown — visibly showing the winding path taken before clicking back on track.
Localized blue: Use electric blue #0085FC ONLY across one clean quarter wedge inside the stopwatch dial, filled with fine dense black printed characters and digits and a few white glyphs; keep the rest of the watch dial crisp white paper and bold black hand/ticks.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY.
```

**11. `C4` · 深夜亮着的桌面（4:3，白昼 `#FBF9F7`）**

```text
Content: one minimal flat 4:3 horizontal editorial illustration built to read clearly even at small thumbnail size (150px wide). Concept: "late-night desk thinking turning steam into tidy lines of code".
Subject & visual pun: Draw ONE simple heavyweight ceramic desk mug resting calmly in the lower center of #FBF9F7 paper. Rising cleanly above the hot mug, two curling wisps of black brush-ink steam straighten horizontally mid-air into neat indented rectangular bar lines — like quiet paragraphs or clean lines of code floating softly out of the mug. Very simple silhouette, zero tiny details.
Localized blue: Use electric blue #0085FC ONLY on a neat horizontal band wrapped halfway down the side of the ceramic mug, textured with dense fine black printed letters and digits and a few white glyphs.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY.
```

**12. `C5` · 贴满批注的草纸（5:4，白昼 `#FBF9F7`）**

```text
Content: one minimal flat 5:4 horizontal editorial illustration built to read clearly even at small thumbnail size (140px wide). Concept: "clipping rough thoughts into clear index bookmarks".
Subject & visual pun: Draw ONE classic wooden spring clothespin standing vertically in the upper center on #FBF9F7 paper, pinching the top seam of a crisp folded index card. Below the pinch, the folded card fans open cleanly downward into three stepped, angled bookmark flags. Heavy simple brush strokes, spacious margins.
Localized blue: Use electric blue #0085FC ONLY on the center front stepped bookmark flag of the card, textured with fine dense black letters and digits and a few white glyphs.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY.
```

**13. `C6` · 留档收存（5:4，白昼 `#FBF9F7`）**

```text
Content: one minimal flat 5:4 horizontal editorial illustration built to read clearly even at small thumbnail size (140px wide). Concept: "archiving finished experiments and notes cleanly for future reference".
Subject & visual pun: Draw ONE upright archival box file / sturdy cardboard magazine holder at a clean three-quarter angle on #FBF9F7 paper, featuring its round finger-pull ring on the front spine. Rising steadily upward out of its open top, the packed file dividers step outward cleanly like an ascending miniature staircase of tidy tabs — turning storage into something easy to climb back through later.
Localized blue: Use electric blue #0085FC ONLY on one pulled front spine label tab of the archive box, textured with fine dense black printed letters and digits and a few white glyphs.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY.
```

---

## 七、重导出与验收 Runbook

更新 `web/src/assets/story/incoming/` 原图或调整抠图参数后，按下面顺序验证：

### 1. 导出透明物件并肉眼验图
```bash
cd /Users/hannn/Documents/yingmo
python3 web/scripts/images/calibrate-ink-story.py
```
- 确认控制台输出 **Exported 19 files**（18 个透明 RGBA `.webp` + 1 个不透明 `hero-study.jpg`），`Pending slots: None`，且 `H1` 打印 **`1:1_safe=PASS`**；
- 检查轮廓边缘无白毛刺、`wire_open`/`holes_*` 镂空正常、内部 `#FAF8F0` 实体纸白完整。

### 2. 代码联动要点
1. `web/src/ui/Primitives.jsx` + `web/src/styles/story.css`：已保留 `CameraSticker` 并在首屏接入 `NibSticker`；
2. `web/src/styles/story.css`：维护无框 `[data-illustration]` 轮廓柔影、悬停轻抬与全纸面 `.story-chapter` 配色；
3. `web/src/motion/story-motion.js`：`setupFilms()` 判断 `[data-paper-stage]` 渲染暖纸舞台与暗色取景框；
4. `web/src/pages/WelcomePage.jsx`：导入 `web/src/assets/story/ink/*.webp`，保持 `splitIlluminatedTokens` 标点防折行；
5. `api/app/share_preview.py`：保持 `HOME_PHOTO` 指向 `hero-study.jpg`。

### 3. 全套构建、接口、分享与视觉截图验收
```bash
# 前端构建与包体预算 + 后端全部测试
cd /Users/hannn/Documents/yingmo/web && npm run check
cd /Users/hannn/Documents/yingmo/api && .venv/bin/pytest -q

# 启动本地前后端后，跑截图矩阵与首页双剧场胶片条（产出放 qa-output/b4-5-paper/，不提交）
cd /Users/hannn/Documents/yingmo/web
node scripts/qa/shoot.mjs
```
- 截图矩阵必须覆盖：**1440×900 与 390×844（浅色 & 深色均保持全暖纸）**、**剧场一与剧场二胶片条**（验证行首无孤立逗号、6 枚悬浮小物无方框、D1→D2 同视角切换无透底与遮挡）、**主章节 `.story-chapter` 短片封面态（播放键在右下角）与展开播放第 1 / 第 3 镜（暖纸舞台 + 悬浮药丸底栏）**、**三栏「读 / 算 / 写」无框实体物件与炭黑巨字收尾胶囊**、**390 宽手机端无横向滚动**；
- 分享预览 `curl` 验真：用普通 UA 和 `MicroMessenger` UA 请求 `/`，检查 `<title>`、`og:description` 与两种 `og:image` 的顺序；确认横版与微信方裁缩略图均包含完整 `H1` 主体。

---

## 历史图片归档说明

- `web/src/assets/story/demo/`：B4 期间暂用的 13 张 `paper-story-ui` 暖调胶片参考图；
- `web/src/assets/story/` 根目录旧文件（`hero-desk.jpg`、`two-views-desk.jpg`、`film-camera.jpg`、`two-views-ink-bear.jpg` 等）：除了三尊作者灰泥像（`author-clay.jpg`、`author-clay-code.jpg`、`author-clay-done.jpg`）继续用于首页底部人物段外，其余旧桌面照片在确认全套 `ink/` 切换上线稳妥后可再决定清理；
- `web/scripts/images/compose-screen.py` 与 `hero-shot.json`：原用于 D1 电脑屏幕透视合成，随 D-041 改用粗墨双视角黑盒对照后保留备查，不再作为首页换图必需步骤。
