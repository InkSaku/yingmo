# 真实摄影、暗房动效与无图纯排印兜底（Photography, Motion & Fallbacks）

本手册规范公开阅读站中实拍图片的鉴权接入、暗角保护、双槽柔焦状态机以及所有无图/异常场景的纯排印兜底做法。

---

## 1. 实拍图片的鉴权与过滤边界（D-040 & D-071）

1. **禁止裸挂图片接口路径**：所有 `/api/v1/uploads/images/<public_id>` 与 `/thumbnail` 均要求有效登录读者的 Bearer Token，直接塞进 `<img src="...">` 会返回 `401`。
   - 单图展示使用 `useImage(path)`（`web/src/data/useImage.js`）或 `<PublicImage media={...} />`（`web/src/media/PublicImage.jsx`）。
   - 即将切换的相邻图版（如年度首张封面、轮播下一帧）调用 `preloadImage(path)`（`web/src/media/imageCache.js`），共享最多 4 路并发与 10 分钟内存缓存，退出登录时自动吊销全部 Blob URL。
2. **只收真实实拍照片**：公开页面的封面、图版与相册必须复用后端 `public_album_images()` 规则，严格排除 `is_illustration=True`（旧版粗墨插画）与 `notebook-image-%`（Jupyter 导入图表）；同时严格遵守 `post.show_location` 隐私开关。
3. **本地原型与演示选图**：构建 HTML 原型或种子数据时，一律从真实摄影目录 `/Users/hannn/Documents/static_images_converted` 取图，严禁自造几何色块假图或矢量漫画。

---

## 2. 暗角保护公式（确保实拍叠字对比度 ≥ 5.5:1）

真实照片往往包含明亮的天空、海面、雪地或白墙。凡在全出血照片上叠印 `#F5F1E8` 暖白文字（顶部书眉 + 底部标题/版记），必须叠一层 `pointer-events: none` 的**多段非线性渐变暗角**，绝不用单段生硬黑块：

```css
.mono-photo-scrim {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background:
    linear-gradient(to bottom,
      rgb(10 9 7 / 56%) 0%,
      rgb(10 9 7 / 20%) 14%,
      transparent 28%),
    linear-gradient(to top,
      rgb(10 9 7 / 88%) 0%,
      rgb(10 9 7 / 62%) 18%,
      rgb(10 9 7 / 24%) 38%,
      transparent 62%);
}
```

---

## 3. 双槽无闪烁暗房柔焦状态机（React 标准模板）

在 `/archive` 悬停切封面或首页方案 B 点选刻度切图时，单 `<img src={url}>` 直接换地址会产生瞬间黑闪，快速划过还会引发异步竞态覆盖。必须采用**双槽（Slot A / B）解码确认后再翻转激活槽**的状态机（完整生产实现见 `web/src/pages/ArchivePage.jsx` 的 `ArchiveCoverPlate`）：

### 核心工作机制
1. `useImage(photoPath)` 解析出当前目标 `resolvedUrl`（严格校验 `loaded?.path === photoPath` 过滤过期响应）。
2. 当 `resolvedUrl` 与当前激活槽 URL 不同时，将其写入**待机槽**并标记 `pending = { slot: nextSlot, url: resolvedUrl }`，此时旧激活槽仍保持 `.is-visible` 满屏显示，**零黑闪**。
3. 待机槽 `<img>` 完成解码（触发 `onLoad` 或在 `useEffect` 中检测到缓存命中 `img.complete && img.naturalWidth > 0`）后，经一帧 `requestAnimationFrame` 将 `active` 切到新槽并清空 `pending`。
4. 新槽从 `opacity: 0; transform: scale(1.035); filter: blur(5px)` 按 `--mono-ease-lens` 落定至清晰原图：
   ```css
   .mono-lens-img {
     position: absolute;
     inset: 0;
     inline-size: 100%;
     block-size: 100%;
     object-fit: cover;
     opacity: 0;
     transform: scale(1.035);
     filter: blur(5px);
     transition:
       opacity .58s var(--mono-ease-lens),
       transform .95s var(--mono-ease-lens),
       filter .62s var(--mono-ease-lens);
   }
   .mono-lens-img.is-visible {
     opacity: 1;
     transform: scale(1);
     filter: blur(0);
   }
   ```
5. 当 `photoPath` 为 `null`（进入无实拍年份或空境）时，`active` 置 `null`，两槽平滑隐去，露出底下素雅炭黑布面底板。

---

## 4. 两级「无图纯排印体面兜底」规范（彻底取代旧线稿插画）

### 兜底一级：素黑布面纯排印书封（用于对开左页、宽幅封面无实拍时）
- 底板采用微妙径向微光炭黑，模拟精装书亚麻布封皮：
  ```css
  background:
    radial-gradient(ellipse at 26% 18%, rgb(245 241 232 / 5.5%) 0%, transparent 56%),
    linear-gradient(160deg, #161513 0%, #0b0a09 100%);
  ```
- 仅在底部排印卷号（`/01` 或 `/—`）、大号 `Instrument Serif` 年份/标题、三行暖白版记与年份印记，绝不渲染破损图标或空框。

### 兜底二级：暖纸纯排印版权声明页（用于 404、空列表、空筛选、断网报错）
- **全面撤下旧版 `EmptySpread` 中的 `notes-empty.webp`、`load-error.webp`、`album-empty.webp` 粗墨插画**。
- 版式结构（左对齐或偏心单栏 `max-inline-size: 34rem`）：
  1. 顶部 `Instrument Serif` 斜体微眉或大号状态码（如 `404`、`Empty Folio`、`Signal Paused`，报错态用 `--mono-danger`）。
  2. 清瘦 `Noto Serif SC 300` 主标题（一句话说清现状，不卖萌、不堆砌修辞）。
  3. `Noto Serif SC 300/400` 简短说明（1–2 行）。
  4. 动作行：最多 1 枚 `.mono-btn-solid` 直角纯墨主钮 + 1 条 `.mono-link` 细下划线退路，右侧或文末落一枚 `14px` **菱形五点书花**。

### 特区准入：零底框暖墨极简线稿（D-093 / D-094 / D-095 绝对边界）
- **仅限无图功能门厅与空/错态**：账号认证页（`/login` `/register` `/forgot-password` `/verify-email` `/reset-password`）、搜索空境与异常态（`/search`）以及经确认的 `404` / 断网报错；**严禁越界进入任何内容与摄影页**（`/`、`/posts*`、`/notes*`、`/album`、`/archive`、`/categories`、`/tags`、`/about`、`/studio/*`），坚决贯彻「实拍在场，线稿绝不登场」。
- **驯化铁律**：必须剥掉一切中明度彩底色卡（灰蓝/橄榄绿/烟粉/大块陶土底）、圆角框与边框，以瘦笔触开放单线（`currentColor`，不填白底、保留格式塔气口）直接落在大片 `#FBFAF6` / `#141413` 留白纸面上；至多保留 **1 处极小无描边赤陶点**（浅 `#CF7557` / 深 `#D98364`），且严禁该色泄露至任何 UI 按钮、边框、高亮或文字。站内书眉与 Favicon 始终保持绝对单色 `currentColor`。

---

## 5. 减弱动态硬性降级（`prefers-reduced-motion: reduce`）

每一个公开页面样式文件末尾必须包含减弱动态归零规则：
- 清空所有 `transition` 与 `animation`（包括打字机闪烁光标与加载脉冲）。
- 清空 `.mono-lens-img` 的 `filter: blur(...)` 与 `transform: scale(...)`，确保切图直接瞬切且零模糊残留。
- 程序化滚动（如 `scrollIntoView`）检测 `matchMedia('(prefers-reduced-motion: reduce)').matches` 为真时一律传 `behavior: 'auto'`。
