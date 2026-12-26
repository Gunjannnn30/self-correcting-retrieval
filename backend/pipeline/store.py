"""Qdrant 1.x vector store supporting immutable versioned collections (FR-3, FR-4, FR-5, FR-6)."""

from __future__ import annotations

import logging
import uuid
from pathlib import Path
from typing import Any

from qdrant_client import QdrantClient, models

from pipeline.embed import EmbedderProtocol
from pipeline.models import ChunkRecord, IndexManifest
from pipeline.sparse import BM25Model

logger = logging.getLogger(__name__)
DENSE_VECTOR_NAME = "dense"
SPARSE_VECTOR_NAME = "sparse"


def _chunk_point_id(chunk_id: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"scr-chunk:{chunk_id}"))


class QdrantStore:
    """Manages immutable Qdrant collections holding both 384-dim dense and BM25 sparse vectors."""

    def __init__(
        self,
        path: Path | None = None,
        url: str | None = None,
        api_key: str | None = None,
        in_memory: bool = False,
    ) -> None:
        if in_memory:
            self.client = QdrantClient(":memory:")
        elif url:
            self.client = QdrantClient(url=url, api_key=api_key, timeout=30)
        elif path is not None:
            path.mkdir(parents=True, exist_ok=True)
            self.client = QdrantClient(path=str(path))
        else:
            self.client = QdrantClient(":memory:")

    def close(self) -> None:
        self.client.close()

    def collection_name(self, index_id: str) -> str:
        return f"scr_{index_id.replace('-', '_')}"

    def collection_exists(self, index_id: str) -> bool:
        return bool(self.client.collection_exists(self.collection_name(index_id)))

    def build_index(
        self,
        manifest: IndexManifest,
        chunks: list[ChunkRecord],
        embedder: EmbedderProtocol,
        bm25: BM25Model,
        batch_size: int = 64,
    ) -> None:
        """Create an immutable collection for index_id; never overwrites an existing build."""
        name = self.collection_name(manifest.index_id)
        if self.client.collection_exists(name):
            logger.info("Collection %s already exists; keeping immutable build.", name)
            return

        self.client.create_collection(
            collection_name=name,
            vectors_config={
                DENSE_VECTOR_NAME: models.VectorParams(
                    size=manifest.embedding_dim,
                    distance=models.Distance.COSINE,
                )
            },
            sparse_vectors_config={
                SPARSE_VECTOR_NAME: models.SparseVectorParams(),
            },
        )

        # Embed and upsert in deterministic sorted chunk_id order.
        ordered = sorted(chunks, key=lambda c: c.chunk_id)
        for start in range(0, len(ordered), batch_size):
            batch = ordered[start : start + batch_size]
            texts = [f"{c.heading}\n\n{c.text}" for c in batch]
            dense_vecs = embedder.embed_documents(texts)
            points: list[models.PointStruct] = []
            for chunk, dense in zip(batch, dense_vecs, strict=True):
                sp_idx, sp_val = bm25.encode_document(f"{chunk.heading}\n\n{chunk.text}")
                points.append(
                    models.PointStruct(
                        id=_chunk_point_id(chunk.chunk_id),
                        vector={
                            DENSE_VECTOR_NAME: dense,
                            SPARSE_VECTOR_NAME: models.SparseVector(
                                indices=sp_idx,
                                values=sp_val,
                            ),
                        },
                        payload={
                            "chunk_id": chunk.chunk_id,
                            "doc_id": chunk.doc_id,
                            "title": chunk.title,
                            "source": chunk.source,
                            "heading": chunk.heading,
                            "page": chunk.page,
                            "position": chunk.position,
                            "text": chunk.text,
                            "char_count": chunk.char_count,
                            "neighbour_prev_id": chunk.neighbour_prev_id,
                            "neighbour_next_id": chunk.neighbour_next_id,
                            "index_id": manifest.index_id,
                        },
                    )
                )
            self.client.upsert(collection_name=name, points=points)
        logger.info("Indexed %d chunks into immutable collection %s", len(ordered), name)

    def _source_filter(self, source_filter: str | None) -> models.Filter | None:
        if not source_filter:
            return None
        return models.Filter(
            must=[
                models.FieldCondition(
                    key="source",
                    match=models.MatchValue(value=source_filter),
                )
            ]
        )

    def search_dense(
        self,
        index_id: str,
        query_vector: list[float],
        limit: int = 30,
        source_filter: str | None = None,
    ) -> list[tuple[dict[str, Any], float]]:
        """Run dense cosine similarity search over the named index."""
        resp = self.client.query_points(
            collection_name=self.collection_name(index_id),
            query=query_vector,
            using=DENSE_VECTOR_NAME,
            limit=limit,
            query_filter=self._source_filter(source_filter),
            with_payload=True,
        )
        results = [(dict(p.payload or {}), float(p.score)) for p in resp.points]
        # Tie-break deterministically by chunk_id for NFR-3 reproducibility.
        results.sort(key=lambda pair: (-round(pair[1], 7), str(pair[0].get("chunk_id", ""))))
        return results

    def search_sparse(
        self,
        index_id: str,
        indices: list[int],
        values: list[float],
        limit: int = 30,
        source_filter: str | None = None,
    ) -> list[tuple[dict[str, Any], float]]:
        """Run sparse BM25 vector search over the named index."""
        if not indices:
            return []
        resp = self.client.query_points(
            collection_name=self.collection_name(index_id),
            query=models.SparseVector(indices=indices, values=values),
            using=SPARSE_VECTOR_NAME,
            limit=limit,
            query_filter=self._source_filter(source_filter),
            with_payload=True,
        )
        results = [(dict(p.payload or {}), float(p.score)) for p in resp.points]
        results.sort(key=lambda pair: (-round(pair[1], 7), str(pair[0].get("chunk_id", ""))))
        return results

    def get_chunk_by_id(self, index_id: str, chunk_id: str) -> dict[str, Any] | None:
        """Fetch a single chunk payload by chunk_id (used for neighbour expansion)."""
        points = self.client.retrieve(
            collection_name=self.collection_name(index_id),
            ids=[_chunk_point_id(chunk_id)],
            with_payload=True,
        )
        if not points:
            return None
        return dict(points[0].payload or {})

    def count_chunks(self, index_id: str) -> int:
        res = self.client.count(collection_name=self.collection_name(index_id), exact=True)
        return int(res.count)
