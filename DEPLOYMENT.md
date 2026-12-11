# Deploying EventSphere (Render + Vercel + managed PostgreSQL)

This guide deploys the React frontend to Vercel, the FastAPI backend to Render,
and PostgreSQL with `pgvector` to a managed database. It does not run any
deployment for you.

Architecture:

```text
Browser --HTTPS--> Vercel (static React/Vite SPA)
                       |
                       | Bearer JWT + JSON over HTTPS, exact CORS origin
                       v
                 Render Web Service (FastAPI Docker, backend/)
                       |
                       | asyncpg + SQLAlchemy
                       v
                 Managed PostgreSQL 16 + pgvector
```

## 0. Prerequisites

- A GitHub repository containing this project, with `main` as the deploy branch.
- A Render account.
- A Vercel account.
- A PostgreSQL 16 database that supports the `vector` and `pg_trgm` extensions.
  Render PostgreSQL supports both; many other managed providers do too.

Generate a JWT secret locally without pasting it into chat or source control:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Paste the result directly into Render's secret field.

## 1. Local development configuration (for reference)

Local Docker reads the root `.env` (copy from `.env.example`):

```dotenv
POSTGRES_USER=eventsphere
POSTGRES_PASSWORD=<local-password>
POSTGRES_DB=eventsphere
JWT_SECRET_KEY=<at-least-32-random-characters>
CORS_ORIGINS=http://localhost
VITE_API_URL=http://localhost:8000/api
ENVIRONMENT=development
```

Start the stack:

```powershell
docker compose up --build -d
```

Optional demo seeding (development only):

```dotenv
ALLOW_DEMO_SEED=true
DEMO_ADMIN_PASSWORD=<local-demo-password>
DEMO_CUSTOMER_PASSWORD=<local-demo-password>
DEMO_PUBLISHER_PASSWORD=<local-demo-password>
```

```powershell
docker compose up --build -d backend
docker compose exec backend python scripts/seed_demo.py
```

Production deployments must use `ENVIRONMENT=production`, must not set
`ALLOW_DEMO_SEED=true`, and must not run the seed script.

## 2. Create the PostgreSQL database

1. Create a PostgreSQL 16 instance in the same region as the backend.
2. Enable `pgvector` (Render supports it). If migrations cannot create the
   extension, connect as the database owner and run:

   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   CREATE EXTENSION IF NOT EXISTS pg_trgm;
   ```

3. Copy the **internal** connection URL for the Render backend (same region,
   private networking).
4. Convert the driver scheme for asyncpg:

   ```text
   postgresql://USER:PASSWORD@HOST/DATABASE
   -> postgresql+asyncpg://USER:PASSWORD@HOST/DATABASE
   ```

   URL-encode special characters in `USER` and `PASSWORD` (`@` → `%40`,
   `#` → `%23`, `%` → `%25`). If the URL is external, append `?ssl=require`
   (asyncpg's SSL parameter) and test the connection.
5. Keep the database private. Do not enable public access unless required.

Verify after the first deploy:

```sql
SELECT extversion FROM pg_extension WHERE extname = 'vector';
SELECT extversion FROM pg_extension WHERE extname = 'pg_trgm';
SELECT version_num FROM alembic_version;
```

## 3. Deploy the backend to Render

Create a **Web Service** from the repository:

| Setting | Value |
| --- | --- |
| Branch | `main` |
| Root Directory | `backend` |
| Runtime | Docker |
| Dockerfile Path | `Dockerfile` |
| Health Check Path | `/health` |
| Instance count | 1 initially |

Environment variables (Render dashboard → Environment):

```dotenv
DATABASE_URL=postgresql+asyncpg://USER:PASSWORD@HOST/DATABASE
JWT_SECRET_KEY=<generated-secret>
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
CORS_ORIGINS=https://<your-app>.vercel.app
ENVIRONMENT=production
LOG_LEVEL=INFO
DB_POOL_SIZE=10
DB_MAX_OVERFLOW=20
RUN_MIGRATIONS=true
```

Notes:

- Do **not** set `PORT`; Render supplies it and the container binds to
  `${PORT:-8000}`.
- `CORS_ORIGINS` must be an exact HTTPS origin with no trailing slash and no
  `*`. Add custom domains or the `www` variant comma-separated.
- In production the backend rejects localhost CORS origins and placeholder JWT
  secrets, and disables `/docs`, `/redoc`, and `/openapi.json`.
- `backend/scripts/` is not included in the production image. Demo seeding is
  impossible in the deployed container.

### Migrations once per deployment

By default the container runs `alembic upgrade head` on startup, which is fine
for a single instance. For multiple instances, set `RUN_MIGRATIONS=false` and
run migrations once per release:

- Render: add a **Pre-Deploy Command** such as `alembic upgrade head`, or run a
  one-off job using the same image and environment variables.
- Keep only one migration runner active at a time to avoid concurrent upgrades.

Deploy and watch the logs for a successful migration and
`Uvicorn running on http://0.0.0.0:<port>`. Then verify:

```text
https://<backend>.onrender.com/health
https://<backend>.onrender.com/health/db
```

Both should return `{"status":"ok"}`.

## 4. Deploy the frontend to Vercel

Import the same repository and configure:

| Setting | Value |
| --- | --- |
| Root Directory | `frontend` |
| Framework Preset | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm ci` |
| Node.js Version | 22.x |

Environment variables (Production):

```dotenv
VITE_API_URL=https://<backend>.onrender.com/api
VITE_SHOW_DEMO_ACCOUNTS=false
```

`VITE_API_URL` is compiled into the bundle at build time:

- It must be browser-visible, use HTTPS, and end with `/api`.
- Never put secrets in `VITE_*` variables.
- Redeploy after changing it.
- `frontend/vercel.json` provides SPA routing (deep links such as `/explore`
  and `/events/1`), security headers, and a CSP. The CSP allows HTTPS API calls
  without hardcoding a backend domain; tighten `connect-src` to your backend
  origin once it is known.

## 5. Finalize CORS

1. Copy the exact production Vercel URL (for example
   `https://event-sphere.vercel.app`).
2. Set Render `CORS_ORIGINS` to that origin, plus any custom domains.
3. Redeploy the backend if the value changed.
4. Sign in from the Vercel site and confirm the browser receives
   `Access-Control-Allow-Origin` for the API request.

Vercel preview deployments use dynamic URLs and are not covered by a fixed
allowlist. Test on the production alias, or add each preview origin explicitly.

## 6. Post-deploy verification

- `GET /health` and `GET /health/db` return `{"status":"ok"}`.
- Register a customer account and sign in.
- Register a publisher account, create and publish an event.
- Run a semantic search and load recommendations.
- Save and register for an event, then reload and confirm the state persists.
- Directly open and refresh `/explore`, `/events/<id>`, `/profile`, and
  `/admin`.
- Confirm `/api/recommendations/debug` returns 404.
- Confirm `/docs` is not exposed.
- Confirm logs contain no secrets and no demo credentials.
- Confirm `alembic_version` matches the expected head
  (`0009_backfill_event_embeddings`).

## 7. Rollback and safety

- Keep database backups enabled.
- Run migrations forward only; do not downgrade a production database unless
  you have verified the data impact.
- Rotate `JWT_SECRET_KEY` if it is ever exposed. Rotating invalidates existing
  access tokens, so users must sign in again.
- Never enable `ALLOW_DEMO_SEED` in production and never seed against a public
  database.
