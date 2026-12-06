"""add article pins

Revision ID: 4f21179a2c60
Revises: d7415b83a920
Create Date: 2026-12-05 21:37:56.845391
"""
from alembic import op
import sqlalchemy as sa


revision = '4f21179a2c60'
down_revision = 'd7415b83a920'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'article_pins',
        sa.Column('position', sa.Integer(), autoincrement=False, nullable=False),
        sa.Column('post_id', sa.Integer(), nullable=False),
        sa.CheckConstraint('position BETWEEN 1 AND 3', name='ck_article_pins_position'),
        sa.ForeignKeyConstraint(['post_id'], ['posts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('position'),
        sa.UniqueConstraint('post_id', name='uq_article_pins_post'),
    )


def downgrade():
    op.drop_table('article_pins')
