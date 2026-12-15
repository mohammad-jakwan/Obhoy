"""7-day district forecast for Obhoy Radar: expected emergencies a day, a
rough 80% range, and how many may find no hospital.

THE TRAINING DATA IS SYNTHETIC: three years of made-up daily counts for five
districts, with a weekly pattern (quieter Fridays), a dengue season peaking
in early September, slow drifts in level and random day-to-day noise. The
model sees only the recent level of a district (its last 7 and 28 days and
the last day), the day of the week and the time of year, so it works for any
district, including ones it never saw in training. It is scored against
Obhoy's own estimate (the average of the last 14 days) on the last year.

Model: a log-linear Poisson regression. log(expected) is a weighted sum of
the log of the recent averages plus a weekday effect and a time-of-year
effect, so every learned weight can be read and checked."""

from __future__ import annotations

import math
from datetime import date, timedelta

import numpy as np
from sklearn.linear_model import PoissonRegressor
from sklearn.metrics import mean_poisson_deviance

MODEL_NAME = "obhoy-districts-2 (poisson regression on synthetic history)"
BASE = {"dhaka": 8.5, "narayanganj": 1.3, "gazipur": 1.1, "shariatpur": 0.25, "chattogram": 0.3, "cumilla": 0.8, "mymensingh": 0.9}


def season(doy: np.ndarray) -> np.ndarray:
    return 1 + 0.6 * np.exp(-(((doy - 250) / 45.0) ** 2))


def weekday_factor(dow: np.ndarray) -> np.ndarray:
    # Monday = 0 ... Friday = 4, Saturday = 5
    return np.where(dow == 4, 0.85, np.where(dow == 5, 0.95, 1.03))


def simulate(start: date = date(2023, 1, 1), days: int = 3 * 365, seed: int = 11) -> dict[str, np.ndarray]:
    rng = np.random.default_rng(seed)
    dates = [start + timedelta(days=i) for i in range(days)]
    doy = np.array([d.timetuple().tm_yday for d in dates])
    dow = np.array([d.weekday() for d in dates])
    out = {}
    for name, base in BASE.items():
        level = np.empty(days)
        x = 0.0
        for i in range(days):
            x = 0.97 * x + rng.normal(0, 0.05)
            level[i] = math.exp(x)
        lam = base * season(doy) * weekday_factor(dow) * level
        out[name] = rng.poisson(lam)
    return {"dates": np.array(dates), "doy": doy, "dow": dow, "counts": out}


def _row(mean7: float, mean14: float, mean28: float, target: date) -> list[float]:
    doy = target.timetuple().tm_yday
    dow = [0.0] * 7
    dow[target.weekday()] = 1.0
    e = 0.05
    return [math.log(mean7 + e), math.log(mean14 + e), math.log(mean28 + e),
            math.sin(2 * math.pi * doy / 365.25), math.cos(2 * math.pi * doy / 365.25), *dow]


def training_rows(sim: dict, start_ix: int, end_ix: int, horizons=range(1, 8)):
    X, y, base14 = [], [], []
    for counts in sim["counts"].values():
        for t in range(max(28, start_ix), end_ix):
            hist = counts[t - 27 : t + 1]
            for h in horizons:
                if t + h >= len(counts):
                    continue
                X.append(_row(hist[-7:].mean(), hist[-14:].mean(), hist.mean(), sim["dates"][t + h]))
                y.append(counts[t + h])
                base14.append(hist[-14:].mean())
    return np.array(X), np.array(y, dtype=float), np.array(base14)


def poisson_quantile(mu: float, q: float) -> int:
    k, term = 0, math.exp(-mu)
    total = term
    while total < q and k < 1000:
        k += 1
        term *= mu / k
        total += term
    return k


class DistrictModel:
    def __init__(self) -> None:
        self.model = PoissonRegressor(alpha=1e-4, max_iter=1000)

    def fit(self) -> dict:
        sim = simulate()
        n = len(sim["dates"])
        split = n - 365
        Xtr, ytr, _ = training_rows(sim, 28, split - 7)
        Xte, yte, b14 = training_rows(sim, split, n)
        self.model.fit(Xtr, ytr)
        pred = np.clip(self.model.predict(Xte), 1e-6, None)
        base = np.clip(b14, 1e-6, None)
        report = {
            "synthetic_days": int(n),
            "districts": len(sim["counts"]),
            "test_rows": int(len(yte)),
            "ai_mae": round(float(np.abs(pred - yte).mean()), 3),
            "obhoy_14_day_average_mae": round(float(np.abs(b14 - yte).mean()), 3),
            "ai_poisson_deviance": round(float(mean_poisson_deviance(yte, pred)), 4),
            "obhoy_14_day_average_poisson_deviance": round(float(mean_poisson_deviance(yte, base)), 4),
            "learned_friday_effect": round(float(math.exp(self.model.coef_[5 + 4] - np.mean(self.model.coef_[5:12]))) - 1, 3),
        }
        X, y, _ = training_rows(sim, 28, n)
        self.model.fit(X, y)
        return report

    def forecast(self, history: list[dict], start: date | None, days: int) -> list[dict]:
        by: dict[str, list[dict]] = {}
        for r in history:
            by.setdefault(r["district"], []).append(r)
        out = []
        for district, rows in sorted(by.items()):
            rows = sorted(rows, key=lambda r: r["date"])[-28:]
            totals = np.array([r["total"] for r in rows], dtype=float)
            unplaced = sum(r["unplaced"] for r in rows)
            last_day = rows[-1]["date"]
            first = start or (last_day + timedelta(days=1))
            mean7 = float(totals[-7:].mean())
            mean14 = float(totals[-14:].mean())
            mean28 = float(totals.mean())
            # Light smoothing: a district where every case went unplaced stays near 100%.
            share = (unplaced + 0.1) / (totals.sum() + 0.5)
            targets = [first + timedelta(days=i) for i in range(days)]
            X = np.array([_row(mean7, mean14, mean28, t) for t in targets])
            mus = self.model.predict(X) if mean28 > 0 or mean7 > 0 else np.zeros(len(targets))
            for t, mu in zip(targets, mus):
                mu = max(0.0, float(mu))
                out.append(
                    {
                        "district": district,
                        "date": t.isoformat(),
                        "expected": round(mu, 2),
                        "low": float(poisson_quantile(mu, 0.1)) if mu > 0 else 0.0,
                        "high": float(poisson_quantile(mu, 0.9)) if mu > 0 else 0.0,
                        "expected_unplaced": round(mu * share, 2),
                    }
                )
        return out
