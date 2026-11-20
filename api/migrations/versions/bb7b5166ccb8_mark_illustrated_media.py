"""mark illustrated media

Revision ID: bb7b5166ccb8
Revises: b1f9e67ec0dd
Create Date: 2026-11-20 04:27:36.176629
"""
from alembic import op
import sqlalchemy as sa


revision = 'bb7b5166ccb8'
down_revision = 'b1f9e67ec0dd'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('media', schema=None) as batch_op:
        batch_op.add_column(sa.Column('is_illustration', sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade():
    with op.batch_alter_table('media', schema=None) as batch_op:
        batch_op.drop_column('is_illustration')
