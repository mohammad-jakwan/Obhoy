import unicodedata
from typing import List, Optional

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Obhoy AI service")


# 1. Health check. The web app calls this first to see if the service is awake.
@app.get("/")
def health():
    return {"ok": True}


# 2. Emergency type, from the family's own words.
#    The first list with a match wins, so put the more specific types first.
KEYWORDS = {
    "maternal": ["pregnant", "delivery", "গর্ভবতী", "প্রসব"],
    "burns": [],   # TODO
    "stroke": [],  # TODO
    "heart": [],   # TODO
    "dengue": [],  # TODO
    "child": [],   # TODO
    "injury": [],  # TODO
}


def clean(text: str) -> str:
    # Some Bangla letters can be typed two ways; NFC makes both ways match.
    return unicodedata.normalize("NFC", text).lower()


class ClassifyRequest(BaseModel):
    text: str


@app.post("/classify")
def classify(req: ClassifyRequest):
    text = clean(req.text)
    for kind, words in KEYWORDS.items():
        if any(clean(word) in text for word in words):
            return {"type": kind}
    return {"type": "other"}


# 3. Bed forecast: the chance each bed is still free when the patient arrives.
class BedItem(BaseModel):
    hospital_id: str
    unit: str
    free_beds: int
    total_beds: int
    minutes_since_update: Optional[float] = None  # None: the desk never saved
    eta_min: float
    hour: int


class BedRequest(BaseModel):
    items: List[BedItem]


def chance_free(item: BedItem) -> float:
    if item.free_beds <= 0 or item.total_beds <= 0:
        return 0.0
    p = 0.5  # TODO (Roshni): replace with your rule
    return round(max(0.0, min(1.0, p)), 3)


@app.post("/forecast/beds")
def forecast_beds(req: BedRequest):
    return {"model": "rules-v0", "p_free": [chance_free(item) for item in req.items]}
