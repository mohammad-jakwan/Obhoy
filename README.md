# Obhoy (অভয়) v2

**The right hospital, the first time.**

Obhoy matches an emergency patient in Bangladesh to the first hospital that can actually treat them. It checks for the right unit with a free bed, the specialist on duty, working equipment and blood, before the family sets off. It is one web app with three parts, all on one database:

| Product | For | Address |
|---|---|---|
| **Obhoy Help** | Families: পরিবারের জন্য জরুরি সাহায্য | `/en` (Bangla: `/bn`), live status at `/[lang]/status/[id]` |
| **Obhoy Triage** | Hospital emergency desks: হাসপাতালের জরুরি বিভাগের জন্য | `/[lang]/triage` |
| **Obhoy Radar** | Health officials: স্বাস্থ্য কর্মকর্তাদের জন্য | `/[lang]/radar` |

Plus a privacy page at `/[lang]/privacy`, the simulated ambulance, Obhoy's own AI service (`ai/`) and an offline mode. `/` opens Obhoy Help in English; Bangla is at `/bn`.

Team ROsquared (Mohammad Jakwan and Mst. Homaira Zaman Roshni, Brac University) for Aethermind 2026, category 2.2 Medical and Healthcare. Lead SDG target 3.8; supporting 11.2, 3.1 and 3.6.

> **All demo data is fictional.** Every hospital, doctor, ambulance, driver, price and past emergency is made up, and every screen says so. Every phone number in the demo data is in the 0100 range, which no Bangladeshi operator uses.

## Run it in one command (offline, no accounts, no internet)

Needs Node.js 20.9 or newer. Windows steps are in [`HOW-TO-RUN.txt`](HOW-TO-RUN.txt).

```bash
cd web
npm install
npm run offline              # Obhoy on http://localhost:3000
npm run offline -- --ai      # also start the AI service (after setting up ai/, see ai/README.md)
```

Offline mode does the following:
- Starts Postgres inside Node (PGlite).
- Applies the same migrations and seed as Supabase, and runs the 33 database checks.
- Opens a local stand-in for the two Supabase endpoints the app uses.
- Builds the app once, then starts it.
- Prints the sign-in emails. The password for every demo account is `obhoy-demo`.

Hospitals get 20 seconds to answer instead of 3 minutes (demo mode). Flags:
- `--keep` keeps the data between runs.
- `--lan` lets phones on the same Wi-Fi open it.
- `--port 3001` runs it on another port.

## How it works

1. **Report (Obhoy Help).** A case that isn't red takes 3 taps plus the phone number:
   1. Tap the type tile.
   2. The danger-sign questions open right under it. Tap "None of these".
   3. Tap "Ask hospitals".

   The area is pre-filled with a link to change it, and the phone number is remembered on the phone. The family can type or speak in Bangla, English or Banglish on either page: a small EN / বাং switch beside the mic picks the language the browser listens in (Bangla by default, since Bangla voice typing also writes common English words like বিপি or প্রেশার), and a browser with no voice input, such as Firefox, says to type instead; Obhoy's AI suggests the type, says how sure it is and which words led to it, and estimates the urgency. A danger-word safety net always shows a call-999 warning for words like unconscious, অজ্ঞান, oggan, not breathing or khichuni, whatever the AI says (see [`ai/README.md`](ai/README.md)). The family always decides.
2. **Danger signs.** Each type has its own questions, marked on screen as drafts awaiting doctor review. Any "yes" makes the case red, and the nearest free ambulance within 40 km is sent at once. When a bleeding question is "yes", Obhoy asks for the blood group; "Don't know" means O−.
3. **Medical check.** A hospital needs every listed specialist on duty, every listed piece of equipment working, and a free bed in at least one listed unit (the first is preferred):

   | Type | Specialists | Equipment | Units |
   |---|---|---|---|
   | maternal | obstetrician, anaesthetist | operating theatre | maternity, emergency |
   | injury | surgeon, anaesthetist | operating theatre, X-ray | emergency, icu |
   | child | paediatrician | none | picu, nicu, emergency |
   | heart | cardiologist | none | ccu, icu, emergency |
   | stroke | neurologist | CT scan | icu, hdu, emergency |
   | burns | burn surgeon | none | burn, icu |
   | dengue | medicine | none | dengue, hdu, emergency |
   | other | emergency physician | none | emergency |

   When the patient is bleeding, it also needs a working blood bank with at least one bag the patient can receive.
4. **Suitability Score.** S = 0.5 × (1 − t / t_max) + 0.3 × p_free + 0.2 × (1 − ER load).
   - t is the travel time: straight-line km × 1.35 ÷ 15 km/h.
   - t_max is the slowest hospital within 40 km, and at least 10 minutes.
   - p_free is the chance a bed is still free on arrival. It comes from the AI forecast, or from Obhoy's own estimate when the AI isn't answering. Each hospital on screen says which.
   - Cost is shown but never used to rank.
5. **Rounds.** The best 3 are asked at once, for up to 3 rounds. Each round has 180 seconds (20 in demo mode), and a redirect or a time-out moves on. The first hospital to accept wins and the others are withdrawn. Accepting holds a bed for 30 minutes; "Patient arrived" closes the case.
6. **When it can't place the patient:**
   - **No full match:** the 3 closest are asked anyway, each labelled with what it lacks, on Obhoy Help and on Obhoy Triage. The family also sees 999 and the nearest emergency room.
   - **Skipped hospitals:** the family sees up to 3 nearer hospitals that failed the check, and why.
   - **No hospital within 40 km** (Shariatpur and Agrabad in the demo): 999 and the nearest emergency room, and the case is logged for Radar.
7. **Ambulance.** The ambulance's movement is simulated: there is no driver app yet. It stays busy for the trip plus 45 minutes.
8. **Obhoy Triage.** There is one sign-in per hospital. The desk shows:
   - incoming requests with the danger answers, the blood group (and how many compatible bags the hospital has), what the hospital lacks, the AI's reading and the family's number
   - Accept (with the doctor's name) or Redirect (with a reason)
   - the bed-hold countdown and "Patient arrived"
   - a form for beds per unit, specialists on duty, working equipment, blood stock, prices and ER load
9. **Obhoy Radar** shows:
   - a district map with circles
   - totals and shortfalls
   - which emergency types each district can treat right now
   - the emergencies no hospital could take
   - the AI's 7-day district forecast
   - the demo-mode switch

## What's in the repo

| Folder | What |
|---|---|
| `supabase/migrations/` | Postgres tables, with row-level security on every table and no policies, so the browser's keys can read nothing. All reads and writes go through `api_*` SQL functions that only the server's service role may call. |
| `supabase/seed.sql` | The fictional demo data: 10 hospitals in Dhaka, Narayanganj and Gazipur, 8 ambulances, 10 areas and 30 days of past emergencies. |
| `supabase/tests/obhoy_checks.sql` | 33 database checks that roll themselves back. |
| `web/` | Next.js (App Router), TypeScript and plain CSS. English and Bangla text lists are in `web/messages/`. |
| `ai/` | Obhoy's own AI: a FastAPI service with models trained here with scikit-learn. See [`ai/README.md`](ai/README.md). |
| `e2e/` | Browser tests (Playwright, Python) that play the whole demo story at phone and desktop size, in English and Bangla. |
| `.github/workflows/checks.yml` | Runs the database, unit, type, lint, build and AI checks on GitHub Actions after a push. It hasn't run yet, because nothing has been pushed. |

**Live updates.** After each change, the server sends an empty "changed" message on Supabase Realtime broadcast; screens that hear it fetch fresh data through the server. The messages carry no data. Screens also poll, so offline mode (which has no realtime) and missed messages still work. Timers (round time-outs, bed holds) move forward whenever anyone looks, so no background worker is needed; `/api/cron/tick` exists for a scheduler too.

**Maps.** Leaflet with OpenStreetMap tiles. Without internet the map keeps working on a plain background and says so.

## Run it online (Supabase and Vercel)

[DEPLOY.md](DEPLOY.md) has the steps, for Windows. In short:

1. Create a Supabase project in Asia-Pacific (ours is in Tokyo; `web/vercel.json` runs the website there too). Run `npm run sql:bundle` in `web/` and paste the file it writes, `supabase/deploy/obhoy-setup.sql`, into the SQL Editor. It holds every migration and the demo data. Optionally run `supabase/tests/obhoy_checks.sql` there as well.
2. Run `node scripts/create-accounts.mjs` with `SUPABASE_URL` and `SUPABASE_SECRET_KEY` set. It creates the Triage and Radar sign-ins and prints random passwords once.
3. In `ai/`, run `vercel link`, then `vercel deploy --prod`. Vercel runs the AI service as a Python function, training the models while it builds (`ai/pyproject.toml`). For a container host instead, use `ai/Dockerfile`.
4. In `web/`, run `vercel link`. Add `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `OBHOY_SESSION_SECRET` and `OBHOY_AI_URL` in the Vercel dashboard, then run `vercel deploy --prod`.

Both kinds of Supabase key work: the newer opaque keys (`sb_secret_…`, `sb_publishable_…`), which go on the `apikey` header only, and the older JWT keys (`service_role`, `anon`).

## Checks

```bash
cd web
npm test            # 68 unit tests (Vitest), incl. the demo story on the real seed
npm run db:check    # 33 database checks (PGlite)
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run build       # production build

cd ../ai && pytest  # 20 AI service checks

# browser tests (21), with `npm run offline -- --ai` running on fresh data:
cd ../e2e && pytest
```

## Privacy

- Obhoy never asks for the patient's name.
- The family's phone number reaches only the hospitals asked, on their signed-in Obhoy Triage, while the request is open or accepted. It is wiped 30 days after the emergency.
- Radar sees counts, never numbers.
- A one-line consent shows before sending, and there is a privacy page.
- The family's typed words are classified and not stored; only the AI's answer and its reason words are kept.

## How this was built

- **Who wrote the code.** This version of Obhoy (v2) was written by **Claude**, an AI model made by Anthropic, used through claude.ai. It wrote it on **15 December 2026, from about 3:30 AM**, from a brief by the team. Claude wrote the code, tests, database, Bangla and English text, AI training examples, synthetic data generators and documentation.
- **What the team decided.** The team (Rohan) wrote the brief: the product, the rules, the medical-check table, the score, the screens and the constraints. Their earlier planning documents fixed the product design.
- **v1.** v2 was written from scratch and doesn't reuse v1's code. It reuses only the brand: the Anek fonts and the colours of the Round 1 mockup.
- **Commits.** Commits are under Mohammad Jakwan's name, with their real times, as the team member responsible for this version. The history shows exactly when each part was written.
- **The AI is Obhoy's own.** The emergency classifier, the bed forecast and the district forecast are trained in this repo with scikit-learn on CPU. The app never sends anything to an outside AI service; Claude was used to write code, not inside the product.
- **AI-written content.**
  - The 959 classifier examples in `ai/data/examples/` were written by Claude (819 on 15 December 2026, and 140 everyday complaints on 16 December 2026) and are marked as awaiting doctor review.
  - The classifier also trains on two real Bangla datasets by other people (CC BY 4.0, credited in `ai/README.md`). Claude wrote the code that imports them and the rules that give the everyday complaints an Obhoy type (16 December 2026).
  - The danger-sign questions were drafted with AI help from the WHO/ICRC/MSF Interagency Integrated Triage Tool, WHO child danger signs, BE-FAST and WHO dengue warning signs. They are shown as drafts until the team's doctors check them.
  - The danger-word list in `web/src/lib/danger-words.ts` (16 December 2026) was written by Claude, and its Bangla and Banglish spellings and the Bangla warning await a native speaker's and the team's doctors' check.
  - The bed and district models train on synthetic (made-up) history.

### AI tools, outside services, tools and data (rule 7.2)

| What | Used for | Licence or terms |
|---|---|---|
| Claude (Anthropic) | Writing this code, its tests, the demo data, the AI-written training examples and the text | Anthropic's terms; not part of the running product |
| Browser speech recognition (Web Speech API; in Chrome, Google's speech service) | Optional voice input for families, in Bangla (bn-BD) or English (en-US). It can't tell the two apart by itself, so the family picks. Audio goes to the browser maker; typing always works. | Browser or Google terms |
| OpenStreetMap tiles | Map background (© OpenStreetMap contributors) | ODbL data; OSM tile usage policy |
| Supabase (Postgres, Auth, Realtime) | Online database, staff sign-in and live updates | Supabase terms; supabase-js MIT |
| Vercel (and its command-line tool) | Hosting the website and the AI service | Vercel terms; Vercel CLI Apache-2.0 |
| Docker image `python:3.12-slim` (optional) | `ai/Dockerfile`, for hosts that run containers | Python and Debian licences |
| Next.js 16, React 19 | Web app | MIT |
| TypeScript | Language | Apache-2.0 |
| PGlite (ElectricSQL) | Postgres inside Node for offline mode and tests | Apache-2.0 |
| Leaflet | Maps | BSD-2-Clause |
| Anek Bangla, Anek Latin | Fonts | SIL Open Font License |
| ESLint, eslint-config-next, Vitest | Lint and unit tests | MIT |
| scikit-learn, NumPy, joblib | AI models | BSD-3-Clause |
| FastAPI, Pydantic / Uvicorn, HTTPX | AI service | MIT / BSD-3-Clause |
| pytest, Playwright for Python, Google Chrome | Tests | MIT, Apache-2.0, Chrome terms |
| Datasets | None from outside. All data is fictional demo data, AI-written examples or synthetic history. | n/a |

BanglaBERT is not used because its licence is non-commercial.

## Licence

MIT. See [LICENSE](LICENSE).
