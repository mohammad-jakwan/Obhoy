# Obhoy AI service

A small Python web service (FastAPI). The Obhoy web app calls it for two answers:

- `POST /classify`: the emergency type from the family's own words. One of maternal, injury, child, heart, stroke, burns, dengue or other.
- `POST /forecast/beds`: for each hospital unit, the chance from 0 to 1 that a bed is still free when the patient arrives.
- `GET /`: a health check, so the web app can tell whether the service is awake.

This is the starting frame. The word lists and the bed rule are placeholders for now, and our own rules and trained models will replace them. The addresses and field names stay as they are, because the web app relies on them. If the service takes longer than 2 seconds or answers in the wrong shape, the web app uses its own stand-ins instead.

## Run it on Windows

    python -m venv .venv
    .venv\Scripts\activate
    pip install -r requirements.txt
    uvicorn main:app --reload

Then open http://127.0.0.1:8000/docs to try each address.

## AI tools used (rule 7.2)

- Claude (Anthropic), an AI assistant, wrote the starting frame of `main.py`.
