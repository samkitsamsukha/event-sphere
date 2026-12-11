FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app
COPY requirements.txt .
RUN python -m pip install --upgrade pip && \
    python -m pip install --only-binary=:all: -r requirements.txt
COPY alembic.ini .
COPY alembic ./alembic
COPY app ./app

EXPOSE 8000
# Demo scripts are intentionally not copied into the image. In local Docker
# development the root compose file mounts backend/scripts read-only instead.
CMD ["sh", "-c", "if [ \"${RUN_MIGRATIONS:-true}\" = \"true\" ]; then alembic upgrade head; fi; exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
