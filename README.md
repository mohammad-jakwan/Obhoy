# Obhoy (অভয়)

> **The right hospital, the first time.**

Obhoy is a proposed emergency-care coordination platform for Bangladesh.
It aims to connect patients and their families with the **first hospital
capable of treating their specific emergency**---not simply the nearest
hospital---and help secure hospital acceptance before the patient
arrives.

This repository contains our **Round 1 submission for Aethermind 2026**,
under **Category 2.2: Medical and Healthcare**, aligned with **SDG
Target 3.8**.

-   **Live mockup:** https://mohammad-jakwan.github.io/Obhoy/
-   **Source code:** https://github.com/mohammad-jakwan/Obhoy

### Demo views

Use these URL fragments to open specific screens directly:

-   Family app: `#family-1` to `#family-5`
-   Hospital desk: `#hospital`
-   Health planner: `#planner`

------------------------------------------------------------------------

## Project status

**Current stage: Round 1 static front-end mockup**

Until **11 December 2026, 12:00 PM**, this repository contains only the
static front-end mockup and its documentation, as required by the
competition rules.

  -----------------------------------------------------------------------
  File or directory                   Description
  ----------------------------------- -----------------------------------
  `index.html`                        HTML, CSS and front-end JavaScript
                                      for the interactive demo screens.
                                      The mockup does not send data
                                      anywhere.

  `fonts/`                            Anek Bangla and Anek Latin fonts,
                                      distributed under the SIL Open Font
                                      License. See `fonts/OFL.txt`.

  `README.md`                         Project overview and documentation.

  `LICENSE`                           MIT License for the project code.
  -----------------------------------------------------------------------

**Important:** There is currently no backend, database, API integration
or AI implementation in this repository. All hospitals, doctors, prices,
forecasts and other operational details shown in the mockup are
fictional demonstration data. The interface is a prototype, not a live
medical service.

------------------------------------------------------------------------

## The problem we are addressing

In an emergency, choosing the closest hospital does not necessarily mean
choosing the right hospital. A facility may lack the required
specialist, equipment, blood supply, available bed or emergency-care
unit.

Obhoy is designed to help families identify a suitable hospital based on
the patient's medical needs and the hospital's current capacity, while
coordinating ambulance dispatch and hospital acceptance.

## Core experiences

### 1. Family app

A Bangla-first interface, with an English language option, designed for
use during a medical emergency.

Planned capabilities include:

-   **Describe the emergency:** Users can speak or tap through options
    in Bangla, English or Banglish.
-   **Confirm location:** Users can confirm or adjust their location.
-   **Emergency screening:** Case-specific danger-sign questions are
    informed by the WHO, ICRC and MSF Interagency Integrated Triage Tool
    and relevant WHO guidance. Any identified danger sign marks the case
    as red. The app is not intended to rule out the need for emergency
    care.
-   **Blood information:** Families can select the patient's blood
    group. Connecting with nearby donor groups and blood banks is a
    planned feature.
-   **Ambulance coordination:** Red cases are intended to receive
    immediate dispatch of the nearest suitable ambulance. The ambulance
    can travel to the patient while Obhoy searches for a suitable
    hospital. Families can track the ambulance, call, or choose another
    available free ambulance.
-   **Hospital suitability:** Hospitals are checked against the needs of
    the case, including the relevant unit, specialist availability,
    working equipment, blood availability and bed availability.
-   **Suitability ranking:** Eligible hospitals are ranked using a
    Suitability Score based on factors such as travel time, the
    likelihood that a bed will remain available on arrival and
    emergency-department load. Cost is displayed for transparency but is
    not used to rank hospitals.
-   **Admission coordination:** The planned system sends admission
    requests to the top three suitable hospitals simultaneously, so an
    ER doctor can accept the patient before arrival.
-   **Fare transparency:** The driver receives the destination and a
    fixed, published fare.
-   **In-app payments:** Paying the ambulance fare and admission deposit
    through bKash, Nagad, cards or bank transfer is planned. No payment
    is processed in the current mockup.

### 2. Hospital desk

A proposed hospital-facing dashboard for managing incoming emergency
cases and communicating real-time capacity.

Planned capabilities include:

-   Accepting or redirecting incoming patient requests.
-   Viewing bed availability by unit.
-   Managing doctors on duty.
-   Updating equipment availability.
-   Viewing blood-bank availability.
-   Maintaining procedure prices.

During the build phase, we plan to explore syncing this information with
hospital systems, starting with government hospitals using OpenMRS+.

### 3. Health planner

A proposed planning dashboard for identifying healthcare capacity gaps
and supporting resource allocation.

Planned capabilities include:

-   Forecasting ICU bed shortages.
-   Forecasting gaps in obstetric surgery capacity.
-   Identifying potential shortages of doctors and ambulances.
-   Viewing forecasts by division.
-   Logging emergencies for which no suitable hospital could be found.

------------------------------------------------------------------------

## Emergency types

The initial scope covers seven emergency categories:

1.  Maternal emergencies
2.  Road crashes and injuries
3.  Critically ill children and newborns
4.  Heart attacks
5.  Strokes
6.  Burns
7.  Dengue shock

------------------------------------------------------------------------

## Planned technical approach

The following technologies are planned for the build phase (**11--20
December 2026**). They are not yet implemented in this Round 1
repository.

  -----------------------------------------------------------------------
  Area                                Planned technology
  ----------------------------------- -----------------------------------
  Front end                           Next.js

  Database and realtime features      Supabase (PostgreSQL and Realtime)

  Backend and model services          Python and FastAPI

  Maps                                Leaflet and OpenStreetMap

  Language models                     BanglaBERT and XLM-R from Hugging
                                      Face

  Emergency classification            Team fine-tuning for Bangla,
                                      English and Banglish

  Forecasting                         Team-developed models for bed
                                      availability, ER load and
                                      healthcare resource shortages
  -----------------------------------------------------------------------

The planned language-classification system will support the
emergency-intake experience. Forecasting models will focus on capacity
and resource planning.

------------------------------------------------------------------------

## AI tools and external resources

In accordance with **competition rule 7.2**, we are disclosing the AI
tools and external resources used in preparing the Round 1 submission.

### AI assistance

-   **Claude (Anthropic):** Assisted with drafting the mockup code,
    interface text, fictional demonstration data and danger-sign
    questions. It also assisted in creating animated scenes for the
    Round 1 video from our mockup screens and editing our recorded
    narration.
-   **Narration:** The narration uses our own recorded voices. No
    AI-generated voice was used.

### Video and audio production

-   **ffmpeg:** Video and audio processing, including its RNNoise filter
    for noise reduction.
-   **OpenAI Whisper (`base.en`):** Run offline through `sherpa-onnx` to
    identify retakes and pauses in our recordings.
-   **Playwright with Chromium:** Used to record the mockup scenes.

### Music

The Round 1 video uses the following tracks:

-   "Sorrow" --- Neutrin05, licensed under CC BY 3.0.
-   "A Kind Of Hope" --- Scott Buckley, licensed under CC BY 4.0.
-   "Cirrus" --- Scott Buckley, licensed under CC BY 4.0.
-   "Reawakening" --- Scott Buckley, licensed under CC BY 4.0.

The tracks were promoted by Audio Library.

### Other resources

-   **Web Speech API:** The mockup's Listen buttons use the browser's
    built-in speech synthesis to read questions aloud.
-   **Anek Bangla and Anek Latin:** Fonts by Ek Type, licensed under SIL
    Open Font License 1.1 and packaged by Fontsource.

### Planned resources for the build phase

The following are planned and will be added to this disclosure when
implementation begins:

-   Chrome's built-in speech recognition for Bangla voice input.
-   Hugging Face models, including BanglaBERT and XLM-R.
-   OpenStreetMap map data.

------------------------------------------------------------------------

## Running the mockup locally

You can open `index.html` directly in a browser, or serve the repository
using a local development server.

For example, with Python installed:

``` bash
python -m http.server 8000
```

Then open:

``` text
http://localhost:8000
```

The mockup is a static front-end demo and does not require environment
variables, a backend server or API keys.

------------------------------------------------------------------------

## Disclaimer

Obhoy is a prototype submitted for a competition. It is **not a live
emergency-response service and must not be used to make real medical
decisions or to seek emergency assistance**. All operational data
displayed in the mockup is fictional. The proposed screening, hospital
matching, ambulance coordination, payment and forecasting features
require further development, clinical review, validation and operational
partnerships before any real-world use.

------------------------------------------------------------------------

## Team

**Team ROsquared**

-   **Mohammad Jakwan** --- Team Leader
-   **Mst. Homaira Zaman Roshni**

BRAC University

------------------------------------------------------------------------

## License

The project code is released under the **MIT License**. See
[`LICENSE`](LICENSE).

The Anek Bangla and Anek Latin fonts retain their own **SIL Open Font
License 1.1**. See [`fonts/OFL.txt`](fonts/OFL.txt).
