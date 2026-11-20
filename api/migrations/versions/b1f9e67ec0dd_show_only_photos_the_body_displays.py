"""show only photos the body displays

Revision ID: b1f9e67ec0dd
Revises: e7aaf57a2864
Create Date: 2026-11-19 21:15:04.196362
"""
import re

from alembic import op
import sqlalchemy as sa


revision = 'b1f9e67ec0dd'
down_revision = 'e7aaf57a2864'
branch_labels = None
depends_on = None

# A snapshot of the placeholder syntax, so this migration never imports app code.
# The backfill only needs to be close: the app recomputes the flag on the next save.
MEDIA_PLACEHOLDER_RE = re.compile(r"\[\[ym-media:(\d+)\]\]")


def upgrade():
    with op.batch_alter_table('media', schema=None) as batch_op:
        batch_op.add_column(sa.Column('shown_in_body', sa.Boolean(), server_default=sa.false(), nullable=False))

    connection = op.get_bind()
    posts = connection.execute(sa.text("SELECT id, body FROM posts WHERE body IS NOT NULL")).all()
    for post_id, body in posts:
        media_ids = [int(value) for value in MEDIA_PLACEHOLDER_RE.findall(body)]
        if media_ids:
            connection.execute(
                sa.text(
                    "UPDATE media SET shown_in_body = :shown "
                    "WHERE bound_type = 'post' AND bound_id = :post_id AND id IN :media_ids"
                ).bindparams(sa.bindparam("media_ids", expanding=True)),
                {"shown": True, "post_id": post_id, "media_ids": media_ids},
            )


def downgrade():
    with op.batch_alter_table('media', schema=None) as batch_op:
        batch_op.drop_column('shown_in_body')
