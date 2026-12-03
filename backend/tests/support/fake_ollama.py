"""
Tiny deterministic stand-in for the Ollama HTTP API, for automated tests ONLY.

It lets the Playwright E2E suite (and pytest, if wanted) exercise the full
upload -> embed -> index -> retrieve -> chat flow on a machine without Ollama
models. It is NOT a substitute for a real-model check; real-Ollama runs are
still needed for answer quality.

Endpoints:
  GET  /api/tags      -> reachable
  POST /api/embed     -> deterministic hashed bag-of-words vectors
  POST /api/chat      -> canned answer (or flashcards-style text for studio)
  POST /__mode        -> {"embed_fail": true|false} toggles embedding failures
                         (used by the re-index E2E test)

Run:  python -m tests.support.fake_ollama --port 11435
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DIM = 64
STOP = {"the", "a", "an", "of", "and", "or", "is", "are", "what", "does", "do", "into", "by", "in", "to", "which", "that", "this", "for", "with", "on", "as"}
STATE = {"embed_fail": False}


def embed(text: str) -> list[float]:
    vec = [0.0] * DIM
    for tok in re.findall(r"[a-z0-9]+", text.lower()):
        if tok in STOP:
            continue
        h = int(hashlib.md5(tok.encode()).hexdigest(), 16)
        vec[h % DIM] += 1.0
    norm = math.sqrt(sum(x * x for x in vec)) or 1.0
    bow = [x / norm for x in vec]
    # Constant component so unrelated texts sit at cosine distance > 0.6
    # (ungrounded) while texts sharing real words fall well under it.
    const = 1.0 / math.sqrt(DIM)
    out = [0.6 * const + 0.8 * x for x in bow]
    n = math.sqrt(sum(x * x for x in out)) or 1.0
    return [x / n for x in out]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):  # quiet
        pass

    def _send(self, code: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith("/api/tags"):
            return self._send(200, {"models": [{"name": "fake-model"}]})
        self._send(404, {"error": "not found"})

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        payload = json.loads(self.rfile.read(length) or b"{}")
        if self.path == "/__mode":
            STATE.update({k: bool(v) for k, v in payload.items() if k in STATE})
            return self._send(200, STATE)
        if self.path == "/api/embed":
            if STATE["embed_fail"]:
                return self._send(500, {"error": "fake embedding failure (test mode)"})
            inputs = payload.get("input", [])
            if isinstance(inputs, str):
                inputs = [inputs]
            return self._send(200, {"model": payload.get("model", "fake"), "embeddings": [embed(t) for t in inputs]})
        if self.path == "/api/chat":
            msgs = payload.get("messages", [])
            last = msgs[-1]["content"] if msgs else ""
            if "Task (Flashcards)" in last:
                content = json.dumps({"cards": [{"front": "What is photosynthesis?", "back": "Plants converting sunlight, water and carbon dioxide into glucose and oxygen."}, {"front": "Where does it happen?", "back": "Inside chloroplasts."}]})
            elif "Task (Quiz)" in last:
                content = json.dumps({"questions": [{"question": "What do plants produce during photosynthesis?", "options": ["Glucose and oxygen", "Only nitrogen", "Methane", "Salt"], "answer_index": 0, "explanation": "Photosynthesis makes glucose and oxygen."}, {"question": "Where does photosynthesis occur?", "options": ["Nucleus", "Chloroplasts", "Ribosomes", "Vacuole"], "answer_index": 1, "explanation": "Chloroplasts hold the chlorophyll."}]})
            elif "Task (Mind Map)" in last:
                content = json.dumps({"title": "Photosynthesis", "children": [{"title": "Inputs", "children": [{"title": "Sunlight", "children": []}, {"title": "Water", "children": []}]}, {"title": "Outputs", "children": [{"title": "Glucose", "children": []}, {"title": "Oxygen", "children": []}]}]})
            elif "Task (Data Table)" in last:
                content = json.dumps({"tables": [{"title": "Photosynthesis inputs and outputs", "columns": ["Item", "Role", "Amount"], "rows": [["Sunlight", "Input", "12"], ["Water", "Input", "6"], ["Glucose", "Output", "1"], ["Oxygen", "Output", "6"]]}]})
            elif "Task (" in last:
                content = "Q: What is photosynthesis?\nA: Plants converting sunlight, water and carbon dioxide into glucose and oxygen."
            else:
                content = "Based on your documents, photosynthesis converts sunlight, water and carbon dioxide into glucose and oxygen.\n\n## Summary\n\n- **Inputs:** sunlight, water, carbon dioxide\n- **Outputs:** glucose and oxygen"
            return self._send(200, {"model": payload.get("model", "fake"), "message": {"role": "assistant", "content": content}, "done": True, "eval_count": 12})
        self._send(404, {"error": "not found"})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=11435)
    args = ap.parse_args()
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()
