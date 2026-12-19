# AI chain test report (19 Dec 2026)

What the family's words get from Obhoy's AI chain (backend/src/ai) and danger-word
safety net (backend/src/lib/dangerWords.ts), with the keys then in backend/.env.
Run 1 went through the whole chain; the rules then changed (see "Second run"),
and the results below re-score run 1's own AI answers with the new rules, so the
two are compared on the same answers. A live second run is reported after them.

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
  "emergency" or "urgent" is Serious. Words no AI could read, or an unsure AI,
  are never below Serious. A sure "routine" stays Stable, also when the type is "other".

## Results (run 1's AI answers, current rules)

| | Chain's reading | Level the app shows |
|---|---|---|
| Held-out sample, right level | **163 of 200 (81.5%)** | **156 of 200 (78.0%)** |
| Emergencies marked Stable | **0 of 54** | **0 of 54** |
| Stable cases marked Critical | 0 of 91 | 0 of 91 |
| 15 earlier phrases, right level | 14 of 15 | 14 of 15 |
| Danger phrases called Critical | 26 of 26 | 26 of 26 |
| Must-not phrases that fired the danger net | 0 of 7 | 0 of 7 |

Held-out sample (rows: dataset label, columns: what was given):

| true \ given | Chain: Critical | Serious | Stable | App: Critical | Serious | Stable |
|---|---|---|---|---|---|---|
| **Critical** | 50 | 4 | 0 | 30 | 24 | 0 |
| **Serious** | 15 | 27 | 13 | 1 | 41 | 13 |
| **Stable** | 0 | 5 | 86 | 0 | 6 | 85 |

Under the first rules the app level was 84 of 200 (42.0%): "other" was never
below Serious, and 83 of the 91 Stable rows are everyday complaints the AI typed
"other". Raising "other" only when the AI is unsure or fails moves those back to
Stable. The price: **13 of the 55 Urgent rows now show Stable** (the AI was sure
they were routine; under the first rules 11 of them showed Serious). None of the 54
emergencies is Stable either way. 24 of the 54 emergencies have no danger word,
so the AI's "emergency" shows as Serious: the AI alone never makes red.

## Second run (live, after the changes)

The chain was run again on the same 248 phrases after the changes. Groq's free
tier ran out of requests part-way (48 answers of HTTP 429), so Obhoy's word model
answered 199 of them, Groq 49 (qwen 25, gpt-oss-20b 14, gpt-oss-120b 10).
The word model was trained on other rows of the same dataset, so its 94% here
says little about real families' words; the safety numbers are what matter:

| | Chain's reading | Level the app shows |
|---|---|---|
| Held-out sample, right level | 188 of 200 (94.0%) | 162 of 200 (81.0%) |
| Emergencies marked Stable | **0 of 54** | **0 of 54** |
| Stable cases marked Critical | 0 of 91 | 0 of 91 |
| 15 earlier phrases, right level | 13 of 15 | 13 of 15 |
| Danger phrases called Critical | 26 of 26 | 26 of 26 |
| Must-not phrases that fired the danger net | 0 of 7 | 0 of 7 |

Average time 0.37 s, median 0.26 s, slowest 1.42 s (the word model is quicker than Groq).

## Providers and time (run 1)

Every answer came from Groq: openai/gpt-oss-120b 90, gpt-oss-20b 80,
qwen/qwen3.8-27b 73 (a 429 moves to the next model), plus 5 from Obhoy's word
model after Groq failed (4 bad JSON, 1 HTTP 400). Cerebras had no key and was
skipped. Average time 0.74 s, median 0.68 s, slowest 1.58 s.

## The 10 worst misses (held-out sample, run 1's AI answers, current rules)

| # | dataset label | chain said | app shows | AI (type, urgency) | text |
|---|---|---|---|---|---|
| 1 | urgent (Serious) | Stable | Stable | other, routine (groq) | জ্বর যাচ্ছে না, এটা কি স্বাভাবিক |
| 2 | urgent (Serious) | Stable | Stable | injury, routine (groq) | পায়ের নখের কোণ পেকে গিয়ে খুব ব্যথা এবং সেখান থেকে রক্ত বের হচ্ছে। |
| 3 | urgent (Serious) | Stable | Stable | other, routine (groq) | ডাক্তার, জ্বর যাচ্ছে না, দয়া করে বলবেন |
| 4 | urgent (Serious) | Stable | Stable | other, routine (groq) | আমার হাতের ও পায়ের তলার চামড়া শুষ্ক ও মোটা হয়ে ফেটে যাচ্ছে। যখনই হাত-পা সোজা করি, ভেতর থেকে রক্ত আসে। |
| 5 | urgent (Serious) | Stable | Stable | other, routine (groq) | মলত্যাগের সময় ভেতরে প্রচণ্ড চাপ লাগে আর মনে হয় পায়ুপথ আটকে গেছে। |
| 6 | emergency (Critical) | Serious | Serious | other, urgent (groq) | ঘুমের মধ্যে কানের ভেতর বড় পোকা ঢুকে কামড়াচ্ছে। ব্যথায় ছটফট করছি এবং কান দিয়ে রক্ত বেরোচ্ছে। |
| 7 | urgent (Serious) | Stable | Stable | other, routine (groq) | গত কয়েকদিন ধরে একা থাকলে খুব ভয় লাগে আর মনে হয় কেউ আমার ওপর নজর রাখছে। |
| 8 | urgent (Serious) | Stable | Stable | other, routine (groq) | অনেক চিন্তায় আছি, জ্বর যাচ্ছে না |
| 9 | urgent (Serious) | Stable | Stable | other, routine (groq) | বগলের নিচে লসিকা গ্রন্থি বা গ্ল্যান্ড ফুলে মটরদানার মতো বড় হয়ে আছে। |
| 10 | urgent (Serious) | Stable | Stable | other, routine (groq) | পাকস্থলী বা নাভির ওপরের অংশে সবসময় একটা কামড়ানি থাকে যা কোনোভাবেই সারছে না। |

Run 1's worst miss, "রোগীর পাইলসের সমস্যা থেকে হুট করে মলদ্বার দিয়ে ফিনকি দিয়ে তাজা
রক্ত পড়ছে" (an emergency the chain called Serious), is now Critical: "ফিনকি দিয়ে"
counts on its own. Its spoken form "ফিনকি দিয়া" was added after seeing another
emergency row in this sample ("…হঠাৎ ফিনকি দিয়া রক্ত বাইর হওয়া শুরু করছে…"),
so that row is no longer a blind test.
