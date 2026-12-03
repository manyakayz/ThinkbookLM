import json

from app.services.studio import normalize_structured_content


def test_plain_json_is_kept():
    raw = json.dumps({"cards": [{"front": "a", "back": "b"}]})
    assert json.loads(normalize_structured_content("flashcards", raw)) == {"cards": [{"front": "a", "back": "b"}]}


def test_fenced_and_prose_wrapped_json_is_extracted():
    raw = '<think>{x}</think>Sure!\n```json\n{"questions": [{"question": "q", "options": ["a", "b"], "answer_index": 1, "explanation": "e"}]}\n```'
    out = json.loads(normalize_structured_content("quiz", raw))
    assert out["questions"][0]["answer_index"] == 1


def test_unparseable_text_is_returned_unchanged():
    raw = "Card 1:\nQ: What?\nA: This."
    assert normalize_structured_content("flashcards", raw) == raw


def test_other_tools_untouched():
    raw = '{"cards": [1]}'
    assert normalize_structured_content("reports", raw) == raw


def test_mindmap_json():
    raw = '{"title": "T", "children": [{"title": "A", "children": []}]}'
    assert json.loads(normalize_structured_content("mindmap", raw))["title"] == "T"
