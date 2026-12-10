# 映墨 · yingmo

一个人的博客，写文章，拍照片。

![映墨首页，落地窗外是海](docs/screenshots/home.webp)

| 文章列表 | 文章正文 |
| :---: | :---: |
| ![文章列表的海岸照片和分类页签](docs/screenshots/posts.webp) | ![文章正文的卷首、照片和页边目录](docs/screenshots/article.webp) |

| 随记 | 相册 |
| :---: | :---: |
| ![按日期排版的图文随记](docs/screenshots/notes.webp) | ![深色相册中的三张可翻看相纸](docs/screenshots/album.webp) |

| 归档 | 分类 |
| :---: | :---: |
| ![左页实拍、右页按年编排的归档](docs/screenshots/archive.webp) | ![分类目录、最近篇目和页边照片](docs/screenshots/categories.webp) |

| 搜索 | 登录 |
| :---: | :---: |
| ![深色搜索页的检索栏和站内索引](docs/screenshots/search.webp) | ![续火花登录表单和页边插画](docs/screenshots/login.webp) |

| 写作后台 | 续火花 |
| :---: | :---: |
| ![写作后台并排展示 Markdown 稿件和预览](docs/screenshots/studio.webp) | ![续火花工作台的发送计划和小怪物](docs/screenshots/spark.webp) |

## 手机端

| 首页 | 阅读 | 相册 |
| :---: | :---: | :---: |
| ![手机首页的满屏实拍封面](docs/screenshots/mobile-home.webp) | ![手机上的图文正文与底部目录入口](docs/screenshots/mobile-article.webp) | ![手机相册按月份排列的照片墙](docs/screenshots/mobile-album.webp) |

<details>
<summary>本地启动</summary>

**后端（Python 3.11+）**

```bash
cd api
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
flask --app run.py db upgrade
flask --app run.py create-admin
python scripts/seed_demo.py
python run.py
```

**前端（Vite）**

```bash
cd web
npm ci
npm run dev
```

打开 [127.0.0.1:5173](http://127.0.0.1:5173/)。

[部署与备份](docs/DEPLOY.md)

</details>
