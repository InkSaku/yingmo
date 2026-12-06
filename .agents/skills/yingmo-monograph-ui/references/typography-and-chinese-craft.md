# 排印建筑学与中文画册手艺（Typography & Chinese Craft）

为什么许多双语设计在英文下极其惊艳，一换中文就瞬间平庸甚至显土？本手册把 `/archive` 与首页方案 B 验证成功的**中文画册排印密码**拆解为可精确复现的工程参数。

---

## 1. 四族字体职责与按需加载

| 角色 | CSS 变量与字体栈 | 允许字重 | 职责边界 |
| --- | --- | --- | --- |
| **人文宋体** | `--mono-serif: 'Noto Serif SC', 'Songti SC', 'Source Han Serif SC', Georgia, serif` | **`200` / `300` / `400`**（极少 `500`） | 一切中文展示大字、刊头、文章标题、正文、目录、按钮与导航。**公开页严禁加载或声明 `700 / 900`** |
| **西文细衬线** | `--mono-num: 'Instrument Serif', Georgia, serif` | `400` / `400 italic` | 品牌斜体 `Yingmo.`、大年份 `2026`、卷号 `/03`、目录序号 `01/`、大状态码 `404`、英文诗意短副标。**绝不用来排中文** |
| **精密等宽** | `--mono-code: ui-monospace, 'SF Mono', Consolas, monospace` | `400` / `500` | 纵列对齐日期 `11.26`、12 月检字尺 `01–12`、年份跨度 `2024—2026`、路由路径 `/posts`、随记 `+` 前缀与行内代码。全程开启 `font-variant-numeric: tabular-nums` |
| **界面无衬线** | `--mono-sans: 'Plus Jakarta Sans', 'PingFang SC', 'HarmonyOS Sans SC', system-ui, sans-serif` | `400` / `500` | 仅作长段纯英文界面提示或系统兜底 |

### React 自托管按需分片导入（`@fontsource`）
- 全站入口 `web/src/main.jsx` 已常驻：`@fontsource/instrument-serif/latin-400.css`、`latin-400-italic.css`、`@fontsource/noto-serif-sc/400.css`。
- 用到极细展示大字的异步页面组件（如 `ArchivePage.jsx`、新版 `WelcomePage.jsx`、`PostsPage.jsx`）在各自顶部按需引入：
  ```js
  import '@fontsource/noto-serif-sc/200.css'
  import '@fontsource/noto-serif-sc/300.css'
  ```
  `@fontsource` 已按 `unicode-range` 自动拆分为百余个几 KB 的小分片，浏览器只下载页面实际出现的汉字子集，保证首屏包体预算零膨胀。

---

## 2. 字重重力反转阶梯（8 级标准字阶）

```css
/* 1. 封面大年号 / 状态大码（如 /03 2026、404） */
.mono-t-year {
  font-family: var(--mono-num);
  font-size: clamp(3.8rem, 6.4vw, 5.9rem);
  font-weight: 400;
  line-height: .86;
  letter-spacing: -.025em;
}

/* 2. 宽幅暗房扉页标题（如首页站名「映墨」） */
.mono-t-hero-cn {
  font-family: var(--mono-serif);
  font-size: clamp(2.8rem, 6vw, 5.5rem);
  font-weight: 200;
  line-height: 1.08;
  letter-spacing: .04em;
}

/* 3. 悬停预览 / 文章卷首展示标题 */
.mono-t-display-cn {
  font-family: var(--mono-serif);
  font-size: clamp(1.95rem, 3.1vw, 2.9rem);
  font-weight: 200;
  line-height: 1.2;
  letter-spacing: .02em;
  text-wrap: balance;
}

/* 4. 页面单行刊头 H1（归档 / 文章 / 随记 / 相册 / 分类 / 标签 / 搜索 / 关于） */
.mono-t-h1 {
  font-family: var(--mono-serif);
  font-size: clamp(2.6rem, 4.3vw, 4rem);
  font-weight: 300;
  line-height: 1;
  letter-spacing: .04em;
}

/* 5. 年度卷标 / 章节二级标题 H2 */
.mono-t-h2 {
  font-family: var(--mono-num), var(--mono-serif);
  font-size: clamp(1.6rem, 2.2vw, 2rem);
  font-weight: 400;
  line-height: 1.08;
  letter-spacing: -.01em;
}

/* 6. 目录与列表篇名（自动兼容 42+ 字超长标题降阶） */
.mono-t-entry {
  font-family: var(--mono-serif);
  font-size: clamp(1.32rem, 1.9vw, 1.8rem);
  font-weight: 300;
  line-height: 1.32;
  letter-spacing: .015em;
  overflow-wrap: anywhere;
  text-wrap: pretty;
}
.mono-t-entry[data-long="true"] {
  font-size: clamp(.98rem, 1.25vw, 1.15rem);
  line-height: 1.68;
  max-inline-size: 31em;
  padding-block-start: 2px;
}

/* 7. 精装内文阅读正文 */
.mono-t-prose {
  font-family: var(--mono-serif);
  font-size: clamp(1.02rem, 1.08vw, 1.08rem);
  font-weight: 400;
  line-height: 1.88;
  max-inline-size: 38em;
  color: var(--mono-body);
}

/* 8. 眉行与功能刻度（硬底线 ≥ 0.71rem = 11.4px） */
.mono-t-kicker {
  font-family: var(--mono-serif);
  font-size: clamp(.8rem, .95vw, .88rem);
  font-weight: 300;
  letter-spacing: .03em;
  color: var(--mono-muted);
}
.mono-t-meta {
  font-family: var(--mono-code);
  font-size: .72rem; /* 绝不低于 0.71rem */
  font-variant-numeric: tabular-nums;
  color: var(--mono-muted);
}
```

---

## 3. 中文细节洁癖五条

1. **纯正中文日次（拒绝同义反复）**：
   - 在文章/目录眉行，统一使用清瘦中文日次函数（`十一月二十六日`、`五月三日`），与后面的分类/地点用全角间隔号 ` · ` 连接：`十一月二十六日 · 短篇小说 · 临江`。
   - **禁止**写成 `十一月 · 11-26` 或 `2026年11月26日 11/26`。
   - 需要纵向对齐的紧凑尾列（如随记短注、分类最近三篇）才单独使用等宽 `11.26`。
2. **斜杠与前缀降重**：
   - `01/` 的 `/` 必须包一层 `<span class="mono-slash">/</span>`（`34%` 墨度），让视觉重音落在阿拉伯数字 `01` 与汉字首字上，而不是被一根黑斜杠劈开。
3. **标题句末零句号**：
   - 封面大宣言、页面 `H1`、章节 `H2` 末尾不加句号（除非是 `EmptySpread` 中完整的一句陈述语气文案）。
4. **悬挂网格死锁**：
   - 任何带左栏编号或符号的条目，禁止用 `inline` 拼接文字，必须用 CSS Grid 锁死左列宽度：
     - 文章编号列：`grid-template-columns: 2.75rem minmax(0, 1fr)`（手机 `≤640px` 收为 `2.25rem minmax(0, 1fr)`）
     - 打字机随记列：`grid-template-columns: 1rem minmax(0, 1fr) auto`
5. **诚实中文文案，砍掉假洋文眉条**：
   - 严禁为了“假装洋气”在中文页面顶部堆砌无意义的 `PERSONAL ARCHIVE`、`CURATED NOTES`、`SECTION 01`、`READ MORE`。只有真正属于出版物结构的西文才保留（品牌斜体 `Yingmo.`、路径 `/posts`、卷号 `/03`）。

---

## 4. WCAG 对比度安全核查表

所有墨阶均经过精确校准，严禁自行调浅 `--mono-faint`：

| 文字令牌 | 浅色 `#FBFAF6` 上色值 / 对比度 | 深色 `#141413` 上色值 / 对比度 | 允许字号范围 |
| --- | --- | --- | --- |
| `--mono-ink` | `#121210`（**17.8 : 1** AAA） | `#F2EFE6`（**15.9 : 1** AAA） | 任意字号 |
| `--mono-body` | `#33312C`（**11.9 : 1** AAA） | `#D0CBC0`（**11.2 : 1** AAA） | 正文与短注 |
| `--mono-muted` | `#5D5950`（**6.6 : 1** AA+） | `#A59F92`（**6.8 : 1** AA+） | `≥ 0.71rem` 眉行、日期、未激活导航 |
| `--mono-faint` | `#736E64`（**4.7 : 1** AA） | `#8B8579`（**4.7 : 1** AA） | `≥ 0.71rem` 未选年份、次级页码、路径 |
| `--mono-danger` | `#992B22`（**6.5 : 1** AA+） | `#EC8879`（**7.1 : 1** AA+） | 报错提示与确认退出 |
