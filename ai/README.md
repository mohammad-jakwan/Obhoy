# Obhoy AI service

Obhoy's own AI. It's a small Python FastAPI service with three models that this repo trains itself, on a CPU, with scikit-learn. **Nothing here calls an outside AI API**, and no outside model is downloaded. The web app asks this service and waits at most 2 seconds. If the service is off, slow or answers wrongly, the web app uses its own estimate and says on screen which one it used.

| Part | What it answers | Model | Trained on |
|---|---|---|---|
| Classifier | Emergency type (8), urgency (4), how sure, and the words that led to it | TF-IDF (whole words + 2–4 letter pieces) → two logistic regressions | **Real Bangla health messages and complaints from two CC BY 4.0 datasets, plus AI-written examples awaiting doctor review** |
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

**Data:** three sources.

- **Real Bangla health messages** (`data/outside/bangla-healthcare-severity.tsv`): 5,215 Bangla messages people posted on Facebook and YouTube, each labelled by the dataset's authors as Emergency, Urgent, Routine or General Query. They have no type, so they train the urgency model only. 90 rows that hold only an opening and an ending and no complaint ("ডাক্তার, এটা কি স্বাভাবিক") are left out, because all were labelled General Query and taught the model that "is this normal?" means a general question even after a real complaint.
- **Real everyday Bangla complaints** (`data/outside/bengali-medical-complaints.tsv`): 604 complaints like "আমার তিন দিন যাবত অনেক মাথা ব্যথা", each labelled with the specialist a patient should see. They have no urgency, so they train the type model only. Their Obhoy type is set by fixed rules in `tools/import_outside_data.py`: chest pain seen by a cardiologist is "heart", a pregnancy is "maternal", a baby is "child", a broken arm or leg is "injury", and the rest (559) is "other". 5 rows about sudden weakness of an arm or leg, which could be a stroke or an injury, are left out.
- **AI-written examples** (`data/examples/<type>.txt`): 959 examples in Bangla, English and Banglish, each labelled with an urgency: about 102 per type, 120 everyday complaints in `other.txt` and 20 about catching a cold in `other-colds.txt`. **All of them were written by AI (Claude), 819 on 15 December 2026 and 140 on 16 December 2026, and are awaiting review by the team's doctors.** None are real patients. They are the only English and Banglish data. The cold lines are there because the real data mostly uses ঠান্ডা for cold hands and feet, a shock sign, so "ঠান্ডা লেগেছে" (I caught a cold) came back as an emergency.

`tools/import_outside_data.py` turns the downloaded spreadsheets into the two `.tsv` files; the service only reads the `.tsv` files.

**Held-out tests:** three, all with a fixed seed and never seen in training.

- From the real messages: 20% of every urgency label, 1,056 messages. Many messages in this dataset are one complaint with different openings and endings ("ডাক্তার, ...", "..., সাহায্য দরকার"), so all versions of a complaint go to the same side. 4,069 train.
- From the real complaints: 20% of every type, 121 complaints, kept together the same way. 483 train.
- From the AI-written examples: 20% of every type in every language, 197 examples (the same 192 as before 16 December plus 5 from the cold lines). 762 train.

The model that's served is then retrained on everything.

**Results, before and after the real data (16 December 2026).** Same test sets for both.

| Test | Before (AI-written data only) | Now |
|---|---|---|
| Real Bangla messages: urgency right | 45.1% | **88.0%** |
| Real Bangla messages: true emergencies called routine or general | 8 of 285 | **1 of 285** |
| Real everyday complaints: type right | 70.2% | **99.2%** |
| Real everyday complaints: called an emergency | 87 of 121 | **13 of 121** |
| AI-written examples: type right | 80.2% | **82.3%** |
| AI-written examples: urgency right | 72.9% | **72.9%** |
| AI-written examples: true emergencies called routine or general | 0 of 77 | **0 of 77** |

The AI-written rows use the original 192 test examples for both. With the 5 cold lines added to that test set (197), the new model scores 82.7% type (Bangla 81.8%, English 80.0%, Banglish 86.4%) and 73.1% urgency.

- The one real emergency still called general is "হাত-পা অবশ লাগছে, কি করা উচিত" (my arms and legs are numb, what should I do). The question at the end pulls it towards a general question. The model before missed it too, along with 7 others.
- Most real complaints are "other", so always answering "other" would already score 92.6% there. The real gain is that 87 of 121 everyday complaints were called emergencies before and 13 are now.
- Urgency leans towards safety: a description is called an emergency when the model gives emergency at least a 30% chance, and never routine or general when emergency and urgent together reach 45%. These limits and the model settings were checked again by 5-fold cross-validation on the training part; changing them didn't help.
- Before the 120 everyday complaints were added (16 December), everyday words were called emergencies: "im having a headache" came back as stroke, "cough and cold" as a sick child emergency.

Type confusion matrix on the 197 AI-written test examples (rows are the true type, columns the predicted type):

| true \ predicted | maternal | injury | child | heart | stroke | burns | dengue | other |
|---|---|---|---|---|---|---|---|---|
| **maternal** | 19 | 0 | 1 | 0 | 0 | 0 | 0 | 1 |
| **injury** | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 6 |
| **child** | 0 | 1 | 15 | 0 | 0 | 0 | 0 | 5 |
| **heart** | 0 | 0 | 0 | 18 | 1 | 0 | 0 | 2 |
| **stroke** | 0 | 0 | 0 | 0 | 17 | 0 | 0 | 4 |
| **burns** | 0 | 0 | 1 | 0 | 0 | 20 | 0 | 0 |
| **dengue** | 0 | 0 | 1 | 0 | 0 | 0 | 18 | 2 |
| **other** | 2 | 3 | 1 | 1 | 1 | 0 | 0 | 42 |

Urgency confusion matrix on the 197 AI-written test examples:

| true \ predicted | emergency | urgent | routine | general |
|---|---|---|---|---|
| **emergency** | 70 | 7 | 0 | 0 |
| **urgent** | 21 | 27 | 4 | 0 |
| **routine** | 6 | 10 | 28 | 2 |
| **general** | 2 | 0 | 1 | 19 |

The confusion matrix for the 1,056 real Bangla messages is in `reports/classifier.md`.

`python train.py` rewrites these numbers into `reports/classifier.md` and `reports/metrics.json`.

**Limits, said plainly:**
- The urgency model has real Bangla data now, but English and Banglish still have only AI-written examples, so their scores are an upper bound. Real people will word things differently.
- The real messages were labelled by the dataset's authors, not by our doctors. A few labels look odd ("দুই দিন ধরে হাত-পা অবশ লাগছে" is Emergency), and the dataset reuses one complaint with many openings and endings.
- "Other" covers many different situations. Since the everyday complaints went in, some milder injuries, stroke follow-ups and child questions are now called "other".
- **When the app shows the guess:** only at 55% sure or more and at least 20 points ahead of the next type. Otherwise the family sees "Not sure", with no type, urgency or warning. The urgency line also needs the model to give that urgency at least a 50% chance. The "may be life-threatening" note also shows when the type is unclear but the model gives emergency an 80% chance or more.
- **Danger-word safety net.** The model can miss or water down the worst cases, so the website keeps a short fixed list of life-threatening words in English, Bangla and Banglish, with common spellings: unconscious or fainted (অজ্ঞান, oggan, ogyan, behush), not responding, not breathing or turning blue (শ্বাস নিচ্ছে না, shash nicche na), no pulse, fits (খিঁচুনি, khichuni), heavy bleeding or bleeding that won't stop (রক্ত থামছে না, rokto thamche na), numbness or one-sided weakness (অবশ, হাত-পা অবশ, obosh, "can't feel my arm"; numb fingers or toes alone don't count), choking and drowning. When the family's words hold one, the Help page always shows a red "this can mean a life is at risk, call 999" note that quotes their words, even when the AI says "Not sure", calls it routine or isn't answering, and the gentle "not an emergency" notes stay hidden. A plain "not"/"no"/"না" next to the word, or after one short verb, turns it off ("not unconscious", "অজ্ঞান হয়নি", "khichuni hocche na"); phrases with their own "not" ("not breathing", "শ্বাস নিচ্ছে না", "rokto thamche na") never are. It runs in the browser on the typed words, so it works at once and without this service, and the keyword fallback also calls these words an emergency. It doesn't make a case red; the danger questions still do. The list is in `web/src/lib/danger-words.ts`, with tests in `web/tests/danger-words.test.ts`: none of the 288 AI-written routine or general examples here sets it off. On the real Bangla severity data it warns on 15 of 2,422 routine or general messages, and with it no real emergency in the held-out set is left without a warning.
- The family always confirms or overrides the type, and the danger-sign questions, not the AI, decide whether a case is red.

**Reasons:** for the type it picked, each feature's weight for that type, minus its average weight across all types, is multiplied by how strongly the feature appears in the text. These scores are added up per word; letter pieces are shared among the words they belong to. The 3 strongest words that aren't filler (for example "the", "আর" or "ar") are returned, and the app shows them on a "Why:" line ("কেন:" in Bangla) under its guess and highlights them in the family's own text. The app drops filler again, keeps at most 3, and hides the line when the AI is "Not sure" (`whyWords` in `web/src/lib/ai-confidence.ts`).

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
- **Bangla Healthcare Severity Dataset**, version 1.0 (2026), by Pulock Deb Roy, Mst. Chameli Begum, Dolour Husain Sagor and Badar Hossain. Mendeley Data, https://data.mendeley.com/datasets/37z8kgx79m/1. Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: repeats and rows with two labels removed, labels shortened, the "Action Needed" column not used, 90 rows with no complaint left out at training.
- **Bengali Medical Dataset for Multi-purpose** (2021), file "Specialist Classification". Mendeley Data, https://data.mendeley.com/datasets/4tt953xwk2/1. Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: patient ID and gender dropped, repeats removed, an Obhoy type added by rule, 5 unclear rows left out.
- Neither dataset is medical advice, and neither was checked by our doctors.
- The AI-written training examples and the synthetic generators were written with Claude (an AI tool) on 15 and 16 December 2026. See the root README.
