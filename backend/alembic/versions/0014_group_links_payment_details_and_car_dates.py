"""A link into the group for everybody, payment details, and the dates of a car.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-29 14:00:00.000000

Only adds: a group made before has no link until an admin makes one.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0014"
down_revision: Union[str, Sequence[str], None] = "0013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "group_links",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("group_id", sa.Integer(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("token_sealed", sa.Text(), nullable=False),
        sa.Column("created_by", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("uses", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("group_links", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_group_links_group_id"), ["group_id"], unique=True)
        batch_op.create_index(batch_op.f("ix_group_links_token_hash"), ["token_hash"], unique=True)
    with op.batch_alter_table("oidc_login_states", schema=None) as batch_op:
        batch_op.add_column(sa.Column("group_link_id", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            "fk_oidc_login_states_group_link_id", "group_links", ["group_link_id"], ["id"], ondelete="CASCADE"
        )
    op.create_table(
        "payout_details",
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("sealed", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
    )
    op.create_table(
        "car_dates",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("group_id", sa.Integer(), nullable=False),
        sa.Column("car_id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("label", sa.String(length=80), nullable=True),
        sa.Column("due_on", sa.Date(), nullable=True),
        sa.Column("due_km", sa.Integer(), nullable=True),
        sa.Column("repeat_months", sa.Integer(), nullable=True),
        sa.Column("repeat_km", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.CheckConstraint("due_on IS NOT NULL OR due_km IS NOT NULL", name="ck_car_date_due"),
        sa.ForeignKeyConstraint(["car_id"], ["cars.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("car_dates", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_car_dates_car_id"), ["car_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_car_dates_group_id"), ["group_id"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("car_dates", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_car_dates_group_id"))
        batch_op.drop_index(batch_op.f("ix_car_dates_car_id"))
    op.drop_table("car_dates")
    op.drop_table("payout_details")
    with op.batch_alter_table("oidc_login_states", schema=None) as batch_op:
        batch_op.drop_constraint("fk_oidc_login_states_group_link_id", type_="foreignkey")
        batch_op.drop_column("group_link_id")
    with op.batch_alter_table("group_links", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_group_links_token_hash"))
        batch_op.drop_index(batch_op.f("ix_group_links_group_id"))
    op.drop_table("group_links")
