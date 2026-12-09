"""Chunking and BM25 lexical retrieval (computed per application at query time)."""
import math
import re
from collections import Counter

STOP = set("the a an and or of to in for on at is are was were be by with as from this that it its".split())
K1, B = 1.5, 0.75


def tokenize(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in STOP]


def chunk(text: str, max_tokens: int = 60) -> list[tuple[int, int]]:
    """Group consecutive non-blank lines into passages, returning exact offsets."""
    spans, start, end, count = [], None, 0, 0
    pos = 0
    for line in text.split("\n"):
        line_end = pos + len(line)
        n = len(tokenize(line))
        if not line.strip() or (start is not None and count + n > max_tokens):
            if start is not None:
                spans.append((start, end))
            start, count = None, 0
        if line.strip():
            start = pos if start is None else start
            end, count = line_end, count + n
        pos = line_end + 1
    if start is not None:
        spans.append((start, end))
    return spans


def search(chunks: list[dict], query: str, k: int = 10) -> list[dict]:
    docs = [Counter(tokenize(c["text"])) for c in chunks]
    if not docs:
        return []
    avg = sum(sum(d.values()) for d in docs) / len(docs) or 1
    terms = set(tokenize(query))
    df = {t: sum(1 for d in docs if t in d) for t in terms}
    out = []
    for c, d in zip(chunks, docs):
        length = sum(d.values())
        score, matched = 0.0, []
        for t in terms:
            if t in d:
                idf = math.log(1 + (len(docs) - df[t] + 0.5) / (df[t] + 0.5))
                score += idf * d[t] * (K1 + 1) / (d[t] + K1 * (1 - B + B * length / avg))
                matched.append(t)
        if score > 0:
            out.append({**c, "score": round(score, 3), "matched_terms": sorted(matched)})
    out.sort(key=lambda r: (-r["score"], r["document_id"], r["char_start"]))
    for i, r in enumerate(out[:k], 1):
        r["rank"] = i
    return out[:k]
