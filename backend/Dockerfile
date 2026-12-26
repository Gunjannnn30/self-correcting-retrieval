FROM python:3.13-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/backend

COPY backend/pyproject.toml /app/backend/pyproject.toml
COPY backend/pipeline /app/backend/pipeline
COPY data /app/data
COPY results /app/results

RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir /app/backend

EXPOSE 8000

CMD ["sh", "-c", "uvicorn pipeline.api:app --host 0.0.0.0 --port ${PORT:-8000}"]
