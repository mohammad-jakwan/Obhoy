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
    r = c["real_bangla_urgency"]
    t = c["real_bangla_types"]
    md = [
        "# Classifier results on the held-out test set",
        "",
        f"Trained on {c['train_examples']} AI-written examples plus {r['train_examples']} real Bangla health messages (urgency only)",
        f"and {t['train_examples']} real Bangla complaints (type only). Three held-out test sets, never seen in training.",
        "",
        f"## Real Bangla health messages ({r['test_examples']} held out from the Bangla Healthcare Severity Dataset)",
        "",
        f"- Urgency accuracy: **{r['urgency_accuracy']:.1%}**",
        f"- True emergencies the model called routine or general: **{r['emergencies_called_routine_or_general']} of {r['emergencies']}**",
        "",
        table(r["urgency_confusion"]["labels"], r["urgency_confusion"]["matrix"]),
        "",
        f"## Real everyday Bangla complaints ({t['test_examples']} held out from the Bengali Medical Dataset)",
        "",
        f"- Type accuracy: **{t['type_accuracy']:.1%}** (most are \"other\", so always answering \"other\" would already score high)",
        f"- Called an emergency: **{t['called_emergency']} of {t['test_examples']}**",
        "",
        f"## AI-written examples ({c['test_examples']} held out, about 20% of every type in every language)",
        "",
        f"- Type accuracy: **{c['type_accuracy']:.1%}** (Bangla {c['type_accuracy_by_language']['bn']:.1%}, "
        f"English {c['type_accuracy_by_language']['en']:.1%}, Banglish {c['type_accuracy_by_language']['banglish']:.1%})",
        f"- Urgency accuracy: **{c['urgency_accuracy']:.1%}**",
        f"- True emergencies the model called routine or general: **{c['emergencies_called_routine_or_general']}**",
        "",
        "### Type confusion matrix",
        "",
        table(c["type_confusion"]["labels"], c["type_confusion"]["matrix"]),
        "",
        "### Urgency confusion matrix",
        "",
        table(c["urgency_confusion"]["labels"], c["urgency_confusion"]["matrix"]),
        "",
    ]
    REPORTS.mkdir(exist_ok=True)
    (REPORTS / "classifier.md").write_text("\n".join(md), encoding="utf-8")
    print(json.dumps({k: v for k, v in m.items() if k != "classifier"}, indent=2))
    print("\n".join(md))
