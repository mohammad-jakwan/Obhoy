# Obhoy AI service in a container, for any host that runs a Dockerfile (for
# example a Hugging Face Docker Space). CPU only. It listens on port 7860.
# The online version runs on Vercel instead: see pyproject.toml and DEPLOY.md.
FROM python:3.12-slim

# Run as user 1000, as Hugging Face expects.
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=user . .
# Train the three models while building, so the first request is answered at once.
RUN python train.py

EXPOSE 7860
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860"]
