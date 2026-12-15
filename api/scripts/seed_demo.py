#!/usr/bin/env python3
"""将一批演示文章与随记追加到已迁移的本地 SQLite。

从 api/ 目录运行：
    flask --app run.py db upgrade
    flask --app run.py create-admin
    python scripts/seed_demo.py
    python scripts/seed_demo.py --posts 45 --seed 20261119
"""

from __future__ import annotations

import argparse
import hashlib
import os
import random
import sys
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from PIL import Image, ImageOps, TiffImagePlugin
from sqlalchemy import inspect
from sqlalchemy.engine import make_url


BACKEND_DIR = Path(__file__).resolve().parents[1]
DEMO_MEDIA = Path(__file__).with_name("demo_media")
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from app.common.auth import is_author  # noqa: E402
from app.config import DevelopmentConfig  # noqa: E402
from app.extensions import db  # noqa: E402
from app.media_memory import display_storage_key, encode_image_derivatives, medium_storage_key  # noqa: E402
from app.models import Media, Post, PostStatus, PostType, PostVisibility, User, UserRole  # noqa: E402
from app.posts.service import publish_post  # noqa: E402
from app.storage import get_storage  # noqa: E402


TIMELINE_DAYS = 913
PHOTO_ALT = {
    "river-path.jpg": "垂柳与河岸静水倒影",
    "stairwell.jpg": "阳光旧巷与半掩的漆蓝木门",
    "table.jpg": "暮色海湾里归航的孤帆",
    "lantern.jpg": "雪落湖岸的枯枝与木舟",
    "clouds.jpg": "云隙斜光与远处的长桥",
    "window.jpg": "暗色木窗与窗外的海风",
    "leaf.jpg": "秋日檐角垂落的银杏叶",
    "book.jpg": "炭色浮雕墙面与一只停驻的白鸽",
    "bus-stop.jpg": "暮云低垂的海岸线",
}


@dataclass(frozen=True)
class Article:
    slug: str
    title: str
    body: str
    photos: tuple[str, ...] = ()
    cover: bool = False
    gps_photo: str | None = None
    draft: bool = False
    visibility: PostVisibility = PostVisibility.PUBLIC
    location: str | None = None
    mood: str | None = None
    show_location: bool = False


@dataclass(frozen=True)
class Note:
    body: str
    hours_ago: int
    photos: tuple[str, ...] = ()
    title: str | None = None
    draft: bool = False
    visibility: PostVisibility = PostVisibility.PUBLIC
    location: str | None = None


NOTE_EXAMPLES = (
    Note("在机房坐到天快黑。出来才发现，楼梯间这扇窗刚好框住一点天色。\n\n今天先写到这里。",
         1, ("stairwell.jpg", "window.jpg"), "合上电脑以后", location="机房旁的楼梯间"),
    Note("给一段一直报错的函数写了最小输入，才发现它在空列表上走的是另一条路。把这个例子留给明天。", 3),
    Note("", 26, ("river-path.jpg",)),
    Note("午饭后翻了几页书。桌边那束光只停了一小会儿。", 51, ("book.jpg", "table.jpg")),
    Note("等把那段推导走通再补图。", 5, draft=True),
    Note("出门时顺手记下的地址。", 10, visibility=PostVisibility.PRIVATE, location="仅用于演示的地点"),
)


EXAMPLES = (
    Article(
        "long-title",
        "从门口那块松动的地砖出发，经过已经关门的唱片店、两条平时不会拐进去的小巷，"
        "再沿着河边一直走到路灯挨个亮起来，这是一整个周六重新熟悉这座城市的记录，"
        "也顺便记下了在便利店门口等雨时听见的歌、弄丢的半截车票和最后吃掉的那只橘子",
        "唱片店的卷帘门上贴着一张去年的演出海报。等雨时，我把能辨认的几个乐队名字抄了下来。\n\n"
        "橘子是在过桥前买的。到家才发现，有一张车票被压在最后一块橘皮下面。",
    ),
    Article("one-paragraph", "雨停了", "关灯以后，还能听见楼下有人在收伞。"),
    Article(
        "nine-photos", "沿河走一趟，拍了九张",
        "整理相机才发现，上午拍的第一张和傍晚拍的最后一张，隔着同一条河。中间几张一并留在这里。",
        photos=tuple(PHOTO_ALT), cover=True, gps_photo="river-path.jpg",
        location="杭州·运河边", mood="松弛", show_location=True,
    ),
    Article(
        "portrait", "楼梯转角的窗", "楼梯转角原来有一扇这么高的窗。下午站在下面，只能看见一小块天。",
        photos=("stairwell.jpg",), cover=True, location="样例地点·后门内侧", mood="心情仅作者可见",
    ),
    Article(
        "landscape", "开阔的地方", "穿过路口就不用抬头找天了。晚霞还没来，云先低了下来。",
        photos=("clouds.jpg",), cover=True,
    ),
    Article(
        "code-and-math", "把步数算清楚",
        r"""## 三段路

回家把步数 $s_i$ 抄进表格。三段路的平均步数可以这样算。

~~~python
steps = [1850, 2400, 1720]
mean_steps = sum(steps) / len(steps)
print(round(mean_steps))
~~~

$$
\bar{s} = \frac{1}{n}\sum_{i=1}^{n} s_i
$$

## 回程

雨停的时候，我已经绕到了以前上学会经过的桥。""",
    ),
    Article("draft-window", "还没写完的窗", "照片先放进来，第二段等明天。", ("window.jpg",), draft=True),
    Article("private-diary", "写给自己的日记", "今天的事只留在这里。", ("book.jpg",), visibility=PostVisibility.PRIVATE),
    Article("draft-train", "车上记下的几行", "两站之间写了这几行。", draft=True),
    Article("private-breakfast", "早餐后的备忘", "想留给自己翻看。", ("table.jpg",), visibility=PostVisibility.PRIVATE),
    Article("draft-blank", "下一篇的题目", "", draft=True),
)

TITLES = (
    "夏天的最后一班车", "旧城区的星期六", "从第二道门进去", "晚饭前经过一座桥",
    "还没见过结冰的河", "在雨停之前抵达", "窗户上落下一片叶子", "去车站买一份报纸",
    "下午四点的光", "风吹动门口的纸箱", "找到一张去年的收据", "冬天第一次早起",
    "刚好摊开的一本书", "隔壁厨房的味道", "回程比想象中快", "记一张已经褪色的照片",
    "今天沿着另一边走", "在厨房等面包膨起来", "错过那班公交车以后", "关门之前点了一盏灯",
)
PARAGRAPHS = (
    "出发的时候只有一个方向。过了第一个路口，就把剩下的交给天气和脚步。",
    "在早餐铺买了两个刚出锅的包子。公交过了三辆，我还是站在原地吃完才走。",
    "过桥以后风忽然很大。我把围巾往上拽了一点，从另一边绕回去。",
    "过了几个月再看照片，我认出拐角收摊的人。他把柜台上最后一只面包递给了自己。",
    "往前走是一段被围墙遮住的路。到下一盏灯下，才看清袖口沾了几滴雨。",
    "合上相机时天还亮着。回去整理照片，发现有些只拍到一半，另一半留在了取景框外。",
)


def parse_args():
    parser = argparse.ArgumentParser(description="向已迁移的本地 SQLite 追加一批演示文章")
    parser.add_argument("--posts", type=int, default=30, help="本批次文章数，默认 30")
    parser.add_argument("--seed", type=int, help="固定随机种子，便于复现文章分布")
    args = parser.parse_args()
    if not 3 <= args.posts <= 500:
        parser.error("--posts 必须在 3 到 500 之间")
    return args


def jpeg_with_demo_gps(raw):
    # 0°, 0° 是人工填写的坐标，与这张演示照片的拍摄地点无关。
    exif = Image.Exif()
    exif[271] = "Yingmo demo camera"
    exif[306] = "2024:07:03 07:10:00"
    zero = TiffImagePlugin.IFDRational(0)
    exif[34853] = {1: "N", 2: (zero, zero, zero), 3: "E", 4: (zero, zero, zero)}
    output = BytesIO()
    with Image.open(BytesIO(raw)) as image:
        image.save(output, "JPEG", quality=90, exif=exif)
    return output.getvalue()


def store_photo(filename, post, timestamp, written_keys, *, with_gps=False):
    raw = (DEMO_MEDIA / filename).read_bytes()
    if with_gps:
        raw = jpeg_with_demo_gps(raw)
    with Image.open(BytesIO(raw)) as original:
        image = ImageOps.exif_transpose(original)
        width, height = image.size
        display, medium, thumbnail = encode_image_derivatives(image)

    public_id = str(uuid4())
    original_key = f"images/{public_id}.jpg"
    display_key = display_storage_key(public_id)
    medium_key = medium_storage_key(public_id) if medium else None
    thumbnail_key = f"thumbnails/{public_id}.webp"
    storage = get_storage()
    for key, payload, mime in (
        (original_key, raw, "image/jpeg"),
        (display_key, display, "image/webp"),
        (medium_key, medium, "image/webp"),
        (thumbnail_key, thumbnail, "image/webp"),
    ):
        if key is None:
            continue
        written_keys.append(key)
        storage.put(key, payload, mime)

    media = Media(
        public_id=public_id, owner_id=post.author_id, bound_type="post", bound_id=post.id,
        mime_type="image/jpeg", byte_size=len(raw), width=width, height=height,
        original_filename=filename, content_sha256=hashlib.sha256(raw).hexdigest(),
        alt_text=PHOTO_ALT[filename], storage_key=original_key, display_key=display_key,
        medium_key=medium_key, thumbnail_key=thumbnail_key, created_at=timestamp,
    )
    db.session.add(media)
    return media


def examples(count, rng):
    yield from EXAMPLES[:count]
    titles = rng.sample(TITLES, len(TITLES))
    for index in range(count - len(EXAMPLES)):
        title = titles[index % len(titles)]
        if index >= len(titles):
            title = f"{title}（{1 + index // len(titles)}）"
        photos = (rng.choice(tuple(PHOTO_ALT)),) if index % 4 == 0 else ()
        yield Article(
            f"record-{index + 1}", title,
            "\n\n".join(rng.sample(PARAGRAPHS, k=rng.randint(2, 4))),
            photos=photos, cover=bool(photos),
        )


def create_post(example, slug, author_id, timestamp, written_keys):
    post = Post(
        author_id=author_id, post_type=PostType.ARTICLE.value, title=example.title, body=example.body,
        slug_candidate=slug, visibility=example.visibility.value,
        location=example.location, mood=example.mood, show_location=example.show_location,
        created_at=timestamp, updated_at=timestamp,
    )
    db.session.add(post)
    db.session.flush()
    photos = [
        store_photo(filename, post, timestamp, written_keys, with_gps=filename == example.gps_photo)
        for filename in example.photos
    ]
    if photos:
        db.session.flush()
        if example.cover:
            post.cover_media = photos[0]
        post.body += "\n\n" + "\n\n".join(f"[[ym-media:{photo.id}]]" for photo in photos)
    if not example.draft:
        publish_post(post, author_id, slug)
        post.published_at = timestamp
    post.updated_at = timestamp
    return post


def create_note(example, author_id, now, written_keys):
    occurred = now - timedelta(hours=example.hours_ago)
    post = Post(
        author_id=author_id, post_type=PostType.NOTE.value, title=example.title,
        body=example.body or None, occurred_at=occurred, visibility=example.visibility.value,
        location=example.location, created_at=occurred, updated_at=occurred,
    )
    db.session.add(post)
    db.session.flush()
    for filename in example.photos:
        store_photo(filename, post, occurred, written_keys)
    if not example.draft:
        publish_post(post, author_id)
        post.published_at = occurred
    post.updated_at = occurred
    return post


def main():
    args = parse_args()
    if os.getenv("APP_ENV", "development") != "development":
        raise SystemExit("seed_demo.py 只支持 development 环境。")
    if (
        make_url(DevelopmentConfig.database_uri()).get_backend_name() != "sqlite"
        or DevelopmentConfig.MEDIA_STORAGE_BACKEND != "local"
    ):
        raise SystemExit("演示数据要求 SQLite 与本地私有存储。")

    app = create_app("development")
    with app.app_context():
        if not inspect(db.engine).has_table(Post.__tablename__):
            raise SystemExit("请先在 api/ 运行 flask --app run.py db upgrade。")

        authors = db.session.scalars(db.select(User).where(User.role == UserRole.SYSTEM_ADMIN.value).limit(2)).all()
        if len(authors) != 1 or not is_author(authors[0]):
            raise SystemExit("演示数据需要一位有效作者。新库请先运行 flask --app run.py create-admin。")

        now = datetime.now(timezone.utc)
        batch = f"demo-{now.strftime('%y%m%d%H%M%S%f')}"
        rng = random.Random(args.seed)
        written_keys = []
        posts = []
        try:
            for index, example in enumerate(examples(args.posts, rng)):
                timestamp = now - timedelta(hours=2, days=TIMELINE_DAYS * index // (args.posts - 1))
                posts.append(create_post(example, f"{batch}-{example.slug}", authors[0].id, timestamp, written_keys))
            notes = [create_note(example, authors[0].id, now, written_keys) for example in NOTE_EXAMPLES]
            db.session.commit()
        except (Exception, KeyboardInterrupt):
            db.session.rollback()
            for key in reversed(written_keys):
                try:
                    get_storage().delete(key)
                except OSError as error:
                    print(f"无法清理媒体 {key}：{error}", file=sys.stderr)
            raise

        drafts = sum(post.status == PostStatus.DRAFT.value for post in posts)
        private = sum(post.visibility == PostVisibility.PRIVATE.value for post in posts)
        print(f"作者 {authors[0].username} 已新增 {len(posts)} 篇演示文章（{drafts} 篇草稿，{private} 篇仅自己）。")
        print(f"已新增 {len(notes)} 条演示随记，含多图、无图、只有照片、草稿和仅自己。")
        print(f"本批次 slug 前缀为 {batch}。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
