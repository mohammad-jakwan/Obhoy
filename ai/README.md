# Obhoy AI service

Obhoy's own AI. It's a small Python FastAPI service with three models that this repo trains itself, on a CPU, with scikit-learn. **Nothing here calls an outside AI API**, and no outside model is downloaded. The web app asks this service and waits at most 2 seconds. If the service is off, slow or answers wrongly, the web app uses its own estimate and says on screen which one it used.

| Part | What it answers | Model | Trained on |
|---|---|---|---|
| Classifier | Emergency type (8), urgency (4), how sure, and the words that led to it | TF-IDF (whole words + 2–4 letter pieces) → two logistic regressions | **AI-written examples, awaiting doctor review** |
| Bed forecast | Chance a bed is still free when the patient arrives | Gradient boosting (`HistGradientBoostingClassifier`) | **Synthetic (made-up) bed history** |
| District forecast | Expected emergencies a day for the next 7 days, a likely range, and how many may find no hospital | Log-linear Poisson regression | **Synthetic (made-up) daily history** |

## Run it

Python 3.11 or newer.

```bash
cd ai
python -m venv .venv
# Windows: .venv\Scripts\activate      macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python train.py                      # optional: trains now and writes reports/
uvicorn app.main:app --port 8000     # trains on the first start if needed (a few seconds)
pytest                               # 20 checks: the contract, speed, validation and packaging
```

Then start the web app with `OBHOY_AI_URL=http://127.0.0.1:8000`, or use `npm run offline -- --ai` in `web/`, which starts this service for you.

## Contract

| Call | Body | Answer |
|---|---|---|
| `GET /` | | `{"ok": true, ...}` |
| `POST /classify` | `{"text": "..."}` | `{"type", "urgency", "confidence", "reasons", "model"}`. `urgency` is one of emergency, urgent, routine or general. `confidence` is from 0 to 1. `reasons` holds up to 3 words from the text. |
| `POST /forecast/beds` | `{"items": [{hospital_id, unit, free_beds, total_beds, minutes_since_update or null, eta_min, hour}]}` | `{"model", "p_free": [one number from 0 to 1 per item, in order]}` |
| `POST /forecast/districts` | `{"history": [{district, date, total, unplaced}], "start"?: date, "days"?: 1–14}` | `{"model", "forecasts": [{district, date, expected, low, high, expected_unplaced}]}` |

Each answer takes a few milliseconds. A test checks that each one comes back in under 0.5 seconds.

## Classifier

**Data:** `data/examples/<type>.txt` holds 939 examples in Bangla, English and Banglish, each labelled with an urgency: about 102 per type, plus 120 everyday complaints in `other.txt` (headaches, colds, mild fever, stomach aches, small cuts) labelled routine, so the model learns that most of these are not emergencies. **All of them were written by AI (Claude), 819 on 15 December 2026 and the 120 everyday complaints on 16 December 2026, and are awaiting review by the team's doctors.** None are real patients. Real descriptions (the Google Form in the build plan) should become the test set.

**Held-out test:** 20% of every type in every language is held out with a fixed seed: 747 examples for training, 192 for testing. The settings were chosen by 5-fold cross-validation on the training part only. The model that's served is then retrained on all 939 examples.

- Type accuracy: **80.2%**. Bangla 78.1%, English 81.2%, Banglish 81.2%.
- Urgency accuracy: **72.9%**.
- True emergencies called routine or general: **0 of 77**. Urgency leans towards safety: a description is called an emergency when the model gives emergency at least a 30% chance, and never routine or general when emergency and urgent together reach 45%.
- Before the 120 everyday complaints were added (16 December), everyday words were called emergencies: "im having a headache" came back as stroke, "cough and cold" as a sick child emergency.

Type confusion matrix (rows are the true type, columns the predicted type):

| true \ predicted | maternal | injury | child | heart | stroke | burns | dengue | other |
|---|---|---|---|---|---|---|---|---|
| **maternal** | 18 | 1 | 1 | 0 | 0 | 0 | 0 | 1 |
| **injury** | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 7 |
| **child** | 0 | 1 | 14 | 0 | 0 | 0 | 0 | 6 |
| **heart** | 0 | 0 | 0 | 18 | 2 | 0 | 0 | 1 |
| **stroke** | 0 | 0 | 0 | 0 | 15 | 0 | 0 | 6 |
| **burns** | 0 | 1 | 1 | 0 | 0 | 17 | 0 | 2 |
| **dengue** | 0 | 0 | 1 | 0 | 0 | 0 | 18 | 2 |
| **other** | 3 | 1 | 0 | 1 | 0 | 0 | 0 | 40 |

Urgency confusion matrix:

| true \ predicted | emergency | urgent | routine | general |
|---|---|---|---|---|
| **emergency** | 70 | 7 | 0 | 0 |
| **urgent** | 25 | 27 | 0 | 0 |
| **routine** | 3 | 11 | 27 | 0 |
| **general** | 1 | 2 | 3 | 16 |

`python train.py` rewrites these numbers into `reports/classifier.md` and `reports/metrics.json`.

**Limits, said plainly:**
- The test examples were written by the same AI as the training examples, so 80% is an upper bound. Real people will word things differently.
- "Other" covers many different situations. Since the everyday complaints went in, some milder injuries, stroke follow-ups and child questions are now called "other".
- **When the app shows the guess:** only at 55% sure or more and at least 20 points ahead of the next type. Otherwise the family sees "Not sure", with no type, urgency or warning. The urgency line also needs the model to give that urgency at least a 50% chance. The "may be life-threatening" note also shows when the type is unclear but the model gives emergency an 80% chance or more.
- **Danger-word safety net.** The model can miss or water down the worst cases, so the website keeps a short fixed list of life-threatening words in English, Bangla and Banglish, with common spellings: unconscious or fainted (অজ্ঞান, oggan, ogyan, behush), not responding, not breathing or turning blue (শ্বাস নিচ্ছে না, shash nicche na), no pulse, fits (খিঁচুনি, khichuni), heavy bleeding or bleeding that won't stop (রক্ত থামছে না, rokto thamche na), choking and drowning. When the family's words hold one, the Help page always shows a red "this can mean a life is at risk, call 999" note that quotes their words, even when the AI says "Not sure", calls it routine or isn't answering, and the gentle "not an emergency" notes stay hidden. A plain "not"/"no"/"না" next to the word, or after one short verb, turns it off ("not unconscious", "অজ্ঞান হয়নি", "khichuni hocche na"); phrases with their own "not" ("not breathing", "শ্বাস নিচ্ছে না", "rokto thamche na") never are. It runs in the browser on the typed words, so it works at once and without this service, and the keyword fallback also calls these words an emergency. It doesn't make a case red; the danger questions still do. The list is in `web/src/lib/danger-words.ts`, with tests in `web/tests/danger-words.test.ts`: none of the 288 routine or general examples here sets it off.
- The family always confirms or overrides the type, and the danger-sign questions, not the AI, decide whether a case is red.

**Reasons:** for the type it picked, each feature's weight for that type, minus its average weight across all types, is multiplied by how strongly the feature appears in the text. These scores are added up per word; letter pieces are shared among the words they belong to. The 3 strongest words that aren't filler (for example "the", "আর" or "ar") are returned, and the app highlights them in the family's own text.

## Bed forecast

**Synthetic history.** No Bangladeshi hospital publishes minute-by-minute bed records yet, so `obhoy_ai/beds.py` generates 40,000 made-up cases. Its simulated world has more going on than Obhoy's own estimate (the Poisson rule in `web/src/lib/score.ts`):
- more arrivals in the evening and fewer at night
- discharges freeing beds, mostly in the daytime
- updates whose real age is unknown
- some admissions that were never recorded

Scored on 8,000 held-out synthetic cases:

| | AUC (higher is better) | Brier score (lower is better) |
|---|---|---|
| AI forecast | **0.922** | **0.110** |
| Obhoy's estimate | 0.908 | 0.124 |

Being right on synthetic data shows the model can learn those effects. It doesn't show how well it would do on real wards: that needs real bed records.

## District forecast

**Synthetic history:** three years of made-up daily counts for 7 districts, with:
- a weekly pattern (quieter Fridays)
- a dengue season peaking in early September
- slow drifts in level
- day-to-day randomness

The model is a log-linear Poisson regression on:
- the log of the last 7-, 14- and 28-day averages
- the day of the week
- the time of year

Because it uses only recent levels, it works for any district. Its weights can be read: it learned a **−17% Friday effect**, close to the −15% put into the simulation.

Scored on the last synthetic year (17,689 forecasts):

| | Mean absolute error | Poisson deviance (lower is better) |
|---|---|---|
| AI forecast | **1.040** | **1.137** |
| Obhoy's estimate (14-day average) | 1.043 | 1.177 |

The gain is modest because day-to-day randomness dominates counts this small. Expected "no hospital" counts come from each district's recent unplaced share, lightly smoothed, so a district with no hospital on Obhoy stays near 100%.

## Licences and outside tools

- scikit-learn (BSD-3), NumPy (BSD-3), joblib (BSD-3), FastAPI (MIT), Uvicorn (BSD-3), Pydantic (MIT), pytest (MIT), HTTPX (BSD-3).
- No pretrained models, so no model licences apply.
- BanglaBERT is not used, because its licence is non-commercial.
- No outside datasets are used yet. The Bangla Healthcare Severity Dataset and others in the build plan still need their licences checked before use.
- The training examples and the synthetic generators were written with Claude (an AI tool) on 15 December 2026. See the root README.
