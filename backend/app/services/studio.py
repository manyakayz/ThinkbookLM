from __future__ import annotations
"""
Studio generation service.

Generates structured study and research artifacts (slides, mind map, reports,
flashcards, quiz, infographic, data table) strictly from the notebook's
processed document excerpts and persists them in PostgreSQL.
"""

import textwrap

from app.models.chat import ChatMessage
from app.models.studio import StudioArtifact
from app.repositories import studio as studio_repo
from app.services import db, llm
from app.services.summarize import SummarizeError, sample_notebook_evidence

STUDIO_TOOLS: dict[str, tuple[str, str]] = {
    "slides": (
        "Slide Deck",
        "Create a structured presentation slide deck outline (Slide 1, Slide 2, ...) with slide titles and 3-5 concise bullet points per slide based strictly on the document excerpts.",
    ),
    "mindmap": (
        "Mind Map",
        "Create a hierarchical concept mind map in Markdown showing the central theme, main branches, and sub-concepts/relationships strictly from the document excerpts.",
    ),
    "reports": (
        "Research Report",
        "Write a detailed, well-structured research report with Executive Summary, Key Findings, Supporting Evidence, and Conclusions based strictly on the document excerpts.",
    ),
    "flashcards": (
        "Flashcards",
        "Generate 6-10 study flashcards formatted clearly as 'Card N:\\nQ: ...\\nA: ...' covering key definitions, concepts, and facts strictly from the document excerpts.",
    ),
    "quiz": (
        "Quiz",
        "Generate a 5-question multiple-choice quiz (options A, B, C, D) with an Answer Key and brief explanations at the bottom, based strictly on the document excerpts.",
    ),
    "infographic": (
        "Infographic",
        "Create a visual-ready Infographic breakdown with Headline Stats, Key Takeaways, Timeline/Process Steps, and Highlights strictly from the document excerpts.",
    ),
    "datatable": (
        "Data Table",
        "Extract key metrics, dates, entities, and comparisons into one or more clean Markdown tables strictly from the document excerpts.",
    ),
}

_STUDIO_SYSTEM_PROMPT = textwrap.dedent("""\
    You are ThinkbookLM Studio, an AI research assistant that transforms \
uploaded documents into structured study and research artifacts.

Rules:
1. Base your output strictly on the DOCUMENT EXCERPTS provided below.
2. Do not invent facts, numbers, or claims that are not in the excerpts.
3. Follow the requested artifact format cleanly and concisely.
""")


class StudioError(Exception):
    """Raised when studio generation fails due to invalid tool or missing sources."""


async def generate_artifact(
    *,
    notebook_id: int,
    user_id: int,
    tool_id: str,
    document_ids: list[int],
    temperature: float = 0.3,
) -> StudioArtifact:
    if tool_id not in STUDIO_TOOLS:
        raise StudioError(f"Unsupported studio tool '{tool_id}'.")

    tool_title, instruction = STUDIO_TOOLS[tool_id]

    try:
        evidence_block, _sources, doc_names = sample_notebook_evidence(
            notebook_id=notebook_id,
            document_ids=document_ids,
            user_id=user_id,
        )
    except SummarizeError as exc:
        raise StudioError(str(exc)) from exc

    user_prompt = (
        f"<DOCUMENT_EXCERPTS>\n{evidence_block}\n</DOCUMENT_EXCERPTS>\n\n"
        f"Sources: {doc_names}\n\n"
        f"Task ({tool_title}): {instruction}"
    )

    llm_response = await llm.chat(
        messages=[ChatMessage(role="user", content=user_prompt)],
        system_prompt=_STUDIO_SYSTEM_PROMPT,
        temperature=temperature,
    )

    pool = db.get_pool()
    with pool.connection() as conn:
        artifact = studio_repo.create(
            conn,
            notebook_id=notebook_id,
            user_id=user_id,
            tool_id=tool_id,
            title=tool_title,
            content=llm_response.response,
            model=llm_response.model,
        )
        conn.commit()
    return artifact
