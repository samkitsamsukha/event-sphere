# EventSphere Backend

FastAPI + PostgreSQL + pgvector + SQLAlchemy + Alembic backend starter for the EventSphere personalized event discovery platform.

## 1. Project overview

EventSphere is a personalized event discovery platform. The backend provides
authentication, publisher event management, explicit interests, behavioral
interaction tracking, embeddings, and explainable recommendations.

## 2. Architecture

```text
React/Vite frontend
        |
      REST/JSON + JWT
        |
FastAPI routers -> services -> async SQLAlchemy
        |                         |
     Pydantic                 PostgreSQL + pgvector
```

The recommendation path is `interactions -> weighted profile -> pgvector
candidates -> eligibility filters -> transparent ranking`. An LLM is not
called for clicks or recommendations.

### Architecture diagrams

```mermaid
flowchart LR
  UI[React frontend] --> API[FastAPI]
  API --> S[Services]
  S --> DB[(PostgreSQL + pgvector)]
```

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as Database
  B->>A: Login credentials
  A->>D: Verify Argon2 hash
  A-->>B: JWT access token
  B->>A: Bearer JWT
  A-->>B: Protected response
```

```mermaid
flowchart LR
  P[Publisher] --> C[Create draft]
  C --> U[Update draft]
  U --> V[Publish]
  V --> X[Cancel]
```

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as Database
  B->>A: VIEW/CLICK/SAVE/REGISTER
  A->>D: Validate user and event
  D-->>A: Persist interaction
  A-->>B: Interaction response
```

```mermaid
flowchart LR
  I[User behavior] --> W[Interaction weights]
  W --> T[Time decay]
  T --> P[User preference vector]
  P --> V[Vector candidate generation]
  V --> F[Eligibility filtering]
  F --> R[Transparent ranking]
  R --> O[Recommendations]
```

## 3. Tech stack

- React, Vite, Tailwind CSS, React Router
- FastAPI, Pydantic Settings, PyJWT, pwdlib/Argon2
- SQLAlchemy async, asyncpg, PostgreSQL, Alembic
- pgvector with deterministic SHA-256 token-hashing embeddings

## 4. Repository structure

- `backend/app/api`: HTTP routers
- `backend/app/services`: embeddings, semantic text, recommendations
- `backend/app/models`: SQLAlchemy models
- `backend/app/schemas`: request/response contracts
- `backend/alembic`: database migrations
- `frontend/src`: React application and API client
- `backend/tests`: backend unit and integration tests

## 5. Local setup

```bash
docker compose up -d db
```

## 6. Environment variables

Windows PowerShell:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

macOS/Linux:

```bash
python3.11 -m venv .venv
source .venv/bin/activate
```

Backend requires `DATABASE_URL` and a JWT secret with at least 32 characters.
`CORS_ORIGINS` is an explicit comma-separated allowlist; wildcard origins are
rejected. Copy [`backend/.env.example`](./.env.example) for local defaults and
never commit `.env`. The backend always reads its own `.env`, regardless of the
directory used to launch Uvicorn; process environment variables take precedence.
In development, CORS additionally allows HTTP(S) origins on `localhost` and
`127.0.0.1` with any port, so Vite's fallback ports work. Production uses only
the configured `CORS_ORIGINS`.

Set `ENVIRONMENT=production` in deployments (this is also the application
default when the variable is missing). In that mode the backend rejects
localhost/loopback CORS origins and placeholder JWT secrets at startup, disables
Swagger/ReDoc/OpenAPI, and the demo seed script refuses to run. Local example
files and the root Docker Compose setup set `ENVIRONMENT=development`. Connection pool
sizes can be tuned with `DB_POOL_SIZE` (default 10) and `DB_MAX_OVERFLOW`
(default 20); lower them for small managed PostgreSQL plans.

Frontend uses `VITE_API_URL`, documented in `frontend/.env.example`. Production
builds require it; local development alone keeps the loopback fallback.

## 7. Docker setup

From the repository root:

```powershell
copy .env.example .env
docker compose up --build
```

Production secrets are supplied through the environment and are not baked into
images. The backend container runs migrations before Uvicorn; the frontend is
served by Nginx with SPA fallback.

## 8. Database setup

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
```

## 9. Alembic migrations

```bash
alembic revision --autogenerate -m "initial schema"
alembic upgrade head
```

The initial migration should include the `vector` extension and embedding column. If your generated migration does not include the extension, add `op.execute("CREATE EXTENSION IF NOT EXISTS vector")` before creating vector columns.

The current migration head is `0009_backfill_event_embeddings`. The migrations add:

- `(status, start_time)` for public schedule filtering
- category filtering index
- pg_trgm semantic text search index
- HNSW cosine index on `events.embedding`
- interaction lookup indexes
- user-specific `saved_events` and `event_registrations` tables, each with a
  unique `(user_id, event_id)` constraint
- a data migration (`0009`) that computes embeddings for events created before
  embeddings were generated on every create and update

The new event-state migration is additive and does not migrate browser-local
IDs or infer current membership from historical `SAVE`/`REGISTER` interactions.
Run `alembic upgrade head` from the backend directory before starting the API.

The HNSW index is appropriate because recommendation candidate generation uses
cosine distance and pgvector supports HNSW approximate nearest-neighbor search.
It is intentionally created once in migration code, not per request.

To demonstrate migrations live on a throwaway database, follow
[`../ALEMBIC_MIGRATION_DEMO.md`](../ALEMBIC_MIGRATION_DEMO.md). Its extra demo
revisions live in `alembic_demo/` and are loaded only by `alembic_demo.ini`.

## 10. Running backend

```bash
uvicorn app.main:app --reload
```

Open:
- http://127.0.0.1:8000/health
- http://127.0.0.1:8000/docs

## 11. Running frontend

```powershell
cd frontend
npm ci
npm run dev
```

## 12. API documentation

Open `/docs` for the generated OpenAPI documentation. Health endpoints are
`/health` and `/health/db`.

## 13. Authentication architecture

Passwords are hashed with Argon2. Login and registration return short-lived JWT
access tokens. Protected dependencies validate signature, algorithm, expiration,
and subject before loading the user. The frontend stores the token locally,
adds it only through the centralized client, and clears it on a 401 response.

## 14. Recommendation architecture

User behavior is weighted (`REGISTER > SAVE > LIKE > CLICK > VIEW`) and decayed
with `exp(-lambda * age_days)`. Event embeddings form a normalized user
preference vector. pgvector generates candidates, then category/interest,
behavior, popularity, recency, future-date, status, and registration filters
are applied before weighted ranking.

Event and query embeddings are produced by `app/services/embeddings.py`, which
lowercases text, tokenizes alphanumeric terms, hashes each term with SHA-256,
maps signed token contributions into a 384-dimensional vector, and normalizes
it. This is deterministic, CPU-only, and calls no pretrained model or external
API. Event create/update assigns the generated vector to `Event.embedding` via
`app/services/event_semantics.py`, and migration `0009` backfills older rows.

## 15. Interaction tracking

`POST /api/interactions` accepts `VIEW`, `CLICK`, `SEARCH`, `LIKE`, `SAVE`, and
`REGISTER`. Repeated short-window view/click/search records are rejected.
Interaction history is paginated.

## 16. Saved events and registrations

Authenticated users can list saved events with `GET /api/users/me/saved-events`
and registrations with `GET /api/users/me/registrations`. Use `PUT` and `DELETE`
on `/api/users/me/saved-events/{event_id}` or
`/api/users/me/registrations/{event_id}` to change the current state. The user
identity always comes from the JWT. Repeated saves and registrations are
idempotent; registration is serialized per event and enforces the optional event
capacity. Membership tables are authoritative, while `SAVE` and `REGISTER`
interaction records remain recommendation/behavior history.

## 17. Testing

```powershell
cd backend
python -m pytest -q
python -m ruff check app tests

cd ..\frontend
npm test
npm run lint
npm run build
```

The backend tests cover authentication, authorization, event lifecycle,
interactions, recommendations, deterministic embeddings, and hardening
endpoints. The frontend test suite covers token storage; browser flow checks
should be run against both services.

## 17. Deployment

See [`../DEPLOYMENT.md`](../DEPLOYMENT.md) for Render, Vercel, and managed
PostgreSQL/pgvector steps.

The container runs `alembic upgrade head` before Uvicorn by default. For
multi-instance deployments, set `RUN_MIGRATIONS=false` and run migrations once
per release (for example a Render pre-deploy command or a one-off job):

```bash
alembic upgrade head
```

The container binds to `${PORT:-8000}`. Render supplies `PORT` automatically.

## 18. Known limitations

- JWTs are bearer tokens stored in browser local storage; an HttpOnly refresh
  token strategy is a future hardening option.
- Embedding generation is currently an application service and should be moved
  to a background worker for high-volume publishing.
- Recommendation profile caching is process-local and expires after 60 seconds.
- Historical `SAVE`/`REGISTER` interactions are not current membership state;
  browser-local membership IDs are not imported because their user ownership
  cannot be determined safely.

## 19. Future improvements

- Refresh-token rotation and token revocation
- Background embedding jobs and monitoring
- Redis or shared cache when multiple API workers need shared recommendation cache
- Full browser E2E tests in CI

## Current scope

Implemented:
- User registration and login at `/api/auth/register` and `/api/auth/login`
- Argon2 password hashing and JWT bearer access tokens
- Authenticated user endpoint at `/api/auth/me`
- Customer and publisher role dependencies
- Profile retrieval and updates at `/api/users/me`
- Explicit interest relationships with add/list/remove endpoints at
  `/api/users/me/interests`
- Publisher event creation
- Publisher event update, publish, cancel, delete, and own-event listing
- Public published-event listing and detail discovery with keyword, category,
  location, date, pagination, and sorting filters
- Deterministic event semantic text generation and reusable lazy-loaded embeddings
- Behavioral interaction tracking at `/api/interactions`
- Configurable, explainable recommendations at `/api/recommendations`
- SQLAlchemy async database access
- Alembic migrations
- pgvector column
- Deterministic SHA-256 token-hashing embedding service (384 dimensions, no ML model or download)

The current migration head is `0009_backfill_event_embeddings`. Apply all migrations with:

```bash
alembic upgrade head
```

Recommendations use explicit interests, weighted behavioral history, time decay,
semantic embeddings, vector candidate generation, popularity, and recency. The
debug endpoint is development-only.

Interaction types are `VIEW`, `CLICK`, `SEARCH`, `LIKE`, `SAVE`, and `REGISTER`.
Short-window duplicate `VIEW`, `CLICK`, and `SEARCH` events are rejected.

Recommendation pipeline:

```text
event -> semantic text -> 384d embedding
     -> pgvector candidate generation
     -> eligibility filtering
     -> interest/behavior/recency/popularity features
     -> transparent weighted ranking
     -> recommendations
```

## Frontend integration

From `frontend`, configure:

```text
VITE_API_URL=http://127.0.0.1:8000/api
```

The React app stores the access token in local storage under
`eventsphere_access_token`, attaches it through the centralized Axios client,
and clears it after a `401 Unauthorized` response. Start both applications:

```powershell
# backend
uvicorn app.main:app --reload

# frontend
npm run dev
```

The frontend communicates with the backend through `frontend/src/api.js`.
