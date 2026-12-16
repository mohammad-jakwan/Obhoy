"""Real Bangla data from outside datasets (see data/outside/ and ai/README.md).

- bangla-healthcare-severity.tsv: real Bangla health messages with an urgency
  label and no type, so they train the urgency model only.
- bengali-medical-complaints.tsv: real everyday Bangla complaints with an
  Obhoy type added by rules and no urgency, so they train the type model only.

Many severity rows reuse one complaint with different openings and endings
("ডাক্তার, ...", "..., সাহায্য দরকার"). The test split keeps every such family
of rows together, so a test row's complaint was never seen in training."""

from __future__ import annotations

import random
import re
from collections import defaultdict
from pathlib import Path

from .text import normalise

DATA = Path(__file__).resolve().parent.parent / "data" / "outside"
SEVERITY_FILE = DATA / "bangla-healthcare-severity.tsv"
COMPLAINTS_FILE = DATA / "bengali-medical-complaints.tsv"
URGENCY = {"E": "emergency", "U": "urgent", "R": "routine", "G": "general"}

# Openings, endings and time words the severity dataset adds around a complaint.
_FILLER = [
    "স্যার", "আপা", "ভাইয়া", "ডাক্তার সাহেব", "ডাক্তার বাবু", "ডাক্তার", "একটু সাহায্য দরকার", "সাহায্য দরকার",
    "গতকাল থেকে লক্ষ্য করছি", "হঠাৎ এমন হয়েছে", "আজকে বুঝতে পারলাম", "একটা বিষয় নিয়ে চিন্তায় আছি",
    "কিছুক্ষণ আগে বুঝলাম", "অনেক চিন্তায় আছি", "এটা কি স্বাভাবিক", "কি করা উচিত", "অনেক অস্বস্তি হচ্ছে",
    "স্বাভাবিক লাগছে না", "এটা কি বিপজ্জনক", "এটা নিয়ে চিন্তা হচ্ছে", "কি করবো বুঝতে পারছি না",
    "খুব চিন্তায় আছি", "দয়া করে বলবেন", "ভয় লাগছে", "এটা কি বড় সমস্যা",
    "অনেকদিন ধরে", "দুই দিন ধরে", "তিন দিন ধরে", "3 দিন ধরে", "সকাল থেকে", "রাত থেকে", "গতকাল", "আজকে", "আজ", "এবং",
]
_FILLER_RE = re.compile("|".join(sorted((re.escape(f) for f in _FILLER), key=len, reverse=True)))


def core(text: str) -> str:
    """The complaint without the dataset's added openings, endings and time words."""
    t = _FILLER_RE.sub(" ", normalise(text))
    return " ".join(t.split()) or normalise(text)


def load_severity(path: Path = SEVERITY_FILE) -> list[dict]:
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        code, text = line.split("\t", 1)
        if not _FILLER_RE.sub(" ", normalise(text)).split():
            # Only openings and endings ("ডাক্তার, এটা কি স্বাভাবিক") and no complaint: these 90
            # rows are all labelled General Query and taught the model that "is this normal?"
            # means a general question, even after "my arms and legs are numb".
            continue
        rows.append({"type": None, "lang": "bn", "urgency": URGENCY[code], "text": text, "source": "severity"})
    return rows


def load_complaints(path: Path = COMPLAINTS_FILE) -> list[dict]:
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        etype, _specialist, text = line.split("\t", 2)
        rows.append({"type": etype, "lang": "bn", "urgency": None, "text": text, "source": "complaints"})
    return rows


def grouped_split(rows: list[dict], label: str, test_share: float = 0.2, seed: int = 42) -> tuple[list[dict], list[dict]]:
    """Hold out about 20% of every label, keeping rows with the same complaint together."""
    families: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        families[core(r["text"])].append(r)
    by_label: dict[str, list[list[dict]]] = defaultdict(list)
    for key in sorted(families):
        fam = families[key]
        # a family goes with its most common label (nearly always its only one)
        main = max(sorted({r[label] for r in fam}), key=lambda l: sum(r[label] == l for r in fam))
        by_label[main].append(fam)
    rng = random.Random(seed)
    train, test = [], []
    for lab in sorted(by_label):
        fams = by_label[lab][:]
        rng.shuffle(fams)
        want = round(sum(len(f) for f in fams) * test_share)
        taken = 0
        for fam in fams:
            if taken < want:
                test += fam
                taken += len(fam)
            else:
                train += fam
    return train, test
