"""Turn the two outside Bangla datasets into the plain text files that
training reads. Run once, by hand, after downloading the datasets:

    pip install openpyxl
    python tools/import_outside_data.py SEVERITY.xlsx "Specialist Classification.xlsx"

Writes data/outside/bangla-healthcare-severity.tsv (urgency, text) and
data/outside/bengali-medical-complaints.tsv (type, specialist, text). Both
datasets are CC BY 4.0; the credits are in the file headers and ai/README.md.
The service itself never needs openpyxl: it reads only the .tsv files."""

from __future__ import annotations

import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

from openpyxl import load_workbook

OUT = Path(__file__).resolve().parent.parent / "data" / "outside"
SEVERITY = {"Emergency": "E", "Urgent": "U", "Routine": "R", "General Query": "G"}

SEVERITY_HEADER = """\
# Bangla Healthcare Severity Dataset, version 1.0 (2026), by Pulock Deb Roy, Mst. Chameli Begum,
# Dolour Husain Sagor and Badar Hossain. Mendeley Data, https://data.mendeley.com/datasets/37z8kgx79m/1
# Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes made for Obhoy: rows with an
# empty text dropped, exact repeats kept once, the 3 texts that appear twice with two different labels
# dropped, labels shortened to E (Emergency), U (Urgent), R (Routine), G (General Query), tabs and line
# breaks inside a text turned into spaces. The "Action Needed" column is not used.
# Columns: urgency <TAB> text
"""

COMPLAINTS_HEADER = """\
# Bengali Medical Dataset for Multi-purpose (2021), file "Specialist Classification". Mendeley Data,
# https://data.mendeley.com/datasets/4tt953xwk2/1  Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
# Changes made for Obhoy: Patient ID and Gender dropped, exact repeats kept once, and an Obhoy emergency
# type added by fixed rules in tools/import_outside_data.py (mostly "other"; heart, maternal, child or injury
# only where the words clearly say so). Rows where the type is unclear (sudden weakness that could be a
# stroke) are left out. These rows train the type model only; they carry no urgency.
# Columns: obhoy type <TAB> specialist <TAB> text
"""


def clean(text) -> str:
    t = unicodedata.normalize("NFC", str(text or ""))
    return re.sub(r"\s+", " ", t).strip()


def rows(path: Path) -> list[dict]:
    sheet = load_workbook(path, read_only=True).active
    it = sheet.iter_rows(values_only=True)
    head = [str(h).strip() for h in next(it)]
    return [dict(zip(head, r)) for r in it]


CHEST = re.compile(r"বুক")
CHEST_PAIN = re.compile(r"ব্যথা|চাপ|প্রেসার|যন্ত্রণা")
PREGNANT = re.compile(r"(প্রেগন্যান্ট|প্র্যাগনেন্ট|গর্ভবতী)(?!\s*না)")
SMALL_CHILD = re.compile(r"বাচ্চা|শিশু|নবজাতক")
BROKEN_LIMB = re.compile(r"(হাত|পা)\s*ভে[ঙ্গ]+ে")
UNCLEAR = re.compile(r"হঠাৎ\s*করে.*(নাড়াতে পারছে না|অবশ)")  # could be a stroke or an injury


def obhoy_type(text: str, specialist: str) -> str | None:
    if UNCLEAR.search(text):
        return None
    if specialist == "Cardiologist" and CHEST.search(text) and CHEST_PAIN.search(text):
        return "heart"
    if "বাচ্চা নষ্ট" in text:  # a past miscarriage: neither a pregnancy now nor a sick child
        return "other"
    if PREGNANT.search(text):
        return "maternal"
    if SMALL_CHILD.search(text):
        return "child"
    if specialist == "Orthopedic" and BROKEN_LIMB.search(text):
        return "injury"
    return "other"


def main(severity_xlsx: str, complaints_xlsx: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)

    labels: dict[str, set[str]] = defaultdict(set)
    order: list[str] = []
    for r in rows(Path(severity_xlsx)):
        text = clean(r.get("Text"))
        cat = clean(r.get("Categories"))
        if not text or cat not in SEVERITY:
            continue
        if text not in labels:
            order.append(text)
        labels[text].add(SEVERITY[cat])
    kept = [(next(iter(labels[t])), t) for t in order if len(labels[t]) == 1]
    (OUT / "bangla-healthcare-severity.tsv").write_text(
        SEVERITY_HEADER + "".join(f"{u}\t{t}\n" for u, t in kept), encoding="utf-8"
    )
    print(f"severity: {len(kept)} rows kept, {len(order) - len(kept)} dropped for two labels")

    seen: set[str] = set()
    out, skipped = [], 0
    for r in rows(Path(complaints_xlsx)):
        text = clean(r.get("Problem"))
        spec = clean(r.get("Specialist"))
        if not text or not spec or text in seen:
            continue
        seen.add(text)
        t = obhoy_type(text, spec)
        if t is None:
            skipped += 1
            continue
        out.append((t, spec, text))
    (OUT / "bengali-medical-complaints.tsv").write_text(
        COMPLAINTS_HEADER + "".join(f"{t}\t{s}\t{x}\n" for t, s, x in out), encoding="utf-8"
    )
    counts = defaultdict(int)
    for t, _, _ in out:
        counts[t] += 1
    print(f"complaints: {len(out)} rows kept ({dict(counts)}), {skipped} left out as unclear")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
