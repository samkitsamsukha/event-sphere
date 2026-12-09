# Alembic migration demo: presenter guide

This guide walks you through a live demonstration of database migrations in
EventSphere, written for presenting to faculty. It takes about **10 to 15
minutes** and needs only one terminal.

You will show the audience how to:

1. Build the complete EventSphere schema from an empty database using the project's
   9 real migrations.
2. Add a column to a table that already has data.
3. Create a new table whose rules (foreign keys, `CHECK`, `UNIQUE`) are enforced by
   the database itself.
4. Run a data migration with the **expand → backfill → contract** pattern.
5. Preview the exact SQL a migration will run, without running it.
6. Roll back (downgrade) step by step without losing data.

> **Safe by design.** The demo runs on a separate, throwaway database
> (`eventsphere_migration_demo`). Your real EventSphere data is never touched. The demo
> migrations live in their own folder and are loaded only by a separate config file, so
> the app, the normal `alembic` command and the Docker image never see them.

---

## 1. Concepts in 60 seconds (your opening)

| Idea | One-line explanation |
| --- | --- |
| **Migration** | A versioned Python script that changes the database schema: `upgrade()` applies it, `downgrade()` undoes it. |
| **Revision chain** | Each migration names its parent (`down_revision`), forming a linked list: `0001 → 0002 → … → 0009`. |
| **`alembic_version` table** | Alembic stores the database's current revision in this one-row table. That is how it knows what still needs to run. |
| **Why not `create_all()`?** | `create_all()` can only create tables that do not exist. It cannot add a column, change a type, move data or roll back. Migrations can, repeatably, on every environment (laptop, CI, Azure). |
| **Transactional DDL** | PostgreSQL can roll back schema changes. If a migration fails halfway, nothing is half-applied. |

EventSphere's **real** migration history (in `backend/alembic/versions/`):

| Revision | What it does | Pattern worth mentioning |
| --- | --- | --- |
| `0001_initial` | `users`, `events`, enable `pgvector` | Creates a PostgreSQL extension and enum types |
| `0002_auth_interests` | `interests`, `user_interests` | Many-to-many join table |
| `0003_event_discovery_fields` | `category`, `tags`; `semantic_text` NOT NULL | Fills NULLs **before** adding NOT NULL |
| `0004_interactions` | `interactions` + enum | Behavioural tracking table |
| `0005_performance_indexes` | Trigram GIN + HNSW vector indexes | Raw SQL via `op.execute` for index types Alembic does not model |
| `0006_admin_role` | Adds `ADMIN` to the `user_role` enum | An **irreversible** change: PostgreSQL cannot remove an enum value, so `downgrade()` is a no-op |
| `0007_search_history` | `search_history` with vector column | |
| `0008_user_event_state` | `saved_events`, `event_registrations` | Unique constraints for idempotent saves |
| `0009_backfill_event_embeddings` | Computes embeddings for existing events | A **data migration**: no schema change, only data |

In production, the backend container runs `alembic upgrade head` on every start (see
`backend/Dockerfile`), so a deploy always brings the database up to date automatically.

---

## 2. What the demo kit contains

| File | Purpose |
| --- | --- |
| `backend/alembic_demo.ini` | Alembic config that loads the real migrations **plus** the demo ones. Used with `alembic -c alembic_demo.ini …`. |
| `backend/alembic_demo/versions/demo_0010_add_ticket_price.py` | **Demo 1**: add a `NOT NULL` column (with a default) and a `CHECK` constraint to a table that has rows. |
| `backend/alembic_demo/versions/demo_0011_create_event_reviews.py` | **Demo 2**: create the `event_reviews` table with foreign keys, a `CHECK` (rating 1 to 5), a `UNIQUE` (one review per user per event) and an index. |
| `backend/alembic_demo/versions/demo_0012_add_event_slug.py` | **Demo 3**: data migration using expand → backfill → contract to add a required, unique `slug`. |
| `backend/scripts/alembic_demo.py` | Helper: create, seed, inspect and drop the demo database, test constraints, and rehearse the whole demo. |

The demo revisions continue the real chain:

```text
0001 → … → 0008 → 0009_backfill_event_embeddings → demo_0010 → demo_0011 → demo_0012
                  └──────── real head ─────────┘   └──────── demo only ────────┘
```

---

## 3. Prerequisites (do this before the presentation)

1. **Start PostgreSQL.** From the repository root:

   ```powershell
   docker compose up -d db
   ```

   The database is exposed on `localhost:5433`.

2. **Have a working `backend/.env`.** Its `DATABASE_URL` must point to that server
   (for example `postgresql+asyncpg://eventsphere:<password>@localhost:5433/eventsphere`).
   The demo derives its own database name from it.

3. **Open a terminal in `backend` and activate the virtual environment:**

   ```powershell
   Set-Location backend
   .\.venv\Scripts\Activate.ps1
   ```

   (macOS/Linux: `source .venv/bin/activate`.) After activation, `alembic` and `python`
   come from the project's environment.

4. **Rehearse once.** This runs every step of the demo automatically, then cleans up:

   ```powershell
   python scripts/alembic_demo.py rehearse
   ```

   It should end with `Rehearsal finished: every upgrade and downgrade ran cleanly.`

5. **Presentation tips:** use a large terminal font, keep a split-screen editor open on
   `backend/alembic_demo/versions/`, and widen the terminal to about 120 columns so the
   tables do not wrap.

---

## 4. The live demo, step by step

Every command below runs from the `backend` folder with the virtual environment active.
The **Say** notes are suggested talking points.

### Step 0: Create the throwaway database

```powershell
python scripts/alembic_demo.py create-db
```

The command prints a line like the one below. **Copy and run it**: it points Alembic at
the demo database for this terminal only.

```powershell
$env:DATABASE_URL = "postgresql+asyncpg://eventsphere:<password>@localhost:5433/eventsphere_migration_demo"
```

> **Say:** "Alembic reads the database URL from the environment, the same way the app
> does in Docker and Azure. I'm pointing it at an empty database created just for this
> demo."

### Step 1: Show the migration history

```powershell
alembic -c alembic_demo.ini history
alembic -c alembic_demo.ini current
```

- `history` lists the whole chain, newest first, from `demo_0012` down to `0001_initial`.
- `current` prints only log lines and **no revision**, because the database is empty.

> **Say:** "Every migration knows its parent. Alembic walks this chain. `current` is
> empty because this database has never been migrated."

### Step 2: Build the real schema from nothing

```powershell
alembic -c alembic_demo.ini upgrade 0009_backfill_event_embeddings
python scripts/alembic_demo.py inspect
```

You will see nine `Running upgrade …` lines, one per real migration. `inspect` shows:

- current revision: `0009_backfill_event_embeddings`
- all application tables (`users`, `events`, `interactions`, `saved_events`, …)
- the columns of `events`

> **Say:** "In one command the database went from empty to the exact schema production
> runs. A new developer or a new Azure environment gets the same result."

### Step 3: Add sample data

```powershell
python scripts/alembic_demo.py seed
python scripts/alembic_demo.py inspect
```

This creates one organiser and four events. **Two of them are both called "Open Source
Breakfast".** That is deliberate, and it matters in Demo 3.

> **Say:** "Real databases are never empty when you change them. Migrations must keep
> existing data valid. That is the hard part, and it's what the next three demos show."

### Step 4 (Demo 1): Add a column to a table with data

Open `alembic_demo/versions/demo_0010_add_ticket_price.py` and point out:

- `nullable=False` **with** `server_default=0.00`, so existing rows get a value
- `create_check_constraint(… "ticket_price >= 0")`
- `downgrade()` removes exactly what `upgrade()` added, in reverse order

```powershell
alembic -c alembic_demo.ini upgrade +1
python scripts/alembic_demo.py inspect
```

The `events` table now has a `ticket_price` column, and every existing event shows `0.00`.

> **Say:** "`+1` means 'apply the next migration only'. Without the server default this
> would fail: PostgreSQL can't add a required column when rows already exist."

### Step 5 (Demo 2): A new table where the database enforces the rules

Open `demo_0011_create_event_reviews.py`. Point out the foreign keys with
`ON DELETE CASCADE`, `CHECK (rating BETWEEN 1 AND 5)`, and `UNIQUE (user_id, event_id)`.

```powershell
alembic -c alembic_demo.ini upgrade +1
python scripts/alembic_demo.py test-constraints
```

Expected output:

```text
  ACCEPTED   A valid 5-star review
  REJECTED   A rating of 6 (outside 1-5)
             -> CheckViolationError: … violates check constraint "ck_event_reviews_rating_range"
  REJECTED   A second review of the same event by the same user
             -> UniqueViolationError: … violates unique constraint "uq_event_reviews_user_event"
  REJECTED   A negative ticket price
             -> CheckViolationError: … violates check constraint "ck_events_ticket_price_non_negative"
```

> **Say:** "These rules live in the schema, not just in application code. Even a buggy
> script or a manual SQL query can't store invalid data. The migration is what put the
> rules there, versioned and reviewable."

### Step 6 (Demo 3): Data migration with expand → backfill → contract

Open `demo_0012_add_event_slug.py` and walk through its three commented steps:

1. **expand**: add `slug` as **nullable**
2. **backfill**: one `UPDATE` computes a slug for every existing row
3. **contract**: make it `NOT NULL` and add a `UNIQUE` index

First, **preview the SQL without running it** (offline mode):

```powershell
alembic -c alembic_demo.ini upgrade demo_0011_create_event_reviews:demo_0012_add_event_slug --sql
```

This prints the exact `ALTER TABLE`, `UPDATE` and `CREATE UNIQUE INDEX` statements,
wrapped in `BEGIN; … COMMIT;`. Nothing touches the database.

> **Say:** "In many companies a DBA reviews this generated SQL before a production
> deploy. Offline mode makes that possible."

Then run it for real:

```powershell
alembic -c alembic_demo.ini upgrade head
python scripts/alembic_demo.py inspect
```

The `slug` column is now `NOT NULL`, and the rows show:

```text
  id | title                 | ticket_price | slug
  1  | Open Source Breakfast | 0.00         | open-source-breakfast-1
  2  | Night Market Sessions | 0.00         | night-market-sessions-2
  3  | Designing Tomorrow    | 0.00         | designing-tomorrow-3
  4  | Open Source Breakfast | 0.00         | open-source-breakfast-4
```

> **Say:** "Two events share a title, but the id suffix keeps their slugs unique, so the
> UNIQUE index succeeds. If we had added NOT NULL first, the migration would have failed on
> the existing rows. Expand, backfill, contract avoids that."

### Step 7: Roll back

Undo one migration:

```powershell
alembic -c alembic_demo.ini downgrade -1
python scripts/alembic_demo.py inspect
```

`slug` and its index are gone. `ticket_price`, `event_reviews` and **all four event rows
are still there**.

Return to the real production head:

```powershell
alembic -c alembic_demo.ini downgrade 0009_backfill_event_embeddings
alembic -c alembic_demo.ini current
python scripts/alembic_demo.py inspect
```

`current` prints `0009_backfill_event_embeddings`. The schema matches the app again, and the
seeded events survived every step.

> **Say:** "Every change is reversible and repeatable. If a deploy goes wrong, we can step
> back one revision at a time."

**Optional:** run `alembic -c alembic_demo.ini upgrade head` again to show that migrations
can be re-applied cleanly.

### Step 8: Clean up

```powershell
python scripts/alembic_demo.py drop-db
Remove-Item Env:DATABASE_URL
```

(bash/zsh: `unset DATABASE_URL`.) Removing the variable matters: until you do, this
terminal still points Alembic at the demo database.

---

## 5. If they ask "How do you create a migration?"

```powershell
# An empty migration that you fill in by hand
alembic revision -m "add event ticket price"

# Let Alembic compare the SQLAlchemy models with the database and draft the operations
alembic revision --autogenerate -m "describe the change"
```

Explain that autogenerate drafts a migration by diffing `app/models` against the live
database, but **always needs review**. It cannot detect renames (it sees a drop plus an
add), it does not know about data backfills, and it does not model special index types
such as this project's HNSW and trigram indexes. That is why several EventSphere migrations
are hand-written.

> Run these against your normal development database, not the demo one, and delete any
> file you generate during a presentation so it does not end up in the real chain.

---

## 6. Likely questions and short answers

**What happens if a migration fails halfway?**
PostgreSQL supports transactional DDL. EventSphere's `alembic/env.py` runs the whole
`upgrade` command inside one transaction, so if any migration fails, every change in that
run is rolled back. `alembic_version` still holds the revision you started from, and you
can fix the migration and run it again.

**How does Alembic know what to run?**
It reads the revision stored in `alembic_version`, finds that node in the chain, and runs
every `upgrade()` between it and the target.

**Can every migration be reversed?**
No. `0006_admin_role` adds a value to a PostgreSQL enum, and PostgreSQL cannot remove one
safely, so its `downgrade()` is intentionally empty. Data migrations such as
`0009_backfill_event_embeddings` also keep their derived data on downgrade. Irreversible
steps should be documented in the migration itself, as they are here.

**Two developers both create migration `0010`. What happens?**
The chain gets two heads, and `alembic upgrade head` refuses to guess which comes first.
You fix it with `alembic merge heads -m "merge"`, which creates a migration with two
parents.

**How do migrations run in production?**
The backend Dockerfile starts with `alembic upgrade head && uvicorn …`, so each deploy
(locally with Docker Compose, or on Azure) migrates the database before serving traffic.

**Why keep the demo migrations out of `alembic/versions`?**
Anything in that folder is applied on the next deploy. Keeping the demo in its own folder,
loaded only by `alembic_demo.ini`, makes it impossible to ship it by accident. You can
confirm this live: `alembic heads` prints `0009_backfill_event_embeddings (head)`, while
`alembic -c alembic_demo.ini heads` prints `demo_0012_add_event_slug (head)`.

---

## 7. Troubleshooting

| Symptom | Fix |
| --- | --- |
| `connection refused` / `could not connect` | The database is not running. Run `docker compose up -d db` from the repository root and check that `backend/.env` uses port `5433`. |
| `Demo database … does not exist` | Run `python scripts/alembic_demo.py create-db`. |
| `alembic` is not recognised | The virtual environment is not active. Run `.\.venv\Scripts\Activate.ps1`, or use `python -m alembic …`. |
| Alembic changed your **real** database | `DATABASE_URL` was not set in this terminal. Set it again from the `create-db` output before every demo command. The `create-db` command prints it. |
| `Can't locate revision identified by 'demo_0012…'` | You ran the normal `alembic` command against the demo database. Add `-c alembic_demo.ini`, or reset with `drop-db` and then `create-db`. |
| `Activate.ps1 cannot be loaded because running scripts is disabled` | Run `Set-ExecutionPolicy -Scope Process RemoteSigned` in that terminal, then activate again. |
| You want to start over at any point | Run `python scripts/alembic_demo.py drop-db`, then `create-db`, and continue from Step 0. |

---

## 8. Cheat sheet

```powershell
# setup
python scripts/alembic_demo.py create-db
$env:DATABASE_URL = "<printed by create-db>"

# history and state
alembic -c alembic_demo.ini history
alembic -c alembic_demo.ini current
alembic -c alembic_demo.ini heads

# real schema, then data
alembic -c alembic_demo.ini upgrade 0009_backfill_event_embeddings
python scripts/alembic_demo.py seed
python scripts/alembic_demo.py inspect

# demo 1 and demo 2
alembic -c alembic_demo.ini upgrade +1
alembic -c alembic_demo.ini upgrade +1
python scripts/alembic_demo.py test-constraints

# demo 3: preview the SQL, then apply
alembic -c alembic_demo.ini upgrade demo_0011_create_event_reviews:demo_0012_add_event_slug --sql
alembic -c alembic_demo.ini upgrade head

# roll back
alembic -c alembic_demo.ini downgrade -1
alembic -c alembic_demo.ini downgrade 0009_backfill_event_embeddings

# clean up
python scripts/alembic_demo.py drop-db
Remove-Item Env:DATABASE_URL

# practise everything automatically
python scripts/alembic_demo.py rehearse
```
