"""Browser tests for the whole Obhoy demo story (Playwright for Python).

Start the app first, in another window:   cd web && npm run offline -- --ai
Then:                                      cd e2e && pytest

Settings (environment variables):
  OBHOY_BASE_URL   default http://127.0.0.1:3000
  OBHOY_CHROME     path to Chrome; default /usr/bin/google-chrome when it exists,
                   else Playwright's own Chromium (python -m playwright install chromium)
  OBHOY_ARTIFACTS  where screenshots go; default e2e/artifacts
"""

from __future__ import annotations

import json
import os
import random
import re
import urllib.request
from pathlib import Path

import pytest
from playwright.sync_api import Browser, BrowserContext, Page, sync_playwright

BASE = os.environ.get("OBHOY_BASE_URL", "http://127.0.0.1:3000").rstrip("/")
ART = Path(os.environ.get("OBHOY_ARTIFACTS", Path(__file__).parent / "artifacts"))
PASSWORD = "obhoy-demo"
PHONE = {"width": 375, "height": 812}
DESKTOP = {"width": 1280, "height": 900}
# Network noise that isn't the app's fault: map tiles and Chrome's own services are blocked offline.
IGNORED = re.compile(r"ERR_TUNNEL_CONNECTION_FAILED|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION_REFUSED|status of 403|tile\.openstreetmap|Failed to load resource")


def health() -> dict:
    with urllib.request.urlopen(f"{BASE}/api/health", timeout=10) as r:
        return json.loads(r.read())


@pytest.fixture(scope="session")
def ai_on() -> bool:
    """Whether screens should show AI labels. OBHOY_EXPECT_AI=0 forces "no" (for
    an AI that says it is healthy but answers nonsense: see slow_ai.py)."""
    forced = os.environ.get("OBHOY_EXPECT_AI")
    return forced == "1" if forced in ("0", "1") else bool(health().get("ai"))


@pytest.fixture(scope="session")
def browser() -> Browser:
    chrome = os.environ.get("OBHOY_CHROME") or ("/usr/bin/google-chrome" if Path("/usr/bin/google-chrome").exists() else None)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=chrome) if chrome else p.chromium.launch()
        yield b
        b.close()


class Errors(list):
    def watch(self, page: Page, tag: str) -> Page:
        page.on("pageerror", lambda e: self.append(f"[{tag}] {e}"))
        page.on("console", lambda m: self.append(f"[{tag}] console.{m.type}: {m.text}") if m.type == "error" and not IGNORED.search(m.text) else None)
        return page


@pytest.fixture
def errors() -> Errors:
    e = Errors()
    yield e
    assert not e, "browser errors:\n" + "\n".join(e)


def new_page(browser: Browser, errors: Errors, size: dict, tag: str, mobile: bool | None = None) -> Page:
    mobile = size["width"] < 600 if mobile is None else mobile
    ctx: BrowserContext = browser.new_context(viewport=size, device_scale_factor=2, is_mobile=mobile, has_touch=mobile)
    return errors.watch(ctx.new_page(), tag)


def unique_phone() -> str:
    """A real-format number (the family app accepts only 01[3-9] + 8 digits).
    Used only in a throwaway local test database; Obhoy never calls or texts it."""
    return "01700" + "".join(random.choice("0123456789") for _ in range(6))


def grouped(phone: str) -> str:
    return f"{phone[:5]}-{phone[5:]}"


def report(page: Page, lang: str, etype: str, *, danger: tuple[str, ...] = (), blood: str | None = None, area: str | None = None, phone: str | None = None, text: str | None = None, use_ai: bool = False) -> tuple[str, str]:
    """Report an emergency on Obhoy Help. Returns (status code, phone). Counts taps on the way."""
    phone = phone or unique_phone()
    page.goto(f"{BASE}/{lang}")
    page.wait_for_load_state("networkidle")
    if text:
        page.fill("#describe", text)
        page.wait_for_selector("[data-testid=ai-card]", timeout=8000)
        if use_ai:
            page.click("[data-testid=use-ai]")
    if not use_ai:
        page.click(f"[data-type={etype}]")
    if danger:
        for q in danger:
            page.click(f'[data-q="{q}"]')
    else:
        page.click("[data-testid=none]")
    if blood:
        page.click(f'[data-blood="{blood}"]')
    if area:
        page.click("[data-testid=change-area]")
        page.click(f"[data-area={area}]")
    page.fill("[data-testid=phone]", phone)
    page.click("[data-testid=send]")
    page.wait_for_url(re.compile(r".*/status/[a-z0-9]+$"), timeout=20000)
    page.wait_for_selector("[data-status]", timeout=10000)
    return page.url.rsplit("/", 1)[1], phone


def sign_in(page: Page, lang: str, app: str, email: str) -> None:
    page.goto(f"{BASE}/{lang}/{'triage' if app == 'triage' else 'radar'}")
    page.fill("[data-testid=email]", email)
    page.fill("[data-testid=password]", PASSWORD)
    page.click("[data-testid=sign-in]")
    page.wait_for_selector("[data-testid=hospital-name]" if app == "triage" else "[data-testid=forecast]", timeout=20000)


def asked(page: Page, status: str = "waiting") -> list[str]:
    return page.eval_on_selector_all(f"[data-hospital][data-status={status}]", "els => els.map(e => e.dataset.hospital)")


def shot(page: Page, name: str, full: bool = True) -> None:
    ART.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(ART / f"{name}.png"), full_page=full)
