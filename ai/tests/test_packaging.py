"""The service must run the same way under pip/Docker (requirements.txt) and on Vercel (pyproject.toml)."""

import re
import tomllib
from pathlib import Path

import joblib
import pytest

from obhoy_ai import store

ROOT = Path(__file__).resolve().parent.parent


def runtime_requirements() -> set[str]:
    lines = (ROOT / "requirements.txt").read_text(encoding="utf-8").split("# tests")[0].splitlines()
    return {re.sub(r"\s+", "", l) for l in lines if l.strip() and not l.lstrip().startswith("#")}


def test_pyproject_lists_the_same_packages_as_requirements():
    project = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"]
    assert {re.sub(r"\s+", "", d) for d in project["dependencies"]} == runtime_requirements()


def test_vercel_entrypoint_and_build():
    vercel = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["tool"]["vercel"]
    assert vercel["entrypoint"] == "app.main:app"
    assert vercel["scripts"]["build"] == "python train.py"


def test_training_still_works_on_a_read_only_disk(monkeypatch, tmp_path):
    def refuse(*_args, **_kwargs):
        raise OSError("read-only file system")

    monkeypatch.setattr(store, "MODELS", tmp_path / "missing" / "obhoy_models.joblib")
    monkeypatch.setattr(joblib, "dump", refuse)
    bundle = store.load_or_train(force=True)
    assert bundle["classifier"].predict("my father has chest pain")["type"] == "heart"
