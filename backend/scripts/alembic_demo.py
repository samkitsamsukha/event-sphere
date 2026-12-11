"""Helper for the Alembic migration demo (see ALEMBIC_MIGRATION_DEMO.md).

Every command works on a separate, throwaway database whose name ends in
"_migration_demo", derived from DATABASE_URL. Your real EventSphere data is
never touched.

    python scripts/alembic_demo.py create-db         create the demo database
    python scripts/alembic_demo.py seed              add a sample user and events
    python scripts/alembic_demo.py inspect           show revision, tables, columns, rows
    python scripts/alembic_demo.py test-constraints  prove the database enforces the rules
    python scripts/alembic_demo.py drop-db           delete the demo database
    python scripts/alembic_demo.py rehearse          run the whole demo end to end
"""

import argparse
import asyncio
import os
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

import asyncpg
from sqlalchemy.engine import make_url

BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

DEMO_SUFFIX = "_migration_demo"
DEMO_INI = BACKEND_ROOT / "alembic_demo.ini"
REAL_HEAD = "0009_backfill_event_embeddings"

# ---------------------------------------------------------------- formatting
USE_COLOR = sys.stdout.isatty() and os.environ.get("NO_COLOR") is None


def paint(text: str, code: str) -> str:
    return f"\033[{code}m{text}\033[0m" if USE_COLOR else text


def heading(text: str) -> None:
    print("\n" + paint(f"== {text} ", "1;32") + paint("=" * max(0, 66 - len(text)), "32"))


def table(rows: list[dict], columns: list[str]) -> None:
    if not rows:
        print("  (no rows)")
        return
    widths = {c: max(len(c), *(len(str(r.get(c, ""))) for r in rows)) for c in columns}
    widths = {c: min(w, 46) for c, w in widths.items()}

    def cell(value: object, column: str) -> str:
        text = "NULL" if value is None else str(value)
        return (text[: widths[column] - 3] + "..." if len(text) > widths[column] else text).ljust(
            widths[column]
        )

    print("  " + " | ".join(paint(c.ljust(widths[c]), "1") for c in columns))
    print("  " + "-+-".join("-" * widths[c] for c in columns))
    for row in rows:
        print("  " + " | ".join(cell(row.get(c), c) for c in columns))


# ---------------------------------------------------------------- connections
def base_url():
    raw = os.environ.get("DATABASE_URL")
    if not raw:
        from app.core.config import settings

        raw = settings.database_url
    return make_url(raw)


def demo_url():
    url = base_url()
    name = url.database or "eventsphere"
    if not name.endswith(DEMO_SUFFIX):
        name = f"{name}{DEMO_SUFFIX}"
    return url.set(database=name)


def asyncpg_dsn(url) -> str:
    return url.set(drivername="postgresql").render_as_string(hide_password=False)


async def connect_demo() -> asyncpg.Connection:
    url = demo_url()
    assert url.database.endswith(DEMO_SUFFIX), "Refusing to touch a non-demo database"
    try:
        return await asyncpg.connect(asyncpg_dsn(url))
    except asyncpg.InvalidCatalogNameError:
        sys.exit(f"Demo database '{url.database}' does not exist. Run: python scripts/alembic_demo.py create-db")


# ---------------------------------------------------------------- commands
async def create_db() -> None:
    url = demo_url()
    admin = await asyncpg.connect(asyncpg_dsn(url.set(database="postgres")))
    try:
        exists = await admin.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", url.database)
        if exists:
            print(f"Demo database '{url.database}' already exists.")
        else:
            await admin.execute(f'CREATE DATABASE "{url.database}"')
            print(paint(f"Created empty demo database '{url.database}'.", "32"))
    finally:
        await admin.close()
    rendered = url.render_as_string(hide_password=True)
    print("\nDemo database created. Point Alembic at it in this terminal before running any alembic command.")
    print("Reuse the credentials from your current DATABASE_URL and change only the database name:")
    print(f"  demo database: {url.database}")
    print(f"  URL shape:     {rendered}")
    print("The real password is read from your environment and is never printed.")


async def drop_db() -> None:
    url = demo_url()
    assert url.database.endswith(DEMO_SUFFIX), "Refusing to drop a non-demo database"
    admin = await asyncpg.connect(asyncpg_dsn(url.set(database="postgres")))
    try:
        await admin.execute(f'DROP DATABASE IF EXISTS "{url.database}" WITH (FORCE)')
    finally:
        await admin.close()
    print(paint(f"Dropped demo database '{url.database}'.", "32"))


async def current_revision(conn: asyncpg.Connection) -> str | None:
    if not await conn.fetchval("SELECT to_regclass('public.alembic_version') IS NOT NULL"):
        return None
    return await conn.fetchval("SELECT version_num FROM alembic_version")


async def seed() -> None:
    conn = await connect_demo()
    try:
        if not await conn.fetchval("SELECT to_regclass('public.events') IS NOT NULL"):
            sys.exit(f"The events table does not exist yet. Run `alembic -c alembic_demo.ini upgrade {REAL_HEAD}` first.")
        user_id = await conn.fetchval(
            """
            INSERT INTO users (name, email, password_hash, role)
            VALUES ('Demo Organiser', 'organiser@migration.demo', 'not-a-real-hash', 'PUBLISHER')
            ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
            RETURNING id
            """
        )
        await conn.execute("DELETE FROM events WHERE publisher_id = $1", user_id)
        start = datetime.now(UTC).replace(microsecond=0) + timedelta(days=14)
        samples = [
            ("Open Source Breakfast", "Technology", "Common Ground Cafe"),
            ("Night Market Sessions", "Music", "Riverside Warehouse"),
            ("Designing Tomorrow", "Design", "Studio 09"),
            ("Open Source Breakfast", "Technology", "Online"),  # same title on purpose
        ]
        for index, (title, category, location) in enumerate(samples):
            await conn.execute(
                """
                INSERT INTO events (publisher_id, title, description, category, tags, location,
                                    start_time, end_time, capacity, status, semantic_text)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 100, 'PUBLISHED', $9)
                """,
                user_id, title, f"Sample event for the migration demo: {title}.", category,
                [category.lower()], location, start + timedelta(days=index),
                start + timedelta(days=index, hours=2), f"Title: {title} | Category: {category}",
            )
        print(paint(f"Seeded 1 user and {len(samples)} events into '{demo_url().database}'.", "32"))
        print("Two events share the title 'Open Source Breakfast' - watch how DEMO 3 keeps their slugs unique.")
    finally:
        await conn.close()


async def inspect() -> None:
    conn = await connect_demo()
    try:
        heading("Current revision (alembic_version table)")
        print("  " + paint(await current_revision(conn) or "<none - empty database>", "1;33"))

        heading("Tables")
        tables = await conn.fetch(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
        )
        print("  " + (", ".join(r["tablename"] for r in tables) or "(none)"))
        names = {r["tablename"] for r in tables}
        if "events" not in names:
            return

        heading("Columns of `events`")
        columns = await conn.fetch(
            """
            SELECT column_name AS column, data_type AS type, is_nullable AS nullable,
                   coalesce(column_default, '') AS default
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'events'
            ORDER BY ordinal_position
            """
        )
        table([dict(r) for r in columns], ["column", "type", "nullable", "default"])

        event_columns = {r["column"] for r in columns}
        visible = ["id", "title", "location"] + [c for c in ("ticket_price", "slug") if c in event_columns]
        heading("Rows in `events`")
        rows = await conn.fetch(f"SELECT {', '.join(visible)} FROM events ORDER BY id")
        table([dict(r) for r in rows], visible)

        constraints = await conn.fetch(
            """
            SELECT conrelid::regclass::text AS table, conname AS constraint,
                   pg_get_constraintdef(oid) AS definition
            FROM pg_constraint
            WHERE connamespace = 'public'::regnamespace AND contype = 'c'
            ORDER BY 1, 2
            """
        )
        if constraints:
            heading("CHECK constraints")
            table([dict(r) for r in constraints], ["table", "constraint", "definition"])

        if "event_reviews" in names:
            heading("Columns of `event_reviews`")
            review_columns = await conn.fetch(
                """
                SELECT column_name AS column, data_type AS type, is_nullable AS nullable
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'event_reviews'
                ORDER BY ordinal_position
                """
            )
            table([dict(r) for r in review_columns], ["column", "type", "nullable"])
    finally:
        await conn.close()


async def test_constraints() -> None:
    conn = await connect_demo()
    try:
        if not await conn.fetchval("SELECT to_regclass('public.event_reviews') IS NOT NULL"):
            sys.exit("event_reviews does not exist yet - upgrade to demo_0011_create_event_reviews first.")
        user_id = await conn.fetchval("SELECT id FROM users ORDER BY id LIMIT 1")
        event_id = await conn.fetchval("SELECT id FROM events ORDER BY id LIMIT 1")
        if user_id is None or event_id is None:
            sys.exit("No users/events yet - run the seed command first.")
        await conn.execute("DELETE FROM event_reviews WHERE user_id = $1", user_id)

        attempts = [
            ("A valid 5-star review", 5, "Loved it!"),
            ("A rating of 6 (outside 1-5)", 6, "Too good?"),
            ("A second review of the same event by the same user", 4, "Again"),
        ]
        for label, rating, comment in attempts:
            try:
                await conn.execute(
                    "INSERT INTO event_reviews (user_id, event_id, rating, comment) VALUES ($1, $2, $3, $4)",
                    user_id, event_id, rating, comment,
                )
                print(paint("  ACCEPTED ", "1;30;42") + f" {label}")
            except asyncpg.PostgresError as error:
                print(paint("  REJECTED ", "1;37;41") + f" {label}\n             -> {error.__class__.__name__}: {error}")
        if await conn.fetchval("SELECT to_regclass('public.events') IS NOT NULL") and await conn.fetchval(
            "SELECT 1 FROM information_schema.columns WHERE table_name='events' AND column_name='ticket_price'"
        ):
            try:
                await conn.execute("UPDATE events SET ticket_price = -5 WHERE id = $1", event_id)
                print(paint("  ACCEPTED ", "1;30;42") + " A negative ticket price")
            except asyncpg.PostgresError as error:
                print(paint("  REJECTED ", "1;37;41") + f" A negative ticket price\n             -> {error.__class__.__name__}: {error}")
    finally:
        await conn.close()


def alembic(*args: str) -> None:
    command = [sys.executable, "-m", "alembic", "-c", str(DEMO_INI), *args]
    print(paint("\n$ alembic -c alembic_demo.ini " + " ".join(args), "1;36"))
    env = {**os.environ, "DATABASE_URL": demo_url().render_as_string(hide_password=False)}
    subprocess.run(command, cwd=BACKEND_ROOT, env=env, check=True)


async def rehearse() -> None:
    """Run every step of the demo, to practise or to check that it works."""
    await drop_db()
    await create_db()
    alembic("upgrade", REAL_HEAD)
    await seed()
    await inspect()
    alembic("upgrade", "+1")
    alembic("upgrade", "+1")
    await test_constraints()
    alembic("upgrade", "head")
    await inspect()
    alembic("upgrade", f"{REAL_HEAD}:head", "--sql")
    alembic("downgrade", "-1")
    alembic("downgrade", REAL_HEAD)
    alembic("current")
    await inspect()
    await drop_db()
    print(paint("\nRehearsal finished: every upgrade and downgrade ran cleanly.", "1;32"))


COMMANDS = {
    "create-db": create_db,
    "drop-db": drop_db,
    "seed": seed,
    "inspect": inspect,
    "test-constraints": test_constraints,
    "rehearse": rehearse,
}

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=COMMANDS)
    asyncio.run(COMMANDS[parser.parse_args().command]())
