"""Chance a bed is still free when the patient arrives.

THE TRAINING DATA IS SYNTHETIC (made up by the simulator below), because no
Bangladeshi hospital shares minute-by-minute bed records yet. The simulator
is richer than Obhoy's own estimate in the web app: patients arrive faster
in the evening and slower at night, beds are freed by discharges (mostly in
the daytime), the true age of a missing update is unknown, and some
admissions are never recorded. The model has to learn those effects from
the data; Obhoy's estimate ignores them. Both are scored on the same
held-out synthetic data in the report."""

from __future__ import annotations

import math

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import brier_score_loss, roc_auc_score

UNITS = ["emergency", "icu", "hdu", "ccu", "picu", "nicu", "maternity", "burn", "dengue"]
MODEL_NAME = "obhoy-beds-2 (gradient boosting on synthetic bed history)"

# Same arrival rates as the web app's own estimate (patients per bed per hour).
RATE = {"emergency": 0.3, "maternity": 0.1, "dengue": 0.1, "icu": 0.06, "hdu": 0.06, "ccu": 0.06, "picu": 0.06, "nicu": 0.06, "burn": 0.04}
# Beds freed per occupied bed per hour (simulator only).
DISCHARGE = {"emergency": 0.2, "maternity": 0.03, "dengue": 0.03, "icu": 0.012, "hdu": 0.015, "ccu": 0.012, "picu": 0.012, "nicu": 0.01, "burn": 0.006}
TOTAL = {"emergency": (4, 30), "icu": (4, 20), "hdu": (4, 16), "ccu": (4, 16), "picu": (4, 14), "nicu": (4, 16), "maternity": (6, 30), "burn": (8, 30), "dengue": (8, 40)}
UNKNOWN_UPDATE_MINUTES = 60.0


def _arrival_factor(hour: np.ndarray) -> np.ndarray:
    return np.where(hour < 6, 0.55, np.where(hour >= 17, 1.45, 1.0))


def _discharge_factor(hour: np.ndarray) -> np.ndarray:
    return np.where((hour >= 9) & (hour <= 15), 1.8, np.where(hour < 6, 0.3, 1.0))


def simulate(n: int, seed: int = 7) -> dict[str, np.ndarray]:
    rng = np.random.default_rng(seed)
    unit_ix = rng.integers(0, len(UNITS), n)
    lo = np.array([TOTAL[u][0] for u in UNITS])[unit_ix]
    hi = np.array([TOTAL[u][1] for u in UNITS])[unit_ix]
    total = rng.integers(lo, hi + 1)
    free = np.minimum(total, rng.geometric(0.35, n) - 1)
    missing = rng.random(n) < 0.15
    true_age = np.where(missing, rng.uniform(30, 180, n), np.clip(rng.exponential(45, n), 0, 300))
    minutes = np.where(missing, np.nan, true_age)
    eta = np.clip(rng.gamma(2.0, 18.0, n), 1, 180)
    hour = rng.integers(0, 24, n)
    hours = (true_age + eta) / 60.0
    rate = np.array([RATE[u] for u in UNITS])[unit_ix]
    arrivals = rng.poisson(rate * total * _arrival_factor(hour) * hours)
    arrivals += (rng.random(n) < 0.08) * rng.integers(1, 3, n)
    dis = np.array([DISCHARGE[u] for u in UNITS])[unit_ix]
    discharges = rng.binomial(total - free, 1 - np.exp(-dis * _discharge_factor(hour) * hours))
    y = (free + discharges - arrivals > 0).astype(int)
    return {"unit_ix": unit_ix, "free": free, "total": total, "minutes": minutes, "eta": eta, "hour": hour, "y": y}


def features(unit_ix, free, total, minutes, eta, hour) -> np.ndarray:
    unit_ix = np.asarray(unit_ix)
    free = np.asarray(free, dtype=float)
    total = np.asarray(total, dtype=float)
    minutes = np.asarray(minutes, dtype=float)
    missing = np.isnan(minutes)
    m = np.where(missing, UNKNOWN_UPDATE_MINUTES, minutes)
    hour = np.asarray(hour, dtype=float)
    onehot = np.eye(len(UNITS))[unit_ix]
    return np.column_stack(
        [free, total, free / np.maximum(total, 1), m, missing.astype(float), np.asarray(eta, dtype=float),
         np.sin(2 * math.pi * hour / 24), np.cos(2 * math.pi * hour / 24), onehot]
    )


def obhoy_estimate(unit_ix, free, total, minutes, eta) -> np.ndarray:
    """Python copy of the web app's fallback (web/src/lib/score.ts)."""
    out = []
    for u, f, t, m, e in zip(unit_ix, free, total, minutes, eta):
        if f <= 0 or t <= 0:
            out.append(0.0)
            continue
        mins = max(0.0, UNKNOWN_UPDATE_MINUTES if (m is None or math.isnan(m)) else m) + max(0.0, e)
        mu = RATE[UNITS[u]] * t * mins / 60.0
        term, total_p = math.exp(-mu), 0.0
        for i in range(int(f)):
            total_p += term
            term *= mu / (i + 1)
        out.append(min(1.0, max(0.0, total_p)))
    return np.array(out)


class BedModel:
    def __init__(self) -> None:
        self.model = HistGradientBoostingClassifier(max_iter=250, learning_rate=0.08, max_leaf_nodes=31, l2_regularization=1.0, random_state=0)

    def fit(self, n: int = 40000, seed: int = 7) -> dict:
        d = simulate(n, seed)
        X = features(d["unit_ix"], d["free"], d["total"], d["minutes"], d["eta"], d["hour"])
        cut = int(n * 0.8)
        self.model.fit(X[:cut], d["y"][:cut])
        p_ai = self.model.predict_proba(X[cut:])[:, 1]
        p_est = obhoy_estimate(d["unit_ix"][cut:], d["free"][cut:], d["total"][cut:], d["minutes"][cut:], d["eta"][cut:])
        y = d["y"][cut:]
        # Refit on everything for serving.
        self.model.fit(X, d["y"])
        return {
            "synthetic_rows": n,
            "test_rows": int(len(y)),
            "share_still_free": round(float(y.mean()), 3),
            "ai_auc": round(float(roc_auc_score(y, p_ai)), 3),
            "ai_brier": round(float(brier_score_loss(y, p_ai)), 4),
            "obhoy_estimate_auc": round(float(roc_auc_score(y, p_est)), 3),
            "obhoy_estimate_brier": round(float(brier_score_loss(y, p_est)), 4),
        }

    def predict(self, items: list[dict]) -> list[float]:
        if not items:
            return []
        ix = [UNITS.index(i["unit"]) for i in items]
        mins = [np.nan if i.get("minutes_since_update") is None else float(i["minutes_since_update"]) for i in items]
        X = features(ix, [i["free_beds"] for i in items], [i["total_beds"] for i in items], mins, [i["eta_min"] for i in items], [i["hour"] for i in items])
        p = self.model.predict_proba(X)[:, 1]
        # No free bed now means no bed promised; keep the answer a real probability.
        p = np.where(np.array([i["free_beds"] for i in items]) <= 0, np.minimum(p, 0.05), p)
        return [round(float(min(1.0, max(0.0, v))), 3) for v in p]
