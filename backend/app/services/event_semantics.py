from app.models.event import Event
from app.services.embeddings import generate_event_embedding


def build_semantic_text(
    *,
    title: str,
    description: str,
    category: str | None,
    tags: list[str],
    location: str | None,
) -> str:
    parts = [
        f"Title: {title}",
        f"Description: {description}",
        f"Category: {category or ''}",
        f"Tags: {', '.join(tags)}",
        f"Location: {location or ''}",
    ]
    return " | ".join(parts)


def update_event_semantic_text(event: Event) -> None:
    """Rebuild the event's semantic text and its 384-dimension embedding.

    Both values must stay in sync: semantic search and recommendations compare
    the embedding against query and user-profile vectors.
    """
    event.semantic_text = build_semantic_text(
        title=event.title,
        description=event.description,
        category=event.category,
        tags=event.tags or [],
        location=event.location,
    )
    event.embedding = generate_event_embedding(event.semantic_text)
