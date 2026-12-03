from __future__ import annotations
"""
Web & Fast Research source discovery service.

Supports:
  1. Direct URL ingestion (http:// or https://): fetches HTML/text and strips
     scripts, styles, and tags into clean readable text.
  2. Topic search ("web" or "research"): queries Wikipedia's public API to
     fetch factual article extracts for the requested topic.
"""

import html
import re
from urllib.parse import urlparse

import httpx


class WebSourceError(Exception):
    """Raised when a web URL or topic search cannot be fetched."""


_SCRIPT_STYLE_RE = re.compile(r"<(script|style|noscript)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)
_TAG_RE = re.compile(r"<[^>]+>")
_WHITESPACE_RE = re.compile(r"\n{3,}")
_USER_AGENT = "ThinkbookLM/0.1 (https://localhost; research-assistant)"


def _html_to_text(raw_html: str) -> str:
    cleaned = _SCRIPT_STYLE_RE.sub("\n", raw_html)
    cleaned = re.sub(r"</(p|div|h[1-6]|li|tr|section|article|br)\s*>", "\n", cleaned, flags=re.IGNORECASE)
    cleaned = _TAG_RE.sub(" ", cleaned)
    cleaned = html.unescape(cleaned)
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in cleaned.splitlines()]
    text = "\n".join(line for line in lines if line)
    return _WHITESPACE_RE.sub("\n\n", text).strip()


def _safe_filename(name: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9._-]+", "_", name).strip("_")
    if not slug:
        slug = "web_source"
    if len(slug) > 80:
        slug = slug[:80]
    return f"{slug}.txt"


async def fetch_web_source(query_or_url: str, mode: str = "web") -> tuple[str, bytes]:
    """Fetch web content for a URL or search topic. Returns (filename, utf8_bytes)."""
    raw = query_or_url.strip()
    if not raw:
        raise WebSourceError("Query or URL must not be empty.")

    if raw.startswith("http://") or raw.startswith("https://"):
        return await _fetch_url(raw)
    return await _search_wikipedia(raw, limit=3 if mode == "research" else 1)


async def _fetch_url(url: str) -> tuple[str, bytes]:
    parsed = urlparse(url)
    if not parsed.netloc:
        raise WebSourceError("Invalid URL.")

    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=15.0, headers={"User-Agent": _USER_AGENT}) as client:
            resp = await client.get(url)
            resp.raise_for_status()
    except httpx.HTTPError as exc:
        raise WebSourceError(f"Failed to fetch URL '{url}': {exc}") from exc

    content_type = resp.headers.get("content-type", "").lower()
    if "text/html" in content_type or "<html" in resp.text[:500].lower():
        text = _html_to_text(resp.text)
    elif "text/" in content_type or "json" in content_type:
        text = resp.text.strip()
    else:
        raise WebSourceError(f"Unsupported web content type: {content_type or 'unknown'}.")

    if not text:
        raise WebSourceError(f"No readable text found at '{url}'.")

    header = f"Source URL: {url}\n\n"
    filename = _safe_filename(f"{parsed.netloc}_{parsed.path.strip('/') or 'page'}")
    return filename, (header + text).encode("utf-8")


async def _search_wikipedia(topic: str, limit: int = 1) -> tuple[str, bytes]:
    api_url = "https://en.wikipedia.org/w/api.php"
    try:
        async with httpx.AsyncClient(timeout=15.0, headers={"User-Agent": _USER_AGENT}) as client:
            search_resp = await client.get(
                api_url,
                params={
                    "action": "query",
                    "list": "search",
                    "srsearch": topic,
                    "srlimit": limit,
                    "format": "json",
                },
            )
            search_resp.raise_for_status()
            hits = search_resp.json().get("query", {}).get("search", [])
            if not hits:
                raise WebSourceError(f"No web research results found for '{topic}'.")

            titles = "|".join(h["title"] for h in hits)
            extract_resp = await client.get(
                api_url,
                params={
                    "action": "query",
                    "prop": "extracts",
                    "explaintext": "1",
                    "exlimit": str(limit),
                    "exchars": "4000",
                    "titles": titles,
                    "format": "json",
                },
            )
            extract_resp.raise_for_status()
            pages = extract_resp.json().get("query", {}).get("pages", {})
    except WebSourceError:
        raise
    except httpx.HTTPError as exc:
        raise WebSourceError(f"Web search failed: {exc}") from exc

    sections: list[str] = []
    for page in pages.values():
        title = page.get("title", "").strip()
        extract = page.get("extract", "").strip()
        if title and extract:
            sections.append(f"# {title}\n\n{extract}")

    if not sections:
        raise WebSourceError(f"No readable article content found for '{topic}'.")

    combined = f"Web Research Query: {topic}\n\n" + "\n\n---\n\n".join(sections)
    filename = _safe_filename(f"web_{topic}")
    return filename, combined.encode("utf-8")
