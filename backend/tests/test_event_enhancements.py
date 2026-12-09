from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient

from app.db.session import AsyncSessionLocal
from app.main import app
from app.models.event import Event
from tests.test_phase3_events import cleanup, create_user, event_payload


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as value:
        yield value


@pytest.mark.asyncio
async def test_created_and_updated_events_get_embeddings(client: AsyncClient) -> None:
    email, headers = await create_user(client, "PUBLISHER")
    try:
        created = await client.post("/api/events", headers=headers, json=event_payload())
        assert created.status_code == 201
        event_id = created.json()["id"]
        async with AsyncSessionLocal() as db:
            first = list((await db.get(Event, event_id)).embedding)
        assert len(first) == 384

        updated = await client.put(
            f"/api/events/{event_id}", headers=headers, json={"title": "Live Jazz Night"}
        )
        assert updated.status_code == 200
        async with AsyncSessionLocal() as db:
            second = list((await db.get(Event, event_id)).embedding)
        assert second != first
    finally:
        await cleanup(email)


@pytest.mark.asyncio
async def test_upcoming_filter_and_registered_count(client: AsyncClient) -> None:
    publisher_email, publisher = await create_user(client, "PUBLISHER")
    customer_email, customer = await create_user(client, "CUSTOMER")
    marker = uuid4().hex[:10]
    try:
        past_start = datetime.now(UTC) - timedelta(days=3)
        past = await client.post(
            "/api/events",
            headers=publisher,
            json=event_payload(
                title=f"Past {marker}",
                start_time=past_start.isoformat(),
                end_time=(past_start + timedelta(hours=2)).isoformat(),
            ),
        )
        future = await client.post(
            "/api/events", headers=publisher, json=event_payload(title=f"Future {marker}")
        )
        for response in (past, future):
            await client.post(f"/api/events/{response.json()['id']}/publish", headers=publisher)

        everything = await client.get("/api/events", params={"keyword": marker})
        upcoming = await client.get("/api/events", params={"keyword": marker, "upcoming": True})
        assert {item["title"] for item in everything.json()} == {f"Past {marker}", f"Future {marker}"}
        assert [item["title"] for item in upcoming.json()] == [f"Future {marker}"]

        future_id = future.json()["id"]
        assert (await client.get(f"/api/events/{future_id}")).json()["registered_count"] == 0
        await client.put(f"/api/users/me/registrations/{future_id}", headers=customer)
        assert (await client.get(f"/api/events/{future_id}")).json()["registered_count"] == 1
    finally:
        await cleanup(publisher_email, customer_email)
