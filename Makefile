.PHONY: start ingest eval loop test lint build smoke

start:
	docker compose up --build

ingest:
	PYTHONPATH=backend python -m pipeline.cli ingest

eval:
	PYTHONPATH=backend python scripts/run_full_eval.py

loop:
	PYTHONPATH=backend python -m pipeline.cli loop

test:
	PYTHONPATH=backend pytest backend/tests --cov=pipeline --cov-config=backend/pyproject.toml --cov-fail-under=80
	cd frontend && npm test

lint:
	ruff check backend/pipeline backend/tests
	mypy --config-file backend/pyproject.toml backend/pipeline
	python scripts/check_line_limits.py
	python scripts/check_traceability.py

build:
	cd frontend && npm run build

smoke:
	python scripts/run_smoke.py http://127.0.0.1:8000
