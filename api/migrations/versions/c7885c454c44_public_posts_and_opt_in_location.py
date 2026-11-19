"""public posts and opt-in location

Revision ID: c7885c454c44
Revises: a31a64628ba2
Create Date: 2026-11-19 11:00:28.756892
"""
from alembic import op
import sqlalchemy as sa


revision = 'c7885c454c44'
down_revision = 'a31a64628ba2'
branch_labels = None
depends_on = None


def upgrade():
    # The old members-only setting was never consent to publish on the web.
    op.execute("UPDATE posts SET visibility = 'private' WHERE visibility = 'login_only'")
    with op.batch_alter_table('posts') as batch_op:
        batch_op.drop_constraint('ck_posts_visibility', type_='check')
        batch_op.create_check_constraint('ck_posts_visibility', "visibility IN ('public', 'private')")
        batch_op.alter_column('visibility', existing_type=sa.String(20), server_default='public')
        batch_op.add_column(sa.Column('show_location', sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade():
    op.execute("UPDATE posts SET visibility = 'private' WHERE visibility = 'public'")
    with op.batch_alter_table('posts') as batch_op:
        batch_op.drop_column('show_location')
        batch_op.drop_constraint('ck_posts_visibility', type_='check')
        batch_op.create_check_constraint('ck_posts_visibility', "visibility IN ('login_only', 'private')")
        batch_op.alter_column('visibility', existing_type=sa.String(20), server_default='private')
