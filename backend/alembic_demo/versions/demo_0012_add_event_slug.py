"""DEMO 3 - data migration: events.slug (URL-friendly name)

Pattern: "expand, backfill, contract" - the safe way to add a required,
unique column to a table that already contains data.

  1. expand    add the column as NULLABLE, so existing rows stay valid
  2. backfill  compute a value for every existing row with SQL
  3. contract  make the column NOT NULL and add a UNIQUE index

Doing step 3 first would fail, because the existing rows have no slug.
The backfill is plain SQL, so it also works in offline (--sql) mode.

Revision ID: demo_0012_add_event_slug
Revises: demo_0011_create_event_reviews
"""

import sqlalchemy as sa

from alembic import op

revision = "demo_0012_add_event_slug"
down_revision = "demo_0011_create_event_reviews"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. expand
    op.add_column("events", sa.Column("slug", sa.String(length=300), nullable=True))

    # 2. backfill: "Night Market Sessions" (id 2) -> "night-market-sessions-2".
    # The id suffix keeps slugs unique even when two events share a title.
    op.execute(
        """
        UPDATE events
        SET slug = trim(both '-' from lower(regexp_replace(title, '[^a-zA-Z0-9]+', '-', 'g')))
                   || '-' || id
        WHERE slug IS NULL
        """
    )

    # 3. contract
    op.alter_column("events", "slug", existing_type=sa.String(length=300), nullable=False)
    op.create_index("ix_events_slug", "events", ["slug"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_events_slug", table_name="events")
    op.drop_column("events", "slug")
