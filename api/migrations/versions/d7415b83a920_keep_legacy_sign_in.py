"""Preserve password sign-in for imported legacy members.

Revision ID: d7415b83a920
Revises: 0e7d9c4f3a21
"""

from alembic import op
import sqlalchemy as sa


revision = 'd7415b83a920'
down_revision = '0e7d9c4f3a21'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('legacy_sign_in', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    with op.batch_alter_table('users') as batch_op:
        batch_op.drop_column('legacy_sign_in')
