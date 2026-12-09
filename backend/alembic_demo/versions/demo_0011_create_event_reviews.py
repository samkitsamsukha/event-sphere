"""DEMO 2 - create a table: event_reviews

Pattern: new table with relationships and rules enforced by the database.
- foreign keys to users and events, with ON DELETE CASCADE
- a CHECK constraint so a rating can only be 1 to 5
- a UNIQUE constraint so a user can review an event only once
- an index for the "reviews of this event" lookup

Revision ID: demo_0011_create_event_reviews
Revises: demo_0010_add_ticket_price
"""

import sqlalchemy as sa

from alembic import op

revision = "demo_0011_create_event_reviews"
down_revision = "demo_0010_add_ticket_price"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "event_reviews",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "event_id",
            sa.Integer(),
            sa.ForeignKey("events.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("rating", sa.SmallInteger(), nullable=False),
        sa.Column("comment", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("rating BETWEEN 1 AND 5", name="ck_event_reviews_rating_range"),
        sa.UniqueConstraint("user_id", "event_id", name="uq_event_reviews_user_event"),
    )
    op.create_index("ix_event_reviews_event_id", "event_reviews", ["event_id"])


def downgrade() -> None:
    op.drop_index("ix_event_reviews_event_id", table_name="event_reviews")
    op.drop_table("event_reviews")
