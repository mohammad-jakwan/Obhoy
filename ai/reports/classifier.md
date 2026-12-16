# Classifier results on the held-out test set

Trained on 762 AI-written examples plus 4069 real Bangla health messages (urgency only)
and 483 real Bangla complaints (type only). Three held-out test sets, never seen in training.

## Real Bangla health messages (1056 held out from the Bangla Healthcare Severity Dataset)

- Urgency accuracy: **88.0%**
- True emergencies the model called routine or general: **1 of 285**

| true \ predicted | emergency | urgent | routine | general |
|---|---|---|---|---|
| **emergency** | 268 | 16 | 0 | 1 |
| **urgent** | 45 | 224 | 19 | 2 |
| **routine** | 3 | 16 | 230 | 3 |
| **general** | 2 | 19 | 1 | 207 |

## Real everyday Bangla complaints (121 held out from the Bengali Medical Dataset)

- Type accuracy: **99.2%** (most are "other", so always answering "other" would already score high)
- Called an emergency: **13 of 121**

## AI-written examples (197 held out, about 20% of every type in every language)

- Type accuracy: **82.7%** (Bangla 81.8%, English 80.0%, Banglish 86.4%)
- Urgency accuracy: **73.1%**
- True emergencies the model called routine or general: **0**

### Type confusion matrix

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

### Urgency confusion matrix

| true \ predicted | emergency | urgent | routine | general |
|---|---|---|---|---|
| **emergency** | 70 | 7 | 0 | 0 |
| **urgent** | 21 | 27 | 4 | 0 |
| **routine** | 6 | 10 | 28 | 2 |
| **general** | 2 | 0 | 1 | 19 |
