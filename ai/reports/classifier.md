# Classifier results on the held-out test set

Trained on 651 AI-written examples; tested on 168 held-out AI-written examples
(about 20% of every type in every language, never seen in training). Real descriptions from people are still needed.

- Type accuracy: **80.4%** (Bangla 75.0%, English 91.1%, Banglish 75.0%)
- Urgency accuracy: **72.6%**
- True emergencies the model called routine or general: **0**

## Type confusion matrix

| true \ predicted | maternal | injury | child | heart | stroke | burns | dengue | other |
|---|---|---|---|---|---|---|---|---|
| **maternal** | 16 | 1 | 1 | 0 | 1 | 0 | 0 | 2 |
| **injury** | 1 | 19 | 0 | 0 | 0 | 0 | 0 | 1 |
| **child** | 0 | 1 | 16 | 0 | 0 | 1 | 0 | 3 |
| **heart** | 0 | 0 | 1 | 18 | 1 | 0 | 0 | 1 |
| **stroke** | 0 | 1 | 0 | 1 | 19 | 0 | 0 | 0 |
| **burns** | 0 | 1 | 1 | 0 | 0 | 19 | 0 | 0 |
| **dengue** | 0 | 0 | 1 | 0 | 0 | 1 | 18 | 1 |
| **other** | 0 | 2 | 3 | 3 | 0 | 2 | 1 | 10 |

## Urgency confusion matrix

| true \ predicted | emergency | urgent | routine | general |
|---|---|---|---|---|
| **emergency** | 64 | 16 | 0 | 0 |
| **urgent** | 17 | 27 | 5 | 0 |
| **routine** | 1 | 5 | 8 | 0 |
| **general** | 1 | 0 | 1 | 23 |
