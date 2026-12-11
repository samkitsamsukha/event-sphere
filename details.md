# EventSphere — Project Details and Report Source

## Purpose of this document

This file is a factual project brief that can be supplied to another model when
drafting a project report, presentation, or technical summary. It describes the
repository's implemented behavior and known limitations. Do not invent user
study results, adoption figures, production performance metrics, or features
that are not stated here.

## 1. Project overview

**EventSphere** is a web application for discovering events, personalizing
recommendations, and managing event publishing. It combines a React frontend,
a FastAPI REST API, and a PostgreSQL database with pgvector support.

The application supports three user roles:

- **Customer** — discovers events, maintains interests, saves events, registers
  interest, and receives personalized recommendations.
- **Publisher** — creates and manages events, including drafting, publishing,
  editing drafts, cancelling published events, and deleting owned events.
- **Admin** — has elevated event-management access and an admin interface.

The main project goal is to make event discovery more useful than a static
catalog by combining explicit interests, behavior, search activity, event
attributes, and time-related signals.

## 2. Problem and objectives

Event listings can be difficult to navigate when users have to search manually
or rely on generic chronological feeds. EventSphere addresses this with:

1. A searchable, filterable event catalog.
2. User accounts and role-specific experiences.
3. Explicit user interests and behavioral activity.
4. A recommendation pipeline that exposes its component scores in development.
5. Publisher workflows for managing event content.
6. Backend-persisted, user-specific saved-event and registration state.

The project is a working application prototype and local demonstration stack.
The repository does not include evidence of a formal user study, commercial
deployment, or large-scale performance evaluation.

## 3. Functional scope and user workflows

### Customer workflow

1. Register or sign in.
2. Explore published events and filter by keyword, category, location, and
   date.
3. Add interests through the profile.
4. View recommendations and use natural-language-style search.
5. Save an event or register interest.
6. Review saved and registered events in account-specific collections.
7. Cancel a registration or remove a saved event when desired.

Saves and registrations are associated with the authenticated user through
backend records. The frontend fetches those records after authentication and
does not use browser-local event IDs as their source of truth.

### Publisher workflow

1. Create an event as a draft.
2. Edit the draft and provide title, description, category, tags, location,
   start/end times, and optional capacity.
3. Publish the event so it appears in public discovery.
4. Cancel a published event or delete an owned event when appropriate.

### Admin workflow

The admin area provides event-management capabilities beyond the publisher's
own-event scope. Access is protected by the admin role.

## 4. System architecture

```text
React + Vite browser application
              |
       Axios REST client
       Bearer JWT token
              |
      FastAPI application
        |           |
    API routers   Services
        |           |
        +----- Async SQLAlchemy
                    |
          PostgreSQL + pgvector
```

In the Docker Compose deployment, the stack has three services:

| Service | Responsibility |
| --- | --- |
| `frontend` | Production frontend bundle served by Nginx, including SPA routing |
| `backend` | FastAPI application, authentication, business logic, and migrations |
| `db` | PostgreSQL 16 with pgvector; data is held in the named `postgres_data` volume |

### Main code areas

- `frontend/src/App.jsx` — routes, authentication context, event discovery,
  event details, profile, publisher, and admin experiences.
- `frontend/src/api.js` — shared Axios client, token attachment, and 401 handling.
- `frontend/src/eventUtils.js` — event date/time conversion and validation helpers.
- `backend/app/api/` — FastAPI route handlers.
- `backend/app/models/` — SQLAlchemy data models.
- `backend/app/schemas/` — Pydantic request/response contracts.
- `backend/app/services/` — semantic text, embedding, and recommendation logic.
- `backend/app/core/` — configuration, security, error handling, and logging.
- `backend/alembic/versions/` — versioned database schema migrations.
- `backend/tests/` — backend API, recommendation, and hardening tests.

## 5. Technology stack

### Frontend

- React
- Vite
- React Router
- Axios
- CSS with the existing EventSphere visual theme
- Vitest for frontend unit tests

### Backend and data

- Python 3.11 or newer
- FastAPI and Uvicorn
- Pydantic Settings
- SQLAlchemy async ORM and asyncpg
- PostgreSQL 16 and pgvector
- Alembic
- PyJWT
- Argon2 password hashing through `pwdlib`
- pytest, pytest-asyncio, HTTPX, and Ruff for development checks

## 6. Core data concepts

| Entity | Purpose |
| --- | --- |
| `User` | Account identity, email, password hash, role, and timestamps |
| `Event` | Event content, publisher, status, schedule, optional capacity, semantic text, and vector column |
| `Interest` / `UserInterest` | Many-to-many association between users and explicit interest categories/names |
| `Interaction` | Append-only behavioral history such as viewing, clicking, saving, or registering |
| `SearchHistory` | User search text, query embedding, and timestamp |
| `SavedEvent` | Current saved state for one user and one event |
| `EventRegistration` | Current registration/interest state for one user and one event |

The `saved_events` and `event_registrations` tables each enforce a unique
`(user_id, event_id)` pair. Their user IDs are derived from the validated JWT,
not accepted as a client-selected identity.

Event statuses are `DRAFT`, `PUBLISHED`, and `CANCELLED`. Public discovery and
the user collections return published events. The optional event capacity is
checked by the backend when registering; registration requests for a full event
receive an error instead of relying on a frontend-only check.

Current membership and interaction history are intentionally distinct:

- `SavedEvent` and `EventRegistration` define current state.
- `SAVE` and `REGISTER` interactions record behavior for recommendation
  purposes, including historical activity after a user unsaves or unregisters.
- Historical interaction records are not treated as proof of current membership.

## 7. Authentication and security

- Registration and login issue bearer JWT access tokens.
- Access tokens expire after the configured default of 60 minutes.
- Passwords are stored as Argon2 hashes.
- Protected API dependencies validate the token and load the corresponding user.
- The frontend stores the access token under `eventsphere_access_token`, attaches
  it through the shared Axios client, and clears it after a 401 response.
- Event state is kept in frontend memory and reloaded for the authenticated
  account; it is not persisted in local storage.
- Role checks distinguish customer, publisher, and admin operations.
- CORS uses configured origins. Development permits HTTP(S) loopback origins
  (`localhost` and `127.0.0.1`) with optional ports; production uses the explicit
  configured origin allowlist.
- Secrets belong in local environment configuration or a deployment secret
  manager. Do not include real `.env` values in generated reports.

## 8. API capabilities

The API is mounted below `/api`; generated OpenAPI documentation is available at
`/docs`.

### Authentication and account

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET` and `PUT /api/users/me`
- `GET` and `POST /api/users/me/interests`
- `DELETE /api/users/me/interests/{interest_id}`

### Event discovery and publishing

- `GET /api/events` — public published events, with keyword, category, location,
  date, pagination, sorting, and sort-order parameters.
- `GET /api/events/{event_id}` — published event details.
- `GET /api/events/mine` — publisher's events (or all events for admins).
- `POST /api/events` — create a draft.
- `PUT /api/events/{event_id}` — update a draft subject to ownership/role checks.
- `POST /api/events/{event_id}/publish`
- `POST /api/events/{event_id}/cancel`
- `DELETE /api/events/{event_id}`

### Saved events and registrations

- `GET /api/users/me/saved-events`
- `PUT /api/users/me/saved-events/{event_id}`
- `DELETE /api/users/me/saved-events/{event_id}`
- `GET /api/users/me/registrations`
- `PUT /api/users/me/registrations/{event_id}`
- `DELETE /api/users/me/registrations/{event_id}`

Repeated `PUT` operations are idempotent. Registration and cancellation use the
authenticated account's identity.

### Interactions and recommendations

- `POST /api/interactions` — record `VIEW`, `CLICK`, `SEARCH`, `LIKE`, `SAVE`,
  or `REGISTER`.
- `GET /api/interactions/me` — paginated interaction history.
- `GET /api/recommendations` — personalized recommendations for the current user.
- `GET /api/recommendations/debug` — component scores in development/test mode.
- `GET /api/recommendations/search?q=...` — personalized search ranking.
- `GET /api/recommendations/search/history` — recent searches for the current user.

Repeated `VIEW`, `CLICK`, and `SEARCH` interactions within the configured short
five-minute window are rejected as duplicates. The frontend treats those
duplicate responses as non-fatal.

### Health

- `GET /health`
- `GET /health/db`

## 9. Recommendation and search methodology

### Event text and vector representation

Event semantic text combines title, description, category, tags, and location.
The repository's current `embed_text` implementation tokenizes lowercase
alphanumeric text, hashes tokens with SHA-256, maps signed contributions into a
384-dimensional vector, and normalizes the result. This is deterministic and
does not call an LLM.

**Implementation note:** the event model has a 384-dimensional pgvector column,
and the event create/update path in `app/services/event_semantics.py` assigns
`generate_event_embedding` output to `Event.embedding`. Migration `0009`
backfills vectors for events created before that behavior existed. Search
queries and search-history records also receive vectors. The representation is
a deterministic SHA-256 token hash, not a pretrained language-model embedding.
When a user profile vector exists, recommendation candidate generation filters
to events with vectors; when no profile vector exists, it uses chronological
candidates.

### User profile and ranking

The recommendation service builds a weighted profile from interaction vectors
and recent search-history vectors. Base behavior weights are:

| Interaction | Weight |
| --- | ---: |
| `VIEW` | 1 |
| `CLICK` | 2 |
| `LIKE` | 4 |
| `SAVE` | 6 |
| `REGISTER` | 8 |

Behavior decays with age using `exp(-lambda * age_in_days)`; the default lambda
is `0.05`. Search history also contributes to the profile with a smaller
weight. A process-local profile cache has a 60-second lifetime.

Recommendation scoring combines configurable features:

| Feature | Default score weight |
| --- | ---: |
| Semantic similarity | 0.50 |
| Explicit interest match | 0.20 |
| Behavioral score | 0.20 |
| Popularity | 0.05 |
| Recency | 0.05 |

Candidate eligibility includes published status, future start time, the
candidate limit, and exclusion of events in the user's current registration
table. If a profile vector is available, pgvector cosine distance orders vector
candidates; otherwise future events are ordered by start time. Interest matching
uses event category and tags. Debug output exposes the component scores in
development/test environments.

### Search

Authenticated semantic search considers up to 200 published future events,
combines query-vector similarity with lexical term overlap, and returns the
requested top results. The current score uses 78% vector similarity and 22%
lexical overlap. Search queries and their generated vectors are persisted in
`SearchHistory`.

Because event vectors are not currently populated through the event lifecycle,
the vector component may be zero for events without a stored vector; lexical
matching remains part of the search ranking.

## 10. Frontend behavior

- Public landing and Explore pages.
- Search parameters and filters are reflected in the URL.
- Authenticated home page with recommendations and upcoming events.
- Event cards and detail pages show backend-derived save/registration state.
- Saved and Interested pages fetch each collection from its backend endpoint,
  rather than retrieving browser-stored IDs and requesting each event separately.
- Save, unsave, register, and unregister actions update in-memory UI state after
  the backend confirms the operation.
- Collection loading and API errors have visible feedback and retry actions.
- Account changes remount the collection provider, preventing one user's
  in-memory state from appearing for another user.
- Profile interest management, publisher tools, and admin screens are included.

## 11. Database migrations and demo data

Alembic migration history currently ends at `0009_backfill_event_embeddings`.
The migrations cover the initial schema, roles/authentication, discovery fields,
interactions, indexes, search history, user-specific event state, and event
embedding backfill.

The latest event-state migration is additive. It does not import old browser
IDs or infer current membership from historical interactions because those
values cannot be safely associated with an account. Existing PostgreSQL data
and Docker volumes should be preserved during normal upgrades.

The repeatable seed script is `backend/scripts/seed_demo.py`. It provisions
local demo accounts for the admin, customer, and publisher roles and six
published sample events. Seeding is opt-in: set `ALLOW_DEMO_SEED=true` plus
`DEMO_ADMIN_PASSWORD`, `DEMO_CUSTOMER_PASSWORD`, and `DEMO_PUBLISHER_PASSWORD`
in the environment. The script refuses to run in production, never prints
passwords, and never resets an existing user's password or role.

## 12. Running the application

### Docker Compose

From the repository root:

```powershell
Copy-Item .env.example .env
# Set local POSTGRES_PASSWORD, JWT_SECRET_KEY, and demo passwords in .env.
docker compose up --build -d
# Optional, development only:
#   set ALLOW_DEMO_SEED=true in .env, rebuild the backend, then:
#   docker compose exec backend python scripts/seed_demo.py
```

The backend container applies Alembic migrations before starting. The frontend
is served at `http://localhost`, the API at `http://localhost:8000`, and the
OpenAPI UI at `http://localhost:8000/docs`.

### Local development

Start the database using Docker Compose, configure the backend and frontend
environment files, then run:

```powershell 
# In backend, with its Python environment activated:
alembic upgrade head
uvicorn app.main:app --reload

# In frontend:
npm install
npm run dev
```

The Vite frontend defaults to `http://127.0.0.1:8000/api`. The API database
connection must point to a PostgreSQL instance with pgvector enabled.

## 13. Verification and project results

The repository currently has automated tests for authentication, event
management, recommendations, interactions, hardening, and frontend utilities.
At the time this document was prepared:

- Backend test suite: **27 passed**.
- Frontend tests: **5 passed**.
- Frontend production build: passed.
- Ruff checks on the changed backend files: passed.
- An API-level smoke test using the seeded customer and publisher accounts
  verified separate saved/registered collections, independent publisher
  registration, save removal, unregistering, and subsequent collection reads.
  The test's temporary event was deleted afterward.
- The standard frontend lint command still reports two existing
  `react-hooks/set-state-in-effect` warnings in publisher/admin loaders. The
  remaining lint checks pass when that existing rule is excluded.

These are repository test results, not user-study findings or production
performance metrics. A full browser end-to-end suite is not currently present.

## 14. Limitations and future work

1. **Embedding quality:** the current deterministic token-hash representation
   is not a pretrained semantic-language model. Evaluate a suitable embedding
   model if stronger semantic matching is a project requirement.
2. **Authentication hardening:** the access token is stored in browser local
   storage; consider an HttpOnly refresh-token design and token revocation.
3. **Scaling:** profile caching is process-local; use shared caching if multiple
   API workers need consistent cache invalidation.
4. **Background work:** move expensive embedding generation to a background
   worker if event volume makes synchronous processing a bottleneck.
5. **Evaluation:** add browser end-to-end tests, recommendation-quality
   evaluation, load tests, and a documented user study before making claims
   about usability or recommendation effectiveness.

## 15. Suggested report structure

A report generated from this brief can use the following structure:

1. **Introduction** — event discovery problem, project motivation, and goals.
2. **Objectives and scope** — supported user roles and included workflows.
3. **Methodology** — system architecture, data model, API design, authentication,
   recommendation/search pipeline, and testing approach.
4. **Implementation** — frontend, backend, database, migrations, and deployment.
5. **Results** — implemented capabilities and the verification results in
   Section 13.
6. **Discussion** — design decisions, account isolation, strengths, and
   limitations, especially event-vector population and embedding quality.
7. **Conclusion and future work** — summarize the prototype and prioritize the
   improvements in Section 14.

When drafting, distinguish between implemented behavior, test results, and
future work. Do not describe a proposed improvement as already implemented, and
do not infer user satisfaction, recommendation accuracy, or production
readiness from the automated tests.
