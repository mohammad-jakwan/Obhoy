"""Train all three models, or load them if they were trained already.

Models are saved to ai/models/ (not committed). On a new laptop, or after a
scikit-learn upgrade, the service simply trains again on its first start
(well under a minute on 2 CPU cores)."""

from __future__ import annotations

import json
import time
from pathlib import Path

import joblib
import sklearn

from . import FORMAT_VERSION
from .beds import BedModel
from .classifier import Classifier, evaluate, evaluate_type, evaluate_urgency, load_examples, split
from .districts import DistrictModel
from .outside import grouped_split, load_complaints, load_severity

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "models" / "obhoy_models.joblib"
REPORTS = ROOT / "reports"


def train_all() -> dict:
    t0 = time.time()
    rows = load_examples()
    severity = load_severity()
    complaints = load_complaints()
    train, test = split(rows)
    sev_train, sev_test = grouped_split(severity, "urgency")
    com_train, com_test = grouped_split(complaints, "type")
    held_out = Classifier().fit(train + sev_train + com_train)
    classifier_report = evaluate(held_out, test)
    classifier_report["train_examples"] = len(train)
    classifier_report["real_bangla_urgency"] = evaluate_urgency(held_out, sev_test)
    classifier_report["real_bangla_urgency"]["train_examples"] = len(sev_train)
    classifier_report["real_bangla_types"] = evaluate_type(held_out, com_test)
    classifier_report["real_bangla_types"]["train_examples"] = len(com_train)
    # serve the model trained on every example
    classifier = Classifier().fit(rows + severity + complaints)
    beds = BedModel()
    beds_report = beds.fit()
    districts = DistrictModel()
    districts_report = districts.fit()
    return {
        "format": FORMAT_VERSION,
        "sklearn": sklearn.__version__,
        "classifier": classifier,
        "beds": beds,
        "districts": districts,
        "metrics": {
            "classifier": classifier_report,
            "beds": beds_report,
            "districts": districts_report,
            "seconds_to_train": round(time.time() - t0, 1),
        },
    }


def load_or_train(force: bool = False) -> dict:
    if not force and MODELS.exists():
        try:
            bundle = joblib.load(MODELS)
            if bundle.get("format") == FORMAT_VERSION and bundle.get("sklearn") == sklearn.__version__:
                return bundle
        except Exception:  # noqa: BLE001 - any problem means: train again
            pass
    bundle = train_all()
    try:
        MODELS.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(bundle, MODELS)
        REPORTS.mkdir(parents=True, exist_ok=True)
        (REPORTS / "metrics.json").write_text(json.dumps(bundle["metrics"], indent=2, ensure_ascii=False), encoding="utf-8")
    except OSError:
        # Read-only disk (a Vercel function at run time): keep the models in memory only.
        pass
    return bundle
