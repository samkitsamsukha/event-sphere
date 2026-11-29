from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete

from app.db.session import AsyncSessionLocal, engine
from app.main import app
from app.models.user import User


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as value:
        yield value


async def account(client: AsyncClient, role: str = "CUSTOMER") -> tuple[str, dict[str, str]]:
    email = f"{role.lower()}-{uuid4()}@example.com"
    response = await client.post(
        "/api/auth/register",
        json={"name": "Event State User", "email": email, "password": "password123", "role": role},
    )
    assert response.status_code == 201
    return email, {"Authorization": f"Bearer {response.json()['access_token']}"}


async def cleanup(*emails: str) -> None:
    async with AsyncSessionLocal() as db:
        await db.execute(delete(User).where(User.email.in_(emails)))
        await db.commit()
    await engine.dispose()


async def published_event(client: AsyncClient, publisher_headers: dict[str, str], *, capacity: int) -> int:
    start = datetime.now(UTC) + timedelta(days=4)
    response = await client.post(
        "/api/events",
        headers=publisher_headers,
        json={
            "title": f"State Test {uuid4()}",
            "description": "A test event",
            "category": "Community",
            "tags": [],
            "start_time": start.isoformat(),
            "end_time": (start + timedelta(hours=1)).isoformat(),
            "capacity": capacity,
        },
    )
    assert response.status_code == 201
    event_id = response.json()["id"]
    published = await client.post(f"/api/events/{event_id}/publish", headers=publisher_headers)
    assert published.status_code == 200
    return event_id


@pytest.mark.asyncio
async def test_saved_and_registered_state_is_user_specific_and_idempotent(client: AsyncClient) -> None:
    customer_email, customer_headers = await account(client)
    other_email, other_headers = await account(client)
    publisher_email, publisher_headers = await account(client, "PUBLISHER")
    try:
        event_id = await published_event(client, publisher_headers, capacity=2)

        assert (await client.get("/api/users/me/saved-events", headers=customer_headers)).json() == []
        saved = await client.put(f"/api/users/me/saved-events/{event_id}", headers=customer_headers)
        assert saved.status_code == 200
        assert saved.json() == {"event_id": event_id, "saved": True}
        assert (await client.put(f"/api/users/me/saved-events/{event_id}", headers=customer_headers)).status_code == 200
        assert [event["id"] for event in (await client.get(
            "/api/users/me/saved-events", headers=customer_headers
        )).json()] == [event_id]
        assert (await client.get("/api/users/me/saved-events", headers=publisher_headers)).json() == []

        assert (await client.put(
            f"/api/users/me/registrations/{event_id}", headers=customer_headers
        )).json() == {"event_id": event_id, "registered": True}
        assert (await client.put(
            f"/api/users/me/registrations/{event_id}", headers=customer_headers
        )).json() == {"event_id": event_id, "registered": True}
        assert (await client.get("/api/users/me/registrations", headers=other_headers)).json() == []
        assert (await client.get("/api/users/me/registrations", headers=publisher_headers)).json() == []

        assert (await client.put(
            f"/api/users/me/registrations/{event_id}", headers=publisher_headers
        )).status_code == 200
        full = await client.put(f"/api/users/me/registrations/{event_id}", headers=other_headers)
        assert full.status_code == 409

        removed = await client.delete(
            f"/api/users/me/saved-events/{event_id}", headers=customer_headers
        )
        assert removed.json() == {"event_id": event_id, "saved": False}
        assert (await client.get("/api/users/me/saved-events", headers=customer_headers)).json() == []

        unregistered = await client.delete(
            f"/api/users/me/registrations/{event_id}", headers=customer_headers
        )
        assert unregistered.json() == {"event_id": event_id, "registered": False}
        assert (await client.get("/api/users/me/registrations", headers=customer_headers)).json() == []
        history = await client.get("/api/interactions/me", headers=customer_headers)
        interaction_types = {item["interaction_type"] for item in history.json()}
        assert {"SAVE", "REGISTER"}.issubset(interaction_types)
        assert (await client.put(
            f"/api/users/me/registrations/{event_id}", headers=other_headers
        )).status_code == 200
    finally:
        await cleanup(customer_email, other_email, publisher_email)
