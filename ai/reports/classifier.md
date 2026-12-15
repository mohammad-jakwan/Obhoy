# Classifier results on the held-out test set

Trained on 747 AI-written examples; tested on 192 held-out AI-written examples
(about 20% of every type in every language, never seen in training). Real descriptions from people are still needed.

- Type accuracy: **80.2%** (Bangla 78.1%, English 81.2%, Banglish 81.2%)
- Urgency accuracy: **72.9%**
- True emergencies the model called routine or general: **0**

## Type confusion matrix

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

## Urgency confusion matrix

| true \ predicted | emergency | urgent | routine | general |
|---|---|---|---|---|
| **emergency** | 70 | 7 | 0 | 0 |
| **urgent** | 25 | 27 | 0 | 0 |
| **routine** | 3 | 11 | 27 | 0 |
| **general** | 1 | 2 | 3 | 16 |
