"""Obhoy AI service.

GET  /                    {"ok": true}
POST /classify            {"text"} -> {"type", "urgency", "confidence", "lead", "urgency_confidence", "reasons", "model"}
POST /forecast/beds       {"items": [...]} -> {"model", "p_free": [...]}
POST /forecast/districts  {"history": [...], "start"?, "days"?} -> {"model", "forecasts": [...]}

Every answer is computed locally by models trained in this repo; the web app
gives up after 2 seconds and uses its own estimate, saying so on screen."""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import date
from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel, Field

from obhoy_ai.beds import MODEL_NAME as BEDS_MODEL
from obhoy_ai.beds import UNITS
from obhoy_ai.classifier import MODEL_NAME as CLASSIFIER_MODEL
from obhoy_ai.districts import MODEL_NAME as DISTRICTS_MODEL
from obhoy_ai.store import load_or_train

MODELS: dict = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    MODELS.update(load_or_train())
    yield


app = FastAPI(title="Obhoy AI", version="2.0.0", lifespan=lifespan)


def models() -> dict:
    """The trained models; loaded at startup, or here on first use if a host skipped startup."""
    if not MODELS:
        MODELS.update(load_or_train())
    return MODELS


class ClassifyIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


class BedItem(BaseModel):
    hospital_id: str = Field(default="", max_length=64)
    unit: Literal[tuple(UNITS)]  # type: ignore[valid-type]
    free_beds: int = Field(ge=0, le=5000)
    total_beds: int = Field(ge=0, le=5000)
    minutes_since_update: float | None = Field(default=None, ge=0, le=100000)
    eta_min: float = Field(ge=0, le=10000)
    hour: int = Field(ge=0, le=23)


class BedsIn(BaseModel):
    items: list[BedItem] = Field(max_length=500)


class DistrictDay(BaseModel):
    district: str = Field(min_length=1, max_length=64)
    date: date
    total: int = Field(ge=0, le=100000)
    unplaced: int = Field(default=0, ge=0, le=100000)


class DistrictsIn(BaseModel):
    history: list[DistrictDay] = Field(max_length=10000)
    start: date | None = None
    days: int = Field(default=7, ge=1, le=14)


@app.get("/")
def health() -> dict:
    return {"ok": True, "service": "obhoy-ai", "models": {"classify": CLASSIFIER_MODEL, "beds": BEDS_MODEL, "districts": DISTRICTS_MODEL}}


@app.post("/classify")
def classify(body: ClassifyIn) -> dict:
    return models()["classifier"].predict(body.text)


@app.post("/forecast/beds")
def forecast_beds(body: BedsIn) -> dict:
    return {"model": BEDS_MODEL, "p_free": models()["beds"].predict([i.model_dump() for i in body.items])}


@app.post("/forecast/districts")
def forecast_districts(body: DistrictsIn) -> dict:
    rows = [r.model_dump() for r in body.history]
    return {"model": DISTRICTS_MODEL, "forecasts": models()["districts"].forecast(rows, body.start, body.days)}
