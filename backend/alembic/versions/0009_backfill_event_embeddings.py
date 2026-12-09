"""backfill semantic text and embeddings for existing events

Events created before embeddings were generated on write have a NULL
embedding, so they were invisible to the semantic part of search and
recommendations. This data migration fills them in.

Revision ID: 0009_backfill_event_embeddings
Revises: 0008_user_event_state
"""

import sqlalchemy as sa

from alembic import op
from app.services.embeddings import generate_event_embedding
from app.services.event_semantics import build_semantic_text

revision = "0009_backfill_event_embeddings"
down_revision = "0008_user_event_state"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    rows = connection.execute(
        sa.text(
            "SELECT id, title, description, category, tags, location "
            "FROM events WHERE embedding IS NULL"
        )
    ).mappings()
    for row in list(rows):
        semantic_text = build_semantic_text(
            title=row["title"],
            description=row["description"],
            category=row["category"],
            tags=list(row["tags"] or []),
            location=row["location"],
        )
        vector = generate_event_embedding(semantic_text)
        connection.execute(
            sa.text(
                "UPDATE events SET semantic_text = :semantic_text, "
                "embedding = CAST(:embedding AS vector) WHERE id = :id"
            ),
            {
                "id": row["id"],
                "semantic_text": semantic_text,
                "embedding": "[" + ",".join(f"{value:.8f}" for value in vector) + "]",
            },
        )


def downgrade() -> None:
    # Data-only migration: the embeddings are derived values and are kept,
    # because the application now writes them on every create and update.
    pass
