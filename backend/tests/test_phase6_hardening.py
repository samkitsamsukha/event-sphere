import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import settings
from app.main import app


@pytest.mark.asyncio
async def test_health_endpoint_does_not_expose_configuration() -> None:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert "secret" not in response.text.lower()


@pytest.mark.asyncio
async def test_validation_errors_use_consistent_envelope() -> None:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post("/api/auth/login", json={"email": "not-an-email"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == 422


@pytest.mark.parametrize("origin", ["http://localhost:5174", "http://127.0.0.1:5174"])
@pytest.mark.asyncio
async def test_development_cors_allows_vite_fallback_ports(origin: str) -> None:
    if settings.environment.lower() not in {"development", "dev", "test"}:
        pytest.skip("Loopback fallback ports are allowed only in development")

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.options(
            "/api/auth/login",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin
