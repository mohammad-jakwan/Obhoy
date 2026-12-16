"""Emergency type and urgency from the family's own words.

Model: TF-IDF features (whole words and word pairs, plus character pieces
of 2 to 4 letters so spelling variants in Banglish still match) feeding two
logistic regressions, one for the 8 types and one for the 4 urgency levels.

Reasons: for the type it picked, each feature's contribution is its
TF-IDF value times how much more that feature weighs for this type than for
the average type. Contributions are added up per word (character pieces are
shared among the words they occur in), and the strongest words or word
pairs from the text are returned as the reasons."""

from __future__ import annotations

import inspect
import random
import re
from collections import defaultdict
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion

from .text import STOPWORDS, TOKEN, normalise

TYPES = ["maternal", "injury", "child", "heart", "stroke", "burns", "dengue", "other"]
URGENCY = {"E": "emergency", "U": "urgent", "R": "routine", "G": "general"}
URGENCIES = ["emergency", "urgent", "routine", "general"]
MODEL_NAME = "obhoy-classifier-4 (tf-idf + logistic regression)"
# Safety first for urgency: a description gets "emergency" when the model gives
# emergency at least this chance, even if another level scores higher ...
EMERGENCY_FLOOR = 0.3
# ... and is never called routine or general when emergency plus urgent reach this.
URGENT_FLOOR = 0.45
DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "examples"


def load_examples(folder: Path = DATA_DIR) -> list[dict]:
    """Read data/examples/<type>.txt and <type>-<topic>.txt: language | urgency code | text."""
    rows = []
    for path in sorted(folder.glob("*.txt")):
        etype = path.stem.split("-")[0]
        if etype not in TYPES:
            raise ValueError(f"unknown type file {path.name}")
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip() or line.startswith("#"):
                continue
            parts = line.split("|", 2)
            if len(parts) != 3 or parts[0] not in ("en", "bn", "banglish") or parts[1] not in URGENCY:
                raise ValueError(f"{path.name}:{n}: bad line: {line!r}")
            rows.append({"type": etype, "lang": parts[0], "urgency": URGENCY[parts[1]], "text": parts[2].strip(), "file": path.name})
    return rows


def split(rows: list[dict], test_share: float = 0.2, seed: int = 42) -> tuple[list[dict], list[dict]]:
    """Hold out about 20% of every type in every language, the same way every time.
    Each file is split on its own, and files added later (<type>-<topic>.txt) are
    split after the original ones, so adding one never changes the original test set."""
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for r in rows:
        f = r.get("file", f"{r['type']}.txt")
        groups[(f != f"{r['type']}.txt", r["type"], r["lang"], f)].append(r)
    rng = random.Random(seed)
    train, test = [], []
    for key in sorted(groups):
        g = groups[key][:]
        rng.shuffle(g)
        k = max(1, round(len(g) * test_share))
        test += g[:k]
        train += g[k:]
    return train, test


def _vectoriser() -> FeatureUnion:
    # Settings chosen by 5-fold cross-validation on the training split only.
    return FeatureUnion(
        [
            ("word", TfidfVectorizer(analyzer="word", preprocessor=normalise, token_pattern=TOKEN, ngram_range=(1, 1), sublinear_tf=True)),
            ("char", TfidfVectorizer(analyzer="char_wb", preprocessor=normalise, ngram_range=(2, 4), sublinear_tf=True, min_df=1)),
        ]
    )


def logistic(C: float) -> LogisticRegression:
    """Logistic regression with inverse regularisation C. scikit-learn 1.10
    renamed C to alpha (= 1/C); this works with older and newer versions."""
    if "alpha" in inspect.signature(LogisticRegression).parameters:
        return LogisticRegression(alpha=1.0 / C, max_iter=4000, class_weight="balanced")
    return LogisticRegression(C=C, max_iter=4000, class_weight="balanced")


# How much one example from each source counts in training. Counting our own
# examples twice or more was tried (5-fold cross-validation on the training
# part) and didn't help, so every example counts once.
SOURCE_WEIGHT = {"examples": 1.0, "severity": 1.0, "complaints": 1.0}


def _weights(rows: list[dict], index: list[int]) -> np.ndarray:
    return np.array([SOURCE_WEIGHT[rows[i].get("source", "examples")] for i in index])


class Classifier:
    def __init__(self) -> None:
        self.vec = _vectoriser()
        self.type_model = logistic(30.0)
        self.urgency_model = logistic(10.0)
        self.word_names: list[str] = []
        self.char_names: list[str] = []

    def fit(self, rows: list[dict]) -> "Classifier":
        """Rows from the outside datasets may carry only a type or only an
        urgency; each model learns from the rows that have its label."""
        texts = [r["text"] for r in rows]
        X = self.vec.fit_transform(texts)
        typed = [i for i, r in enumerate(rows) if r.get("type")]
        rated = [i for i, r in enumerate(rows) if r.get("urgency")]
        self.type_model.fit(X[typed], [rows[i]["type"] for i in typed], sample_weight=_weights(rows, typed))
        self.urgency_model.fit(X[rated], [rows[i]["urgency"] for i in rated], sample_weight=_weights(rows, rated))
        word, char = self.vec.transformer_list[0][1], self.vec.transformer_list[1][1]
        self.word_names = list(word.get_feature_names_out())
        self.char_names = list(char.get_feature_names_out())
        return self

    def _urgency(self, p) -> tuple[str, float]:
        """Urgency level and its chance, leaning towards the more urgent level."""
        classes = [str(c) for c in self.urgency_model.classes_]
        chance = dict(zip(classes, (float(v) for v in p)))
        level = max(classes, key=lambda c: chance[c])
        if chance["emergency"] >= EMERGENCY_FLOOR:
            level = "emergency"
        elif level in ("routine", "general") and chance["emergency"] + chance["urgent"] >= URGENT_FLOOR:
            level = "urgent"
        return level, chance[level]

    def predict_many(self, texts: list[str]) -> tuple[list[str], list[str]]:
        X = self.vec.transform(texts)
        return list(self.type_model.predict(X)), [self._urgency(p)[0] for p in self.urgency_model.predict_proba(X)]

    def predict(self, text: str, k: int = 3) -> dict:
        X = self.vec.transform([text])
        probs = self.type_model.predict_proba(X)[0]
        order = np.argsort(probs)[::-1]
        best = int(order[0])
        etype = str(self.type_model.classes_[best])
        urgency, urgency_chance = self._urgency(self.urgency_model.predict_proba(X)[0])
        return {
            "type": etype,
            "urgency": urgency,
            "confidence": round(float(probs[best]), 3),
            # how far the chosen type is ahead of the runner-up; small means the model is torn
            "lead": round(float(probs[best] - probs[int(order[1])]), 3),
            "urgency_confidence": round(urgency_chance, 3),
            "reasons": self._reasons(text, X, best, k),
            "model": MODEL_NAME,
        }

    def _reasons(self, text: str, X, class_index: int, k: int) -> list[str]:
        words = re.findall(TOKEN, normalise(text))
        if not words:
            return []
        coef = self.type_model.coef_
        rel = coef[class_index] - coef.mean(axis=0)
        n_word = len(self.word_names)
        scores: dict[str, float] = defaultdict(float)
        row = X.tocoo()
        padded = {w: f" {w} " for w in set(words)}
        for j, v in zip(row.col, row.data):
            contrib = float(v) * float(rel[j])
            if contrib <= 0:
                continue
            if j < n_word:
                scores[self.word_names[j]] += contrib
            else:
                gram = self.char_names[j - n_word]
                owners = [w for w, p in padded.items() if gram in p]
                for w in owners:
                    scores[w] += contrib / len(owners)
        chosen: list[str] = []
        for phrase, _ in sorted(scores.items(), key=lambda kv: -kv[1]):
            parts = phrase.split()
            if all(p in STOPWORDS for p in parts) or (len(parts) == 1 and (len(phrase) < 2 or phrase.isdigit())):
                continue
            if any(phrase in c or c in phrase for c in chosen):
                continue
            chosen.append(phrase)
            if len(chosen) == k:
                break
        return chosen


def confusion(labels: list[str], truth: list[str], pred: list[str]) -> list[list[int]]:
    idx = {l: i for i, l in enumerate(labels)}
    m = [[0] * len(labels) for _ in labels]
    for t, p in zip(truth, pred):
        m[idx[t]][idx[p]] += 1
    return m


def evaluate(model: Classifier, test: list[dict]) -> dict:
    types, urg = model.predict_many([r["text"] for r in test])
    t_true = [r["type"] for r in test]
    u_true = [r["urgency"] for r in test]
    by_lang = {}
    for lang in ("bn", "en", "banglish"):
        ix = [i for i, r in enumerate(test) if r["lang"] == lang]
        by_lang[lang] = round(sum(types[i] == t_true[i] for i in ix) / max(1, len(ix)), 3)
    # Safety view: how often a true emergency was called routine or general.
    missed = sum(1 for t, p in zip(u_true, urg) if t == "emergency" and p in ("routine", "general"))
    return {
        "test_examples": len(test),
        "type_accuracy": round(sum(a == b for a, b in zip(types, t_true)) / len(test), 3),
        "type_accuracy_by_language": by_lang,
        "urgency_accuracy": round(sum(a == b for a, b in zip(urg, u_true)) / len(test), 3),
        "emergencies_called_routine_or_general": missed,
        "type_confusion": {"labels": TYPES, "matrix": confusion(TYPES, t_true, types)},
        "urgency_confusion": {"labels": URGENCIES, "matrix": confusion(URGENCIES, u_true, urg)},
    }


def evaluate_urgency(model: Classifier, test: list[dict]) -> dict:
    """Urgency only, for test rows that have no type (the severity dataset)."""
    _, urg = model.predict_many([r["text"] for r in test])
    truth = [r["urgency"] for r in test]
    missed = sum(1 for t, p in zip(truth, urg) if t == "emergency" and p in ("routine", "general"))
    return {
        "test_examples": len(test),
        "urgency_accuracy": round(sum(a == b for a, b in zip(urg, truth)) / len(test), 3),
        "emergencies_called_routine_or_general": missed,
        "emergencies": truth.count("emergency"),
        "urgency_confusion": {"labels": URGENCIES, "matrix": confusion(URGENCIES, truth, urg)},
    }


def evaluate_type(model: Classifier, test: list[dict]) -> dict:
    """Type only, for test rows that have no urgency (the everyday complaints)."""
    types, urg = model.predict_many([r["text"] for r in test])
    truth = [r["type"] for r in test]
    return {
        "test_examples": len(test),
        "type_accuracy": round(sum(a == b for a, b in zip(types, truth)) / len(test), 3),
        "called_emergency": sum(u == "emergency" for u in urg),
        "type_confusion": {"labels": TYPES, "matrix": confusion(TYPES, truth, types)},
    }
