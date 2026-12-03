from __future__ import annotations
"""
Dedicated document summarization service.

Summarizes selected documents (or all completed documents in a notebook)
by sampling chunks evenly across each document rather than relying on
top-k similarity retrieval for a single query.
"""

import logging
import textwrap

from app.models.chat import ChatMessage
from app.models.rag import RAGResponse, SourceReference
from app.repositories import chunks as chunks_repo
from app.repositories import documents as documents_repo
from app.services import db, llm

logger = logging.getLogger(__name__)

MAX_SUMMARY_CHARS: int = 8000
MAX_CHUNK_CHARS: int = 1500

_SUMMARY_SYSTEM_PROMPT = textwrap.dedent("""\
    You are ThinkbookLM, a research assistant that creates clear, accurate \
summaries of the user's uploaded documents.

Rules you must follow without exception:
1. Base your summary strictly on the DOCUMENT EXCERPTS provided below.
2. Organize the summary cleanly with key themes, main findings, and notable facts or figures.
3. Do not invent facts, citations, or details that are not present in the excerpts.
4. Keep the summary concise, structured, and easy to read.
""")


class SummarizeError(Exception):
    """Raised when summarization cannot proceed due to invalid scope or missing documents."""


async def summarize_notebook(
    *,
    notebook_id: int,
    document_ids: list[int],
    user_id: int,
    temperature: float = 0.3,
) -> RAGResponse:
    """Summarize processed documents in a notebook and return a grounded RAGResponse."""
    evidence_block, sources, doc_names = sample_notebook_evidence(
        notebook_id=notebook_id,
        document_ids=document_ids,
        user_id=user_id,
    )
    user_prompt = (
        f"<DOCUMENT_EXCERPTS>\n{evidence_block}\n</DOCUMENT_EXCERPTS>\n\n"
        f"Provide a comprehensive, well-structured summary of the following source(s): {doc_names}."
    )

    llm_response = await llm.chat(
        messages=[ChatMessage(role="user", content=user_prompt)],
        system_prompt=_SUMMARY_SYSTEM_PROMPT,
        temperature=temperature,
    )

    return RAGResponse(
        answer=llm_response.response,
        sources=sources,
        grounded=True,
        retrieved_count=len(sources),
        notebook_id=notebook_id,
        model=llm_response.model,
    )


def sample_notebook_evidence(
    *,
    notebook_id: int,
    document_ids: list[int],
    user_id: int,
) -> tuple[str, list[SourceReference], str]:
    """Sample chunks evenly across completed documents in a notebook."""
    pool = db.get_pool()
    with pool.connection() as conn:
        all_docs = documents_repo.list_for_notebook(conn, notebook_id, user_id=user_id)
        if document_ids:
            doc_id_set = set(document_ids)
            valid_ids = {d.id for d in all_docs}
            invalid = [did for did in document_ids if did not in valid_ids]
            if invalid:
                raise SummarizeError(f"Document(s) {invalid} do not belong to notebook {notebook_id}.")
            target_docs = [d for d in all_docs if d.id in doc_id_set and d.processing_status == "completed"]
        else:
            target_docs = [d for d in all_docs if d.processing_status == "completed"]

        if not target_docs:
            raise SummarizeError("No completed documents found to process.")

        doc_chunks: list[tuple] = []
        for doc in target_docs:
            chunks = chunks_repo.list_for_document(conn, doc.id)
            if chunks:
                doc_chunks.append((doc, chunks))

    if not doc_chunks:
        raise SummarizeError("Selected documents contain no extracted text chunks.")

    selected_entries: list[tuple] = []
    indices = [0] * len(doc_chunks)
    total_chars = 0
    made_progress = True

    while made_progress and total_chars < MAX_SUMMARY_CHARS:
        made_progress = False
        for doc_idx, (doc, chunks) in enumerate(doc_chunks):
            c_idx = indices[doc_idx]
            if c_idx >= len(chunks):
                continue
            made_progress = True
            chunk = chunks[c_idx]
            indices[doc_idx] += 1

            snippet = chunk.text[:MAX_CHUNK_CHARS]
            if len(chunk.text) > MAX_CHUNK_CHARS:
                snippet += " [truncated]"

            if total_chars + len(snippet) > MAX_SUMMARY_CHARS and selected_entries:
                made_progress = False
                break

            selected_entries.append((doc, chunk, snippet))
            total_chars += len(snippet)

    evidence_parts: list[str] = []
    sources: list[SourceReference] = []
    for i, (doc, chunk, snippet) in enumerate(selected_entries, start=1):
        loc = [doc.original_filename]
        if chunk.page_number is not None:
            loc.append(f"page {chunk.page_number}")
        if chunk.section:
            loc.append(f"section '{chunk.section}'")
        evidence_parts.append(f"[{i}] {' — '.join(loc)}\n{snippet}")
        sources.append(
            SourceReference(
                chunk_id=chunk.id,
                document_id=doc.id,
                document_name=doc.original_filename,
                chunk_index=chunk.chunk_index,
                page_number=chunk.page_number,
                section=chunk.section,
                distance=0.0,
            )
        )

    evidence_block = "\n\n".join(evidence_parts)
    doc_names = ", ".join(doc.original_filename for doc, _ in doc_chunks)
    return evidence_block, sources, doc_names
