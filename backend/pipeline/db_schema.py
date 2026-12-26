"""SQLite DDL schema for the auditable store (Table 7, zero identity fields per NFR-7)."""

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS index_manifests (
    index_id TEXT PRIMARY KEY,
    chunker_version TEXT NOT NULL,
    chunk_size_chars INTEGER NOT NULL,
    chunk_overlap_chars INTEGER NOT NULL,
    embedding_model TEXT NOT NULL,
    embedding_dim INTEGER NOT NULL,
    document_count INTEGER NOT NULL,
    chunk_count INTEGER NOT NULL,
    doc_hashes_json TEXT NOT NULL,
    built_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS traces (
    trace_id TEXT PRIMARY KEY,
    question_id TEXT,
    question TEXT NOT NULL,
    status TEXT NOT NULL,
    verdict_summary TEXT NOT NULL,
    trust_score REAL NOT NULL,
    strategy_name TEXT NOT NULL,
    strategy_version TEXT NOT NULL,
    index_id TEXT NOT NULL,
    retrieval_latency_ms REAL NOT NULL,
    total_latency_ms REAL NOT NULL,
    token_cost INTEGER NOT NULL,
    cost_usd REAL NOT NULL,
    paid_retrieval_calls INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    expanded_queries_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trace_id TEXT NOT NULL,
    passage_number INTEGER NOT NULL,
    chunk_id TEXT NOT NULL,
    source TEXT NOT NULL,
    title TEXT NOT NULL,
    heading TEXT NOT NULL,
    page INTEGER NOT NULL,
    text TEXT NOT NULL,
    dense_rank INTEGER,
    dense_score REAL,
    sparse_rank INTEGER,
    sparse_score REAL,
    fused_rank INTEGER,
    fused_score REAL,
    rerank_rank INTEGER,
    rerank_score REAL,
    final_rank INTEGER NOT NULL,
    final_score REAL NOT NULL,
    expanded_from TEXT,
    FOREIGN KEY(trace_id) REFERENCES traces(trace_id)
);

CREATE TABLE IF NOT EXISTS claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trace_id TEXT NOT NULL,
    sentence TEXT NOT NULL,
    cited_chunk_ids_json TEXT NOT NULL,
    cited_passage_numbers_json TEXT NOT NULL,
    verdict TEXT NOT NULL,
    quoted_span TEXT NOT NULL,
    reason TEXT NOT NULL,
    dropped INTEGER NOT NULL,
    FOREIGN KEY(trace_id) REFERENCES traces(trace_id)
);

CREATE TABLE IF NOT EXISTS strategies (
    name TEXT NOT NULL,
    version TEXT NOT NULL,
    parameters_json TEXT NOT NULL,
    parent_version TEXT,
    is_served INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    PRIMARY KEY(name, version)
);

CREATE TABLE IF NOT EXISTS decisions (
    decision_id TEXT PRIMARY KEY,
    signature TEXT NOT NULL,
    target_slice TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    verdict TEXT NOT NULL,
    index_id TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS suite_items (
    question_id TEXT PRIMARY KEY,
    question_norm TEXT UNIQUE NOT NULL,
    question TEXT NOT NULL,
    gold_chunk_ids_json TEXT NOT NULL,
    slice TEXT NOT NULL,
    signature TEXT NOT NULL,
    added_at TEXT NOT NULL,
    times_failed_since INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'loop',
    retired INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS scorecards (
    run_id TEXT PRIMARY KEY,
    strategy_name TEXT NOT NULL,
    strategy_version TEXT NOT NULL,
    split TEXT NOT NULL,
    index_id TEXT NOT NULL,
    status TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS judge_audits (
    audit_id TEXT PRIMARY KEY,
    passed INTEGER NOT NULL,
    overall_agreement REAL NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""
