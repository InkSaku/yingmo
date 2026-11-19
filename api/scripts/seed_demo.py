#!/usr/bin/env python3
"""在本地 SQLite 中追加一批演示数据，已有演示账号可继续使用。

从 api/ 目录运行：
    flask --app run.py db upgrade
    python scripts/seed_demo.py
    python scripts/seed_demo.py --posts 60 --seed 20260822
"""

from __future__ import annotations

import argparse
import hashlib
import os
import random
import sys
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from PIL import Image
from sqlalchemy import inspect
from sqlalchemy.engine import make_url


BACKEND_DIR = Path(__file__).resolve().parents[1]
DEMO_MEDIA = Path(__file__).with_name("demo_media")
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from app.access import can_read_post  # noqa: E402
from app.config import DevelopmentConfig  # noqa: E402
from app.extensions import db  # noqa: E402
from app.media_memory import display_storage_key, encode_image_derivatives  # noqa: E402
from app.models import (  # noqa: E402
    Category,
    Collection,
    CollectionMember,
    Comment,
    CommentReaction,
    ContentFavorite,
    Media,
    Post,
    PostReaction,
    PostStatus,
    PostType,
    PostVisibility,
    Tag,
    User,
)
from app.notifications.service import add_post_notification  # noqa: E402
from app.posts.service import reserve_article_slug  # noqa: E402
from app.storage import get_storage  # noqa: E402


PASSWORD = "Demo123456"
NEW_MEMBER = "demo_xiaobei"
TIMELINE_DAYS = 731

USERS = (
    ("demo_xiaoyu", "小雨", "杭州", "喜欢散步、拍照和记录小事。", "lantern.jpg"),
    ("demo_anan", "安安", "上海", "周末出门，工作日认真吃饭。", "window.jpg"),
    ("demo_mumu", "木木", "成都", "收集城市里的光、树和旧招牌。", "leaf.jpg"),
    ("demo_lili", "栗栗", "苏州", "偶尔把没写完的句子夹在书里。", "book.jpg"),
    (NEW_MEMBER, "小北", None, None, None),
)

PHOTO_ALT = {
    "river-path.jpg": "沿河延伸的小路和远山",
    "stairwell.jpg": "狭长楼梯上方的一扇窗",
    "table.jpg": "桌上的面包和两个杯子",
    "lantern.jpg": "屋檐下的亮灯",
    "clouds.jpg": "地平线上的一排低云",
    "window.jpg": "窗框里露出一小片蓝天",
    "leaf.jpg": "一串被阳光照亮的叶子",
    "book.jpg": "翻开停在一半的书",
    "bus-stop.jpg": "停靠在站牌旁的公交车",
}


@dataclass(frozen=True)
class CollectionExample:
    name: str
    description: str
    members: tuple[str, ...]  # 创建者在第一位
    cover: str | None = None


COLLECTIONS = {
    "city": CollectionExample(
        "一起走过的城市", "从陌生街道到深夜便利店，我们共同留下的城市切片。",
        ("demo_xiaoyu", "demo_anan", "demo_lili"), cover="river-path.jpg",
    ),
    "table": CollectionExample(
        "四季餐桌", "饭菜、甜点、失败的烘焙，以及值得再去一次的小店。",
        ("demo_anan", "demo_mumu"),
    ),
    "ordinary": CollectionExample(
        "普通日子的闪光", "没有大事件，也值得被记住的日常瞬间。",
        ("demo_mumu", "demo_xiaoyu", NEW_MEMBER),
    ),
}


@dataclass(frozen=True)
class PostExample:
    author: str
    body: str
    title: str | None = None
    collection: str | None = None
    visibility: PostVisibility = PostVisibility.PRIVATE
    cover: str | None = None
    photos: tuple[str, ...] = ()
    location: str | None = None
    mood: str | None = None


POST_EXAMPLES = (
    PostExample(
        author="demo_xiaoyu",
        title=(
            "从门口那块松动的地砖出发，经过已经关门的唱片店、两条平时不会拐进去的小巷，"
            "再沿着河边一直走到路灯挨个亮起来：这是我们用一整个周六重新熟悉这座城市的记录，"
            "也顺便记下了在便利店门口等雨的时候听见的歌、弄丢的半截车票和最后一起吃掉的那只橘子"
        ),
        body=r"""## 那天到底走了多远

回家把记下的步数 $s_i$ 抄进一张小表。三段路的平均步数可以这样算：

~~~python
steps = [1850, 2400, 1720]
mean_steps = sum(steps) / len(steps)
print(round(mean_steps))
~~~

$$
\bar{s} = \frac{1}{n}\sum_{i=1}^{n}s_i
$$

雨停的时候，我们已经绕到了以前上学会经过的桥。""",
        visibility=PostVisibility.LOGIN_ONLY,
    ),
    PostExample(author="demo_xiaoyu", body="关灯以后还能听见楼下有人在收伞。"),
    PostExample(
        author="demo_anan", body="整理相机才发现，沿河走一趟竟然拍了九张。",
        collection="city", photos=tuple(PHOTO_ALT), location="杭州·运河边", mood="松弛",
    ),
    PostExample(
        author="demo_mumu", title="在厨房等面包膨起来",
        body="第一盘烤焦了，第二盘中间还软。等第三盘的时候，安安把门打开了一条缝。\n\n"
        "最后我们在餐桌上把面包掰开，挑还冒热气的那一侧先吃。",
        collection="table", cover="table.jpg",
    ),
    PostExample(
        author="demo_mumu", body="楼梯转角原来有一扇这么高的窗。",
        collection="ordinary", photos=("stairwell.jpg",),
    ),
)

ARTICLE_TITLES = (
    "在雨停之前抵达", "一条反复走过的路", "把周末交给旧城区", "夏天的最后一班车",
    "我们在河边坐了很久", "关于一次临时起意的出发", "冬日散步观察笔记", "城市另一面的清晨",
)
ARTICLE_PARAGRAPHS = (
    "出发的时候并没有完整计划。我们只记下了一个方向，然后把剩下的部分交给天气和脚步。",
    "在路口的早餐铺买了两个刚出锅的包子。公交过了三辆，我们还是站在原地吃完才走。",
    "过桥以后风忽然很大。同行的人把围巾往上拽了一点，问要不要走小巷绕回去。",
    "隔了一阵再看那天的相册，我认出了拐角收摊的人。他把柜台上最后一只面包递给了自己。",
)
NOTE_BODIES = (
    "风很轻，路边的树影晃了一下午。",
    "拐进一家小店，数了数，菜单上只有四碗面。",
    "下班时天空还是亮的，忽然觉得夏天真的来了。",
    "公园靠近出口的长凳已经换过一块木板，坐起来还是晃。",
    "上一卷拍到最后只剩一张，我留给了楼下那扇一直没关的窗。",
    "今天咖啡没有洒，公交刚好赶上，拐弯的时候还看见了晚霞。",
    "走到熟悉的路口，才发现那棵树已经长得很高了。",
    "雨后的空气有一点凉，我们绕远路回家。",
)
LOCATIONS = ("杭州·西湖边", "上海·武康路", "成都·玉林", "苏州·平江路", "厦门·沙坡尾")
MOODS = ("开心", "平静", "期待", "怀念", "松弛", "惊喜")
TAGS = (("旅行", "travel"), ("日常", "daily"), ("美食", "food"), ("散步", "walk"), ("朋友", "friends"))
CONVERSATIONS = (
    ("我记得那只橘子，车上一直是橘子皮的味道。", "照片没拍到它，下次补一张。"),
    ("第六张那扇窗现在刷成绿色了。", "下次经过我再停下来看看。"),
    ("下次烤的时候叫我，我把果酱也带去。", "好，杯子还放在原来的位置。"),
    ("我每次都从下面直接跑过去了。", "得在转角停一下，下午会有光。"),
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="向已迁移的本地 SQLite 追加一批演示数据")
    parser.add_argument("--posts", type=int, default=48, help="本批次记录数，默认 48")
    parser.add_argument("--seed", type=int, help="固定随机种子，便于复现样本文字与分布")
    args = parser.parse_args()
    if not 3 <= args.posts <= 500:
        parser.error("--posts 必须在 3 到 500 之间")
    return args


def store_image(filename, owner_id, bound_type, bound_id, created_at, written_keys) -> Media:
    raw = (DEMO_MEDIA / filename).read_bytes()
    with Image.open(BytesIO(raw)) as image:
        width, height = image.size
        display, thumbnail = encode_image_derivatives(image)

    public_id = str(uuid4())
    storage_key = f"images/{public_id}.jpg"
    display_key = display_storage_key(public_id)
    thumbnail_key = f"thumbnails/{public_id}.webp"
    storage = get_storage()
    for key, payload, mime in (
        (storage_key, raw, "image/jpeg"),
        (display_key, display, "image/webp"),
        (thumbnail_key, thumbnail, "image/webp"),
    ):
        written_keys.append(key)
        storage.put(key, payload, mime)

    media = Media(
        public_id=public_id, owner_id=owner_id, bound_type=bound_type, bound_id=bound_id,
        mime_type="image/jpeg", byte_size=len(raw), width=width, height=height,
        original_filename=filename, content_sha256=hashlib.sha256(raw).hexdigest(),
        alt_text=PHOTO_ALT[filename], storage_key=storage_key, display_key=display_key,
        thumbnail_key=thumbnail_key, created_at=created_at,
    )
    db.session.add(media)
    return media


def get_or_create_users(now, written_keys) -> dict[str, User]:
    users = {}
    for username, nickname, region, bio, avatar in USERS:
        user = db.session.scalar(db.select(User).where(User.username_normalized == username))
        if user is None:
            joined_at = now - timedelta(days=2 if username == NEW_MEMBER else TIMELINE_DAYS + 30)
            email = f"{username}@yingmo.local"
            user = User(
                username=username, username_normalized=username, email=email, email_normalized=email,
                nickname=nickname, region=region, bio=bio, created_at=joined_at,
                updated_at=joined_at, email_verified_at=joined_at,
            )
            user.set_password(PASSWORD)
            db.session.add(user)
            db.session.flush()
            if avatar:
                user.avatar_media = store_image(avatar, user.id, "avatar", user.id, joined_at, written_keys)
        users[username] = user
    return users


def get_or_create_taxonomy() -> tuple[Category, list[Tag]]:
    category = db.session.scalar(db.select(Category).where(Category.slug == "demo-life"))
    if category is None:
        category = db.session.scalar(db.select(Category).where(Category.name_normalized == "生活记录"))
    if category is None:
        category = Category(
            name="生活记录", name_normalized="生活记录", slug="demo-life",
            description="本地演示数据使用的文章分类。", sort_order=90,
        )
        db.session.add(category)

    tags = []
    for name, slug in TAGS:
        tag = db.session.scalar(db.select(Tag).where(Tag.slug == f"demo-{slug}"))
        if tag is None:
            tag = db.session.scalar(db.select(Tag).where(Tag.name_normalized == name))
        if tag is None:
            tag = Tag(name=name, name_normalized=name, slug=f"demo-{slug}")
            db.session.add(tag)
        tags.append(tag)
    return category, tags


def create_collections(users, batch, now, written_keys) -> dict[str, Collection]:
    collections = {}
    created_at = now - timedelta(days=TIMELINE_DAYS + 7)
    for index, (key, example) in enumerate(COLLECTIONS.items(), start=1):
        creator, *members = example.members
        # 第一批用干净的名字；再次追加时同名合集已存在，才加批次尾号区分
        taken = db.session.scalar(
            db.select(Collection.id).where(Collection.creator_id == users[creator].id, Collection.name == example.name)
        )
        collection = Collection(
            creator_id=users[creator].id, name=f"{example.name} · {batch[-4:]}" if taken else example.name,
            slug=f"demo-{batch}-{index}", description=example.description, created_at=created_at,
            member_links=[
                CollectionMember(
                    user_id=users[member].id,
                    added_at=now - timedelta(days=1) if member == NEW_MEMBER else created_at,
                )
                for member in members
            ],
        )
        db.session.add(collection)
        db.session.flush()
        if example.cover:
            collection.cover_media = store_image(
                example.cover, collection.creator_id, "collection", collection.id, created_at, written_keys,
            )
        collections[key] = collection
    return collections


def timeline_example(index, rng, users) -> PostExample:
    collection_keys = tuple(COLLECTIONS)
    collection = collection_keys[index % len(collection_keys)] if index % 6 >= 2 else None
    candidates = COLLECTIONS[collection].members if collection else users
    author = rng.choice([username for username in candidates if username != NEW_MEMBER])
    visibility = PostVisibility.LOGIN_ONLY if index % 6 == 0 else PostVisibility.PRIVATE
    photo = rng.choice(tuple(PHOTO_ALT)) if index % 8 == 0 else None
    if rng.random() < 0.42:
        return PostExample(
            author=author, title=f"{rng.choice(ARTICLE_TITLES)}（{index + 1}）",
            body="\n\n".join(rng.sample(ARTICLE_PARAGRAPHS, k=rng.randint(2, 4))),
            collection=collection, visibility=visibility, cover=photo,
        )
    return PostExample(
        author=author, body=rng.choice(NOTE_BODIES), collection=collection, visibility=visibility,
        photos=(photo,) if photo else (), location=rng.choice(LOCATIONS), mood=rng.choice(MOODS),
    )


def add_post_media(post, example, published_at, written_keys):
    if example.cover:
        post.cover_media = store_image(
            example.cover, post.author_id, "post", post.id, published_at, written_keys,
        )
    if example.photos:
        photos = [
            store_image(photo, post.author_id, "post", post.id, published_at, written_keys)
            for photo in example.photos
        ]
        db.session.flush()
        post.body += "\n\n" + "\n\n".join(f"[[ym-media:{photo.id}]]" for photo in photos)


def create_posts(count, rng, users, collections, category, tags, batch, now, written_keys) -> list[Post]:
    posts = []
    collection_orders = Counter()
    for index in range(count):
        example = POST_EXAMPLES[index] if index < len(POST_EXAMPLES) else timeline_example(index, rng, users)
        article = example.title is not None
        published_at = now - timedelta(hours=2, days=TIMELINE_DAYS * index // (count - 1))
        collection = collections.get(example.collection)
        post = Post(
            author_id=users[example.author].id, collection=collection,
            post_type=PostType.ARTICLE if article else PostType.NOTE,
            title=example.title, body=example.body, status=PostStatus.PUBLISHED,
            visibility=example.visibility, published_at=published_at,
            occurred_at=None if article else published_at - timedelta(hours=2),
            location=example.location, mood=example.mood, created_at=published_at,
            updated_at=published_at,
        )
        post.tags = rng.sample(tags, k=rng.randint(1, 3 if article else 2))
        if collection is not None:
            order = collection_orders[collection.id]
            post.collection_sort_order = order
            post.collection_highlight_order = order if order < 3 else None
            collection_orders[collection.id] += 1
            # 生成顺序由近及远，最终保留最早一篇合集内容的发布时间。
            collection.first_shared_at = published_at
        if article:
            post.category = category
            post.summary = rng.choice(ARTICLE_PARAGRAPHS) if index >= len(POST_EXAMPLES) else None
        db.session.add(post)
        db.session.flush()
        add_post_media(post, example, published_at, written_keys)
        if article:
            reserve_article_slug(post, f"demo-{batch}-article-{index + 1}")
        posts.append(post)
    return posts


def create_interactions(posts, users):
    shared = [
        post for post in posts[:len(POST_EXAMPLES)]
        if post.collection_id is not None or post.visibility == PostVisibility.LOGIN_ONLY
    ]
    for index, (post, (comment_text, reply_text)) in enumerate(zip(shared, CONVERSATIONS)):
        reader = next(user for user in users.values() if user.id != post.author_id and can_read_post(user.id, post))
        comment_at = post.published_at + timedelta(minutes=20)
        reply_at = comment_at + timedelta(minutes=15)
        comment = Comment(
            author_id=reader.id, post_id=post.id, body=comment_text, created_at=comment_at, updated_at=comment_at,
        )
        db.session.add(comment)
        db.session.flush()
        reply = Comment(
            author_id=post.author_id, post_id=post.id, body=reply_text,
            parent_id=comment.id, reply_to_comment_id=comment.id, reply_to_user_id=reader.id,
            created_at=reply_at, updated_at=reply_at,
        )
        db.session.add_all([
            reply,
            ContentFavorite(user_id=reader.id, post_id=post.id, created_at=comment_at),
            PostReaction(user_id=reader.id, post_id=post.id, kind="heart", created_at=comment_at),
            CommentReaction(user_id=post.author_id, comment_id=comment.id, kind="like", created_at=reply_at),
        ])
        db.session.flush()
        add_post_notification(
            post=post, user_id=post.author_id, actor_id=reader.id, kind="post_comment",
            message="有人评论了你的内容。", comment_id=comment.id, created_at=comment_at,
        )
        add_post_notification(
            post=post, user_id=reader.id, actor_id=post.author_id, kind="comment_reply",
            message="有人回复了你的评论。", comment_id=reply.id, created_at=reply_at, is_read=index > 0,
        )


def main() -> int:
    args = parse_args()
    if os.getenv("APP_ENV", "development") != "development":
        raise SystemExit("seed_demo.py 只支持 development 环境。")
    if (
        make_url(DevelopmentConfig.database_uri()).get_backend_name() != "sqlite"
        or DevelopmentConfig.MEDIA_STORAGE_BACKEND != "local"
        or DevelopmentConfig.MAIL_BACKEND != "console"
    ):
        raise SystemExit("演示数据要求 SQLite、本地私有存储与控制台邮件。")

    app = create_app("development")
    with app.app_context():
        if not inspect(db.engine).has_table(Post.__tablename__):
            raise SystemExit("请先在 api/ 运行 flask --app run.py db upgrade。")

        now = datetime.now(timezone.utc)
        batch = now.strftime("%y%m%d%H%M%S%f")
        rng = random.Random(args.seed)
        written_keys = []
        try:
            users = get_or_create_users(now, written_keys)
            category, tags = get_or_create_taxonomy()
            collections = create_collections(users, batch, now, written_keys)
            posts = create_posts(args.posts, rng, users, collections, category, tags, batch, now, written_keys)
            create_interactions(posts, users)
            db.session.commit()
        except (Exception, KeyboardInterrupt):
            db.session.rollback()
            storage = get_storage()
            for key in reversed(written_keys):
                try:
                    storage.delete(key)
                except OSError as error:
                    print(f"无法清理媒体 {key}：{error}", file=sys.stderr)
            raise

        counts = Counter(post.post_type for post in posts)
        print(
            f"已生成演示批次：{len(users)} 位成员，{len(collections)} 个合集，"
            f"{counts[PostType.ARTICLE]} 篇文章，{counts[PostType.NOTE]} 条随记。"
        )
        print(f"演示账号：{' / '.join(users)}")
        print(f"初始密码：{PASSWORD}")
        for collection in collections.values():
            print(f"  /collections/{collection.slug}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
