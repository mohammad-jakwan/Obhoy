"""Train every Obhoy model and write the reports.

    python train.py

Writes models/obhoy_models.joblib (not committed) and reports/metrics.json
plus reports/classifier.md (accuracy and confusion matrices on the held-out
test set), which ai/README.md quotes."""

import json

from obhoy_ai.store import REPORTS, load_or_train


def table(labels, matrix) -> str:
    head = "| true \\ predicted | " + " | ".join(labels) + " |"
    sep = "|---|" + "---|" * len(labels)
    rows = [f"| **{l}** | " + " | ".join(str(v) for v in row) + " |" for l, row in zip(labels, matrix)]
    return "\n".join([head, sep, *rows])


if __name__ == "__main__":
    bundle = load_or_train(force=True)
    m = bundle["metrics"]
    c = m["classifier"]
    md = [
        "# Classifier results on the held-out test set",
        "",
        f"Trained on {c['train_examples']} AI-written examples; tested on {c['test_examples']} held-out AI-written examples",
        "(about 20% of every type in every language, never seen in training). Real descriptions from people are still needed.",
        "",
        f"- Type accuracy: **{c['type_accuracy']:.1%}** (Bangla {c['type_accuracy_by_language']['bn']:.1%}, "
        f"English {c['type_accuracy_by_language']['en']:.1%}, Banglish {c['type_accuracy_by_language']['banglish']:.1%})",
        f"- Urgency accuracy: **{c['urgency_accuracy']:.1%}**",
        f"- True emergencies the model called routine or general: **{c['emergencies_called_routine_or_general']}**",
        "",
        "## Type confusion matrix",
        "",
        table(c["type_confusion"]["labels"], c["type_confusion"]["matrix"]),
        "",
        "## Urgency confusion matrix",
        "",
        table(c["urgency_confusion"]["labels"], c["urgency_confusion"]["matrix"]),
        "",
    ]
    REPORTS.mkdir(exist_ok=True)
    (REPORTS / "classifier.md").write_text("\n".join(md), encoding="utf-8")
    print(json.dumps({k: v for k, v in m.items() if k != "classifier"}, indent=2))
    print("\n".join(md))
