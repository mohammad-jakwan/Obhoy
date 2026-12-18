# AI chain test report (19 Dec 2026)

What the family's words get from Obhoy's AI chain (backend/src/ai) and danger-word
safety net (backend/src/lib/dangerWords.ts), run once on 19 Dec 2026 with the keys
then in backend/.env.

## Data

- **200 held-out rows** of the Bangla Healthcare Severity Dataset, version 1.0 (2026),
  by **Pulock Deb Roy, Mst. Chameli Begum, Dolour Husain Sagor and Badar Hossain**,
  Mendeley Data, https://data.mendeley.com/datasets/37z8kgx79m/1, licence CC BY 4.0.
  The rows come from the test set that v2's word model never trained on (v2's
  grouped split, seed 42: 1,056 rows), sampled by label (seed 2026): 54 Emergency,
  55 Urgent, 48 Routine, 43 General Query. Mapped Emergency → Critical,
  Urgent → Serious, Routine and General Query → Stable.
- **The 15 made-up phrases** from the 17 Dec model comparison (5 English, 5 Banglish, 5 Bangla).
- **26 danger phrases** (expected Critical) and **7 must-not phrases**
  (matha betha, jor 2 din, pet betha, kashi, haat kete gese ektu,
  sap dekhechi kamray ni, kal oggan hoyechilo ekhon thik).

Two levels are scored:

- **Chain's reading**: a danger word is Critical; else the model's own urgency
  (emergency → Critical, urgent → Serious, routine or general → Stable; not sure → Serious).
- **Level the app shows** a family who typed only these words and answered "No" to
  every danger question. The AI alone never makes a case red, so here an AI
  "emergency" is Serious; "other" or an unsure AI is never below Serious.

## Results

| | Chain's reading | Level the app shows |
|---|---|---|
| Held-out sample, right level | **162 of 200 (81.0%)** | 84 of 200 (42.0%) |
| Emergencies marked Stable | **0 of 54** | **0 of 54** |
| Stable cases marked Critical | 0 of 91 | 0 of 91 |
| 15 earlier phrases, right level | 14 of 15 | 12 of 15 |
| Danger phrases called Critical | 26 of 26 | 26 of 26 |
| Must-not phrases that fired the danger net | 0 of 7 | 0 of 7 |

Held-out sample, chain's reading (rows: dataset label, columns: what the chain gave):

| true \ given | Critical | Serious | Stable |
|---|---|---|---|
| **Critical** | 49 | 5 | 0 |
| **Serious** | 15 | 27 | 13 |
| **Stable** | 0 | 5 | 86 |

Why the app's own level scores lower: 83 of the 91 Stable rows are everyday
complaints the AI typed "other", and "other" is never below Serious; and 26 of
the 54 emergencies have no danger word, so the AI's "emergency" shows as Serious.
None of the misses is in the dangerous direction.

## Providers and time

Every answer came from Groq: openai/gpt-oss-120b 90, gpt-oss-20b 80,
qwen/qwen3.8-27b 73 (a 429 moves to the next model), plus 5 from Obhoy's word
model after Groq failed (4 bad JSON, 1 HTTP 400). Cerebras had no key and was
skipped. Average time 0.74 s, median 0.68 s, slowest 1.58 s.

## The 10 worst misses (held-out sample)

| # | dataset label | chain said | app shows | AI (type, urgency) | text |
|---|---|---|---|---|---|
| 1 | emergency (Critical) | Serious | Serious | other, urgent (groq) | রোগীর পাইলসের সমস্যা থেকে হুট করে মলদ্বার দিয়ে ফিনকি দিয়ে তাজা রক্ত পড়ছে। |
| 2 | urgent (Serious) | Stable | Serious | other, routine (groq) | জ্বর যাচ্ছে না, এটা কি স্বাভাবিক |
| 3 | urgent (Serious) | Stable | Stable | injury, routine (groq) | পায়ের নখের কোণ পেকে গিয়ে খুব ব্যথা এবং সেখান থেকে রক্ত বের হচ্ছে। |
| 4 | urgent (Serious) | Stable | Serious | other, routine (groq) | ডাক্তার, জ্বর যাচ্ছে না, দয়া করে বলবেন |
| 5 | urgent (Serious) | Stable | Serious | other, routine (groq) | আমার হাতের ও পায়ের তলার চামড়া শুষ্ক ও মোটা হয়ে ফেটে যাচ্ছে। যখনই হাত-পা সোজা করি, ভেতর থেকে রক্ত আসে। |
| 6 | urgent (Serious) | Stable | Serious | other, routine (groq) | মলত্যাগের সময় ভেতরে প্রচণ্ড চাপ লাগে আর মনে হয় পায়ুপথ আটকে গেছে। |
| 7 | emergency (Critical) | Serious | Serious | other, urgent (groq) | ঘুমের মধ্যে কানের ভেতর বড় পোকা ঢুকে কামড়াচ্ছে। ব্যথায় ছটফট করছি এবং কান দিয়ে রক্ত বেরোচ্ছে। |
| 8 | urgent (Serious) | Stable | Serious | other, routine (groq) | গত কয়েকদিন ধরে একা থাকলে খুব ভয় লাগে আর মনে হয় কেউ আমার ওপর নজর রাখছে। |
| 9 | urgent (Serious) | Stable | Serious | other, routine (groq) | অনেক চিন্তায় আছি, জ্বর যাচ্ছে না |
| 10 | urgent (Serious) | Stable | Serious | other, routine (groq) | বগলের নিচে লসিকা গ্রন্থি বা গ্ল্যান্ড ফুলে মটরদানার মতো বড় হয়ে আছে। |

Miss 1 shows a gap in the danger list: it has "ফিনকি দিয়ে রক্ত", and here a word
sits between ("ফিনকি দিয়ে তাজা রক্ত").
