"""DEMO 1 - add a column: events.ticket_price

Pattern: additive schema change.
Adding a NOT NULL column to a table that already has rows needs a
server_default, otherwise PostgreSQL cannot fill the existing rows and the
migration fails. Every existing event becomes a free (0.00) event.

Revision ID: demo_0010_add_ticket_price
Revises: 0009_backfill_event_embeddings
"""

import sqlalchemy as sa

from alembic import op

revision = "demo_0010_add_ticket_price"
down_revision = "0009_backfill_event_embeddings"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "events",
        sa.Column(
            "ticket_price",
            sa.Numeric(10, 2),
            nullable=False,
            server_default=sa.text("0.00"),
        ),
    )
    op.create_check_constraint(
        "ck_events_ticket_price_non_negative", "events", "ticket_price >= 0"
    )


def downgrade() -> None:
    op.drop_constraint("ck_events_ticket_price_non_negative", "events", type_="check")
    op.drop_column("events", "ticket_price")
