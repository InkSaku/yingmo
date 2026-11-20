# 首页：故事线、分镜与图片清单（B1）

首页 `/` 的唯一依据。改文案、换图、调剧场之前先改这里，再改 `web/src/pages/WelcomePage.jsx`。方法照 `paper-story-ui` 的 `references/narrative.md`（故事线）、`choreography.md`（分镜）、`imagery.md`（图像）。

## 为什么重写

原版 demo 让人惊喜，靠两样真东西：

- **一个标志物反复出现**：那台双镜头相机先是首屏标题旁的贴纸，再出现在首屏照片的餐桌上，最后在夜章短片里占满画面。读者一路看到的都是同一件东西。
- **人是真的**：底部三尊黏土半身像照着三位创始人塑的。

映墨照搬样板时，把样板的占位也一起搬了过来：笔记本贴纸是样板虚构品牌的道具，三个灰色小人是样板的占位图，照片是别人家孩子玩儿童产品的参考图（720px，放大后发虚）。页面讲的不是映墨，也不是作者。

这次改成（D-038）：

- **标志物**：一台旁轴胶片相机（映：拍照片）和一滴墨（墨：写文字）。
- **照片**：全部 AI 生成的暖调胶片照片，内容是作者的书桌、做东西的过程和这台相机。
- **人物**：只放作者一个人。作者用一只灰泥黏土小家伙当化身，不露本人的样子（D-038 变更）。
- **主题**：做东西和技术。

## 三问

- **唯一任务**：让第一次来的人知道这是谁的博客、写什么，然后读到最新的一篇。
- **首屏三样**：「拍下来 / 再写清楚」锁排加相机贴纸、一句副标题、书桌与相机的首屏大图。
- **其余去处**：两个剧场（留下来；看到的 / 记得的）、夜章（为什么、短片、三栏、巨字收尾）、最新文章、作者黏土像、画板，都随滚动可达。页头导航放「文章」「相册」，页面做好一个加一个。

## 故事线（文案）

作者已同意照这份稿子先上线，看着整页再改。

| # | 段落 | 文案 |
|---|---|---|
| — | 字标第三行 | 一个人的博客（原来是「朋友记录」） |
| — | 悬浮胶囊 | 读最新的文章 → |
| ① | 首屏锁排 | 拍下来 ［相机贴纸］ / 再写清楚 |
| ① | 副标题 | 映墨是我的博客。做东西的时候随手拍几张，做完了，把过程写清楚。 |
| ② | 信念句（剧场一，逐字点亮） | 做出来的东西会被看见，做的过程却很快被忘掉。映墨留着那些照片、草稿和走过的弯路。 |
| ③ | 对照（剧场二） | 小标：同一张照片，两种看法 · 切换钮：看到的 / 记得的 |
| ③ | 角标 A / 说明 A | 上午 9:20 · 书桌 · 第一版上线 / 别人看到的，是一个打开就能读的网页。 |
| ③ | 角标 B / 说明 B | 做的时候 · 三个星期 / 我记得的，是改了七遍的字距和熬过的三个晚上。映墨把两种样子都写下来。 |
| ④ | 衬线换气 | 每一篇都从一张照片开始。做的时候拍下来，做完以后写成文字。很久以后再翻，能看见自己是怎么一点点学会的。 |
| ⑤ | 宣言一 | 标签：为什么自己做 · 网站也是我做的东西。 · 映墨的每一页都是自己写的代码。〈压低〉没有平台，没有推荐，没有阅读数，〈/压低〉只有写完的文章和拍下的照片。 |
| ⑤ | 宣言二 | 标签：为什么公开 · 写给以后的自己，也写给路过的人。 · 踩过的坑写清楚，下一个人就能绕过去。谁都能读，不用登录。 |
| ⑥ | 短片 | 认识 / 映墨 · 01 / 拍下来 · 02 / 写清楚 · 03 / 留下来 · 04 / 谁都能读 |
| ⑦ | 三栏 | **做**：一个周末做完的小东西，也有做了一年还没做完的。 · **拍**：做的时候拍下来：书桌、屏幕、回家的路。 · **写**：把过程写清楚，代码、踩过的坑和改过的念头都在。 |
| ⑧ | 巨字收尾 | 去读 ［胶囊：最近写完的几篇 →］ 映墨 |
| ⑧ | 小字注脚 | 不定期更新，写完一篇算一篇。写错的地方会在原文里改，并写明改了什么。 |
| — | 最新文章 | 标题：最近写的 · 列表按发布时间倒序，每篇有标题、日期、摘要、封面缩略图；底部「再往前翻」继续加载 |
| ⑨ | 人 | 标题：一个人。〈灰〉慢慢做。〈/灰〉 · 名字：映墨的作者 · 身份：写代码，也拍照片 · 简介：映墨原来是给几个朋友用的记录空间，做着做着发现，自己最想要的只是一个安静写字的地方。相信慢一点做出来的东西，更经得起重读。照片里这只黏土小家伙替我出镜。 · 图片 alt：一只灰色黏土小家伙抱着肚子坐着，是作者的化身 |
| ⑩ | 画板 | 画下你最近在做的东西。 · 小字：按住拖动就能画，保存只存在你自己的电脑上。 |
| — | 页脚 | © 映墨 2026 · 为什么 / 最近写的 · 代码和字都是自己写的 |

**巨字收尾的胶囊**（D-036 留的问题）：不再是表单，是去最新文章的入口。点它平滑滚到「最近写的」；悬浮胶囊滚到这里时收进它里面。

**最新文章的位置**：紧接夜章之后，回到纸面。顺序是夜章 → 最近写的 → 人 → 画板与页脚，所以胶囊跳过去很近。

## 剧场分镜

两个剧场都沿用样板已有的场景和节拍，只换内容。

### 剧场一「留下来」（点亮 + 拼贴，270vh）

一句话：做的过程里有很多瞬间，映墨把它们留下来。

| 节拍 | 进度 | 主动作 | 配角 | 读者在读 | 物理隐喻 |
|---|---|---|---|---|---|
| 空场 | 0–.03 | （静止） | — | — | — |
| 第一句 | .03–.28 | 第一句逐字点亮 | C1–C3 依次落在四周 | 第一句 | 从信封里倒出几张洗好的照片 |
| 第二句 | .28–.78 | 第二句逐字点亮 | C4–C6 依次落下 | 第二句 | 同上 |
| 停顿 | .78–1 | （静止） | 照片轻漂 | 整句 | — |

### 剧场二「看到的 / 记得的」（灯箱交换，300vh）

一句话：同一张照片，别人看到的是做好的网页，作者记得的是做的过程。

| 节拍 | 进度 | 主动作 | 配角 | 读者在读 | 物理隐喻 |
|---|---|---|---|---|---|
| 入场 | 0–.20 | D1 从下方放大到中央 | 说明 A 在 .07 后出现 | 小标 | 把照片放到灯箱上 |
| 读看到的 | .20–.40 | （静止） | 说明 A 在 .35–.40 淡出 | 说明 A | — |
| 交换 | .40–.78 | 两张图沿弧线互换 | 角标 A 退场，角标 B 进场 | 无（看图） | 用手在灯箱上挪照片 |
| 读记得的 | .78–1 | （静止） | 说明 B 在照片落定后淡入 | 说明 B | — |

宽屏保留侧边说明。1320px 及以下把两段说明放在照片下方的同一行，按各自的节拍出现。

「看到的」用 D1。照片里笔记本电脑的屏幕是映墨的首屏，由 `web/scripts/images/compose-screen.py` 把真实截图透视贴上去，见下文「已使用的图片」。

「记得的」是同一张 D1 加一层手写蜡笔批注（SVG，`#ps-crayon`）。先看清桌上的相机和屏幕，再看到圈与「×7」。其余笔迹用较细、较淡的线。SVG 用 `viewBox="0 0 400 300"`，与 D1 的 4:3 一致，下面的坐标都在这个坐标系里。

| 批注 | 位置 | 画法 |
|---|---|---|
| 圈出第二行标题，旁边写「×7」 | 屏幕上「再写清楚」约在 x 263–342、y 120–137 | 细黄线手圈一笔，留一点开口。「×7」贴着圈的右上角，落在屏幕外 |
| 箭头：屏幕里的相机 → 桌上的相机 | 屏幕里首屏照片约在 x 183–343、y 140–199；桌上的相机约在 x 52–123、y 177–231 | 淡蓝细线从屏幕左下角附近弯到相机上方，箭头小一些 |
| 月亮和「2:40」 | 左上角窗户处，约 x 20–75、y 18–60 | 细线勾出小弯月，旁边手写「2:40」 |
| 咖啡计数 | 马克杯约在 x 83–147、y 154–207，计数画在杯子上方 | 四道短线加一道斜线（第五杯），用淡墨色 |
| 红色虚线 | 从屏幕上首行标题左侧（约 x 187、y 108）拖到屏幕上的相机贴纸 | 红色虚线 `stroke-dasharray="2 12"`，表示改过的位置 |

批注只画在「记得的」这一张上；屏幕区域（四角约 (181,86)、(351,87)、(347,201)、(175,192)）里只画圈和虚线，不盖住标题文字。

## 图片清单

作者用 GPT 生成，生成好的原图放进 `web/src/assets/story/incoming/`（文件名用下表的编号，如 `H1.png`），由我统一裁切、调色、压缩后替换。

下面的提示词已经把这三段拼好了，整段复制就能用。

**统一画风**：

```text
candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones,
shallow depth of field, fine film grain, slightly faded highlights, lived-in home,
nobody looking at the camera, no text, no logos, no brand names
```

**同一台相机**（凡是出现相机的图都用这段描述，和贴纸是同一台）：

```text
a small black compact rangefinder film camera (single lens slightly left of center ringed in silver, small rectangular viewfinder window at the top right, tiny red light on the front)
```

**同一张书桌**：`a light oak desk by a large window`。

生成时选最大的横图（1536×1024）或方图；首屏和短片封面若能放大到 2800px 宽更好（Retina 上不发虚）。

| 编号 | 位置 | 比例 | 画面 |
|---|---|---|---|
| **H1** | 首屏大图 | 16:9 | 书桌一角：相机、笔记本电脑、草图、茶，一双手在打字 |
| **F0** | 夜章短片封面 | 16:9 | 相机特写，深炭灰底（对应原版夜章的相机特写） |
| **B1** | 人物 | 1:1 白底 | 作者的黏土半身像 |
| **D1** | 剧场二 | 4:3 | 笔记本电脑屏幕上是做好的网页，旁边是相机 |
| **T1** | 三栏「做」 | 4:3 | 双手在工作台上组装一个小装置 |
| **T2** | 三栏「拍」 | 1:1 | 从肩后看，有人举起相机拍街角 |
| **T3** | 三栏「写」 | 3:3.8 竖 | 夜里台灯下的笔记本电脑和手写笔记 |
| **C1** | 拼贴 | 4:3 | 焊一块小电路板 |
| **C2** | 拼贴 | 1:1 | 相机放在窗台上 |
| **C3** | 拼贴 | 1:1 | 纸上的网页草图、橡皮屑和尺子 |
| **C4** | 拼贴 | 4:3 | 深夜屏幕的光照着书桌 |
| **C5** | 拼贴 | 5:4 | 墙上贴着打印的照片和便签 |
| **C6** | 拼贴 | 5:4 | 黄昏走回家的街，背影 |
| **F1** | 短片 01 拍下来 | 16:9 | 手拿相机，对着桌上做了一半的东西 |
| **F2** | 短片 02 写清楚 | 16:9 | 在笔记本上写过程，相机在旁 |
| **F3** | 短片 03 留下来 | 16:9 | 一盒洗好的照片和一本手账 |
| **F4** | 短片 04 谁都能读 | 16:9 | 有人在窗边用手机读文章，侧面 |

### 提示词（每段整段复制即可）

**H1 · 首屏大图**

```text
a small black compact rangefinder film camera (single lens slightly left of center ringed in silver, small rectangular viewfinder window at the top right, tiny red light on the front) resting on a light oak desk by a large window next to an open silver laptop showing a code editor, a small notebook with pencil sketches of a web page layout, a white mug of tea, morning side light from the window, a person's hands typing at the edge of the frame, wide 16:9 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**F0 · 夜章短片封面**

```text
close product photograph of a small black compact rangefinder film camera (single lens slightly left of center ringed in silver, small rectangular viewfinder window at the top right, tiny red light on the front) on a dark charcoal fabric surface, soft light from the left, dark blurred background, matte textures, wide 16:9 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**B1 · 人物**（先上传一张自己的正面照，再发这段）

```text
Turn the person in this photo into a matte grey clay sculpture bust, head and shoulders, hand-sculpted with visible tool marks, calm neutral expression, studio lighting from the left, soft shadow on the ground to the right, pure white seamless background (#FFFFFF), centered, the bust fills about 55% of the frame, product photography, no text
```

**D1 · 剧场二**

```text
an open silver laptop on a light oak desk by a large window showing a finished minimal blog homepage with a cream background and one large black headline, a small black compact rangefinder film camera (single lens slightly left of center ringed in silver, small rectangular viewfinder window at the top right, tiny red light on the front) beside it, a mug, morning light, seen slightly from above, the laptop screen large and centered in the frame, 4:3 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**T1 · 三栏「做」**

```text
close-up of hands assembling a small wooden electronics gadget on a workbench, a soldering iron, small screws in a tin, warm desk lamp light, 4:3 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**T2 · 三栏「拍」**

```text
over-the-shoulder view of a person raising a small black compact rangefinder film camera (single lens slightly left of center ringed in silver, small rectangular viewfinder window at the top right, tiny red light on the front) to photograph a quiet street corner at golden hour, the person seen from behind, square composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**T3 · 三栏「写」**

```text
a laptop with a dark text editor and a handwritten notebook under a warm desk lamp at night, a pencil, an empty mug, quiet room, vertical portrait composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**C1 · 拼贴**

```text
hands soldering a small green circuit board, a wisp of smoke, warm lamp light, 4:3 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**C2 · 拼贴**

```text
a small black compact rangefinder film camera (single lens slightly left of center ringed in silver, small rectangular viewfinder window at the top right, tiny red light on the front) on a white windowsill in late afternoon light, a plant leaf in the corner, square composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**C3 · 拼贴**

```text
a pencil sketch of a web page layout on paper, eraser crumbs, a metal ruler, top-down view, square composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**C4 · 拼贴**

```text
a laptop screen glowing on a desk at night, a small desk lamp, a half-empty glass of water, dim warm room, 4:3 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**C5 · 拼贴**

```text
printed photos and handwritten notes taped on a wall above a desk, washi tape, soft daylight, 5:4 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**C6 · 拼贴**

```text
a person walking home on a quiet city street at dusk, seen from behind, a camera strap over the shoulder, 5:4 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**F1 · 短片 01 拍下来**

```text
a hand holding a small black compact rangefinder film camera (single lens slightly left of center ringed in silver, small rectangular viewfinder window at the top right, tiny red light on the front) to photograph a half-finished circuit board on a light oak desk by a large window, morning light, wide 16:9 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**F2 · 短片 02 写清楚**

```text
hands writing notes in a small notebook beside a small black compact rangefinder film camera (single lens slightly left of center ringed in silver, small rectangular viewfinder window at the top right, tiny red light on the front) and a laptop, warm lamp light in the evening, wide 16:9 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**F3 · 短片 03 留下来**

```text
a wooden box of printed photographs and a worn notebook on a shelf, soft daylight, wide 16:9 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**F4 · 短片 04 谁都能读**

```text
a person reading on a phone by a window in the morning, seen from the side, a cup of coffee, wide 16:9 landscape composition, candid 35mm film photograph, Kodak Portra 400, soft natural light, warm muted tones, shallow depth of field, fine film grain, slightly faded highlights, lived-in home, nobody looking at the camera, no text, no logos, no brand names
```

**先做哪几张**：H1、F0、B1 最要紧，首屏、夜章和人物段马上就能立起来；然后 D1 和 T1–T3；拼贴 C1–C6 与短片 F1–F4 最后。

**生成后挑图**：

- 相机要像贴纸：单镜头偏左、右上有取景窗、正面一个小红点。
- 人物不看镜头，画面里没有可读的品牌字。
- 屏幕上的字可以是乱码，但不要有明显的错乱图形。
- 黏土像背景必须是纯白，四角没有灰影（页面用 multiply 叠在纸上，灰底会留下方框）。

## 已使用的图片

2026-11-19 完成首批图片。2026-11-20 补齐短片四镜并更新首屏大图。下表的导出文件都在 `web/src/assets/story/`。

| 编号 | 文件 | 尺寸 | 说明 |
|---|---|---|---|
| H1 | `hero-desk.jpg`、`hero-desk-1360.jpg` | 2800×1575、1360×765 | 在原首屏构图上增强细节并导出两种尺寸，浏览器按显示宽度与像素密度选图 |
| F0 | `film-camera.jpg` | 1365×768 | 夜章短片封面 |
| D1 | `two-views-desk.jpg` | 1200×896 | 剧场二。电脑屏幕已合成映墨首屏，以后改版后重跑合成脚本 |
| T1 | `trio-make.jpg` | 1195×896 | 三栏「做」 |
| T2 | `trio-shoot.jpg` | 900×900 | 三栏「拍」 |
| T3 | `trio-write.jpg` | 848×1074 | 三栏「写」 |
| C1–C6 | `collage-solder.jpg`、`collage-camera.jpg`、`collage-sketch.jpg`、`collage-night.jpg`、`collage-wall.jpg`、`collage-walk.jpg` | 长边 640 | 剧场一的拼贴，顺序与比例同上文（4:3、1:1、1:1、4:3、5:4、5:4） |
| B1 | `author-clay.jpg` | 1200×1200 | 作者的黏土化身，纯白底，主体约占 60% 高度，用 multiply 叠在纸上 |
| F1–F4 | `film-1-shoot.jpg`、`film-2-write.jpg`、`film-3-keep.jpg`、`film-4-read.jpg` | 1600×900 | 拍桌上的电路板、写手记、收存照片、窗边读文章 |

`source/two-views-desk-raw.jpg` 是 D1 的原图，只给合成脚本用，页面不引用。

**剧场二的屏幕合成**（首屏文案和图片换好之后做，以后首屏改版也重跑）：

```bash
cd web
node scripts/qa/shoot.mjs scripts/images/hero-shot.json
../api/.venv/bin/python scripts/images/compose-screen.py ../qa-output/screen/hero-screen.png
```

第一条在开发服务器上截 1440×900 的首屏（减少动态），第二条把截图按量好的屏幕四角透视贴进 D1，调成照片里屏幕的暖白，输出覆盖 `two-views-desk.jpg`。

## 做完的检查

- 截图矩阵：1440 × 900 与 390 × 844，浅色与深色（首页固定昼—夜—昼）。
- 两个剧场跑胶片条：0% 是安静的开始，每帧只有一个主要的东西在动，最后两帧几乎相同。
- 手机：首屏第二行一行排完；拼贴在手机上隐藏两张；剧场二的说明不被底部胶囊挡住。
- 高分屏加载 2800px 的首图，窄屏可加载 1360px 的首图。
- 窄屏短片的控件位于画面上下方。收起时播放控件退出 Tab 顺序，Esc 关闭后焦点回到播放入口。
- 短片暂停时停止画布的逐帧绘制，拖动进度或调整窗口大小时重绘当前画面。
