"""Keep legacy Spark receipts without a job identifier.

Revision ID: 0e7d9c4f3a21
Revises: e9cec1acff0a
"""

from alembic import op
import sqlalchemy as sa


revision = '0e7d9c4f3a21'
down_revision = 'e9cec1acff0a'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('spark_notifications') as batch_op:
        batch_op.alter_column('job_id', existing_type=sa.String(36), nullable=True)


def downgrade():
    with op.batch_alter_table('spark_notifications') as batch_op:
        batch_op.alter_column('job_id', existing_type=sa.String(36), nullable=False)
