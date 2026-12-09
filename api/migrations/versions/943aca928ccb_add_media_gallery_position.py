"""add media gallery position

Revision ID: 943aca928ccb
Revises: 4f21179a2c60
Create Date: 2026-12-09 07:08:26.790225
"""
from alembic import op
import sqlalchemy as sa


revision = '943aca928ccb'
down_revision = '4f21179a2c60'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('media', schema=None) as batch_op:
        batch_op.add_column(sa.Column('gallery_position', sa.Integer(), nullable=True))


def downgrade():
    with op.batch_alter_table('media', schema=None) as batch_op:
        batch_op.drop_column('gallery_position')
