"""Checks the AI service contract the web app relies on."""

import time
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from obhoy_ai.text import normalise, tokens


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:  # runs the lifespan: loads or trains the models
        yield c


def test_health(client):
    r = client.get("/")
    assert r.status_code == 200
    assert r.json()["ok"] is True


@pytest.mark.parametrize(
    "text, expected",
    [
        ("মায়ের বুকে প্রচণ্ড ব্যথা, খুব ঘামছেন", "heart"),
        ("my father fell from the roof and is bleeding from the head", "injury"),
        ("baccha r onek jor ar khichuni hocche", "child"),
        ("ডেঙ্গু পজিটিভ, মাড়ি দিয়ে রক্ত পড়ছে", "dengue"),
        ("mukh beke gese, kotha joriye jacche", "stroke"),
        ("gorom tel pore hat pure gese", "burns"),
        ("প্রসবের পর রক্ত বন্ধ হচ্ছে না", "maternal"),
    ],
)
def test_classify_three_languages(client, text, expected):
    r = client.post("/classify", json={"text": text})
    assert r.status_code == 200
    j = r.json()
    assert j["type"] == expected
    assert j["urgency"] in ("emergency", "urgent", "routine", "general")
    assert 0 <= j["confidence"] <= 1
    assert 1 <= len(j["reasons"]) <= 3
    norm = normalise(text)
    assert all(reason in norm for reason in j["reasons"]), j["reasons"]


def test_classify_flags_life_threatening(client):
    j = client.post("/classify", json={"text": "he is unconscious and not breathing"}).json()
    assert j["urgency"] == "emergency"


# Everyday complaints, none of them in the training examples word for word.
MILD = [
    "im having a headache", "my head is aching", "i have a cold", "slight fever", "tummy ache",
    "আমার মাথা ধরেছে", "ঠান্ডা লেগেছে", "জ্বর জ্বর লাগছে", "পেটে একটু ব্যথা", "গলা খুসখুস আর কাশি",
    "amar matha dhoreche", "thanda legeche", "jor jor lagche", "pete ektu betha", "gola khushkhush ar kashi",
]


def shown(j):
    """What the web app shows: a guess only at 55% sure and 20 points ahead of the runner-up."""
    return j["confidence"] >= 0.55 and j["lead"] >= 0.2


@pytest.mark.parametrize("text", MILD)
def test_everyday_complaints_never_look_like_emergencies(client, text):
    j = client.post("/classify", json={"text": text}).json()
    if shown(j):
        assert j["type"] == "other", j
        assert j["urgency"] != "emergency", j
    # the "may be life-threatening" note also shows for a torn type at 80% emergency
    assert not (j["urgency"] == "emergency" and j["urgency_confidence"] >= 0.8), j


def test_most_everyday_complaints_are_not_called_emergencies(client):
    called = [t for t in MILD if client.post("/classify", json={"text": t}).json()["urgency"] == "emergency"]
    assert len(called) <= 2, called  # safety first: when torn, the urgency leans towards emergency


@pytest.mark.parametrize(
    "text, expected",
    [
        ("sudden worst headache of my life and now vomiting", "stroke"),
        ("headache with face drooping and slurred speech", "stroke"),
        ("baby has very high fever and fits", "child"),
    ],
)
def test_danger_words_still_win(client, text, expected):
    j = client.post("/classify", json={"text": text}).json()
    assert j["type"] == expected, j


def test_no_true_emergency_called_routine():
    from obhoy_ai.store import load_or_train

    assert load_or_train()["metrics"]["classifier"]["emergencies_called_routine_or_general"] == 0


def test_answer_has_lead_and_urgency_chance(client):
    j = client.post("/classify", json={"text": "my father has chest pain and is sweating"}).json()
    assert 0 <= j["lead"] <= j["confidence"]
    assert 0 <= j["urgency_confidence"] <= 1


def test_classify_rejects_empty(client):
    assert client.post("/classify", json={"text": ""}).status_code == 422
    assert client.post("/classify", json={}).status_code == 422


def test_bangla_words_stay_whole():
    assert tokens("রক্তপাত থামছে না।") == ["রক্তপাত", "থামছে", "না"]
    assert normalise("Platelet ১৫ হাজার!") == "platelet 15 হাজার"


def item(**kw):
    base = {"hospital_id": "h", "unit": "icu", "free_beds": 2, "total_beds": 8, "minutes_since_update": 30, "eta_min": 15, "hour": 14}
    base.update(kw)
    return base


def test_beds_one_answer_per_item_in_order(client):
    items = [item(), item(unit="emergency", free_beds=1, total_beds=20), item(minutes_since_update=None)]
    j = client.post("/forecast/beds", json={"items": items}).json()
    assert len(j["p_free"]) == 3
    assert all(0 <= p <= 1 for p in j["p_free"])
    assert j["model"]


def test_beds_make_sense(client):
    def p(**kw):
        return client.post("/forecast/beds", json={"items": [item(**kw)]}).json()["p_free"][0]

    assert p(free_beds=6) > p(free_beds=1)
    assert p(eta_min=5) > p(eta_min=150)
    assert p(free_beds=0) <= 0.05


def test_beds_validation(client):
    assert client.post("/forecast/beds", json={"items": [item(unit="spa")]}).status_code == 422
    assert client.post("/forecast/beds", json={"items": [item(hour=25)]}).status_code == 422
    assert client.post("/forecast/beds", json={"items": []}).json()["p_free"] == []


def history(days=30, per_day=9):
    start = date(2026, 11, 15)
    return [
        {"district": d, "date": (start + timedelta(days=i)).isoformat(), "total": n, "unplaced": 1 if d == "dhaka" and i % 5 == 0 else 0}
        for i in range(days)
        for d, n in (("dhaka", per_day), ("gazipur", 1))
    ]


def test_districts_seven_days_each(client):
    j = client.post("/forecast/districts", json={"history": history(), "days": 7}).json()
    rows = j["forecasts"]
    assert len(rows) == 14
    assert {r["district"] for r in rows} == {"dhaka", "gazipur"}
    first = [r for r in rows if r["district"] == "dhaka"][0]
    assert first["date"] == "2026-12-15"
    for r in rows:
        assert 0 <= r["low"] <= r["expected"] + 1 and r["expected"] <= r["high"] + 1
        assert r["expected_unplaced"] <= r["expected"]
    dhaka = [r["expected"] for r in rows if r["district"] == "dhaka"]
    assert 5 < sum(dhaka) / 7 < 14


def test_districts_start_date(client):
    j = client.post("/forecast/districts", json={"history": history(), "start": "2026-12-20", "days": 3}).json()
    assert [r["date"] for r in j["forecasts"] if r["district"] == "dhaka"] == ["2026-12-20", "2026-12-21", "2026-12-22"]


def test_every_answer_well_within_two_seconds(client):
    calls = [
        ("/classify", {"text": "বুকে ব্যথা আর শ্বাসকষ্ট"}),
        ("/forecast/beds", {"items": [item() for _ in range(9)]}),
        ("/forecast/districts", {"history": history()}),
    ]
    for path, body in calls:
        t0 = time.perf_counter()
        assert client.post(path, json=body).status_code == 200
        assert time.perf_counter() - t0 < 0.5, path
