"""The Obhoy demo story, end to end, at phone (375×812) and desktop size, in
Bangla and English. Run with the app started by `npm run offline` (with or
without --ai): every check of an AI label expects the AI when the AI service
is answering, and Obhoy's own estimate when it isn't."""

import re
import time

import pytest

from conftest import BASE, DESKTOP, PHONE, asked, grouped, new_page, report, shot, sign_in, unique_phone

STATUS_URL = re.compile(r".*/status/[a-z0-9]+$")


def src_label(lang: str, ai_on: bool) -> str:
    if ai_on:
        return "AI forecast" if lang == "en" else "AI পূর্বাভাস"
    return "Obhoy's estimate" if lang == "en" else "Obhoy-এর হিসাব"


def test_the_deck_story_exactly(browser, errors, ai_on):
    """Rahima's case from the deck: maternal bleeding in Aftabnagar at night. Fresh demo data."""
    fam = new_page(browser, errors, PHONE, "family")
    code, phone = report(fam, "bn", "maternal", danger=("maternal.bleeding",), blood="B+")
    assert fam.get_attribute("[data-status]", "data-status") == "asking"
    amb = fam.inner_text("[data-testid=ambulance]")
    assert "AMB-01" in amb and "Rafiq Uddin" in amb, amb
    skipped = fam.inner_text("[data-testid=skipped]")
    assert "রূপসী ক্লিনিক" in skipped and "অ্যানেস্থেটিস্ট" in skipped, skipped
    assert "মায়ের আঁচল" in skipped and "ব্লাড ব্যাংক" in skipped, skipped
    assert asked(fam)[0] == "nilachal"
    assert set(fam.locator("[data-testid=p-source]").all_inner_texts()) == {src_label("bn", ai_on)}
    assert "৳১০,০০০" in fam.inner_text('[data-hospital="nilachal"]')  # deposit shown, never ranked
    shot(fam, "story-1-family-asking")

    desk = new_page(browser, errors, DESKTOP, "desk")
    sign_in(desk, "en", "triage", "nilachal@obhoy.test")
    card = desk.locator("article[data-request]", has_text=grouped(phone))
    card.wait_for(timeout=10000)
    text = card.inner_text()
    assert "Is the bleeding not stopping" in text and "Blood group B+" in text and "RED case" in text, text
    card.locator("[data-testid=accept]").click()
    card.locator("[data-testid=doctor]").fill("Dr Farhana Islam")
    card.locator("[data-testid=confirm-accept]").click()

    fam.wait_for_selector("[data-status=accepted]", timeout=15000)
    hero = fam.inner_text("[data-status=accepted]")
    assert "Farhana Islam" in hero and "নীলাচল" in hero
    assert fam.locator('[data-hospital][data-status="withdrawn"]').count() == 2
    shot(fam, "story-2-family-accepted")

    acc = desk.locator("article[data-accepted]", has_text=grouped(phone))
    acc.wait_for(timeout=10000)
    shot(desk, "story-3-desk-accepted")
    acc.locator("[data-testid=arrived]").click()
    fam.wait_for_selector("[data-status=arrived]", timeout=15000)

    desk.reload()
    desk.wait_for_selector("[data-testid=hospital-name]")
    assert grouped(phone) not in desk.inner_text("main"), "number must disappear once the patient has arrived"


@pytest.mark.parametrize(
    "fam_lang, fam_size, desk_lang, desk_size",
    [("bn", PHONE, "en", DESKTOP), ("en", DESKTOP, "bn", PHONE), ("en", PHONE, "en", PHONE), ("bn", DESKTOP, "bn", DESKTOP)],
    ids=["bn-phone+en-desk", "en-desktop+bn-phone", "en-phone+en-phone", "bn-desktop+bn-desktop"],
)
def test_red_case_accept_and_arrive(browser, errors, ai_on, fam_lang, fam_size, desk_lang, desk_size):
    fam = new_page(browser, errors, fam_size, "family")
    _, phone = report(fam, fam_lang, "maternal", danger=("maternal.bleeding", "maternal.faint"), blood="unknown")
    assert fam.locator("[data-testid=ambulance], [data-testid=ambulance-offer]").count() == 1
    first = asked(fam)[0]
    desk = new_page(browser, errors, desk_size, "desk")
    sign_in(desk, desk_lang, "triage", f"{first}@obhoy.test")
    card = desk.locator("article[data-request]", has_text=grouped(phone))
    card.wait_for(timeout=10000)
    assert "O−" in card.inner_text()  # "Don't know" means O−
    card.locator("[data-testid=accept]").click()
    card.locator("[data-testid=doctor]").fill("Dr Test Doctor")
    card.locator("[data-testid=confirm-accept]").click()
    fam.wait_for_selector("[data-status=accepted]", timeout=15000)
    desk.locator("article[data-accepted]", has_text=grouped(phone)).locator("[data-testid=arrived]").click()
    fam.wait_for_selector("[data-status=arrived]", timeout=15000)


@pytest.mark.parametrize("lang, size", [("bn", PHONE), ("en", DESKTOP)])
def test_three_taps_for_a_case_that_isnt_red(browser, errors, lang, size):
    page = new_page(browser, errors, size, "family")
    page.goto(f"{BASE}/{lang}")
    page.wait_for_load_state("networkidle")
    assert "Obhoy Help" in page.title()
    assert page.locator(".demo-banner").is_visible()
    taps = 0
    page.click("[data-type=dengue]")
    taps += 1
    assert page.locator(".draft-note").is_visible()  # danger questions are drafts awaiting doctors
    page.click("[data-testid=none]")
    taps += 1
    page.fill("[data-testid=phone]", unique_phone())  # first time only
    page.click("[data-testid=send]")
    taps += 1
    page.wait_for_url(STATUS_URL)
    assert taps == 3
    # Next time the phone number is remembered: still 3 taps, nothing to type.
    page.goto(f"{BASE}/{lang}")
    page.click("[data-type=other]")
    page.click("[data-testid=none]")
    assert page.locator("[data-testid=phone]").count() == 0
    page.click("[data-testid=send]")
    page.wait_for_url(STATUS_URL)


@pytest.mark.parametrize("lang", ["bn", "en"])
def test_no_answer_in_time_asks_the_next_round(browser, errors, lang):
    page = new_page(browser, errors, PHONE, "family")
    report(page, lang, "other", area="dhanmondi")
    round1 = set(asked(page))
    assert len(round1) == 3
    page.wait_for_selector('[data-hospital][data-status="timed_out"]', timeout=45000)
    page.wait_for_function("() => document.querySelectorAll('[data-hospital][data-status=waiting]').length > 0", timeout=15000)
    round2 = set(asked(page))
    assert round2 and not (round2 & round1)
    assert ("Round 2 of 3" if lang == "en" else "রাউন্ড ২/৩") in page.inner_text("[data-status=asking]")


def test_all_three_redirect_asks_the_next_round_at_once(browser, errors):
    fam = new_page(browser, errors, PHONE, "family")
    _, phone = report(fam, "en", "other", area="uttara")
    round1 = asked(fam)
    for hid in round1:
        desk = new_page(browser, errors, DESKTOP, f"desk-{hid}")
        sign_in(desk, "en", "triage", f"{hid}@obhoy.test")
        card = desk.locator("article[data-request]", has_text=grouped(phone))
        card.wait_for(timeout=10000)
        card.locator("[data-testid=redirect]").click()
        card.locator('[data-reason="bed"]').click()
        card.locator("[data-testid=confirm-redirect]").click()
        desk.context.close()
    fam.wait_for_function("() => document.querySelectorAll('[data-hospital][data-status=redirected]').length === 3", timeout=15000)
    assert "Can't take: No free bed" in fam.inner_text("main")
    fam.wait_for_function("() => document.querySelectorAll('[data-hospital][data-status=waiting]').length > 0", timeout=10000)


@pytest.mark.parametrize("lang", ["bn", "en"])
def test_no_hospital_within_40km(browser, errors, lang):
    page = new_page(browser, errors, PHONE, "family")
    report(page, lang, "injury", area="shariatpur")
    assert page.get_attribute("[data-status]", "data-status") == "no_hospital"
    assert page.locator('[data-status=no_hospital] a[href="tel:999"]').count() == 1
    er = page.inner_text("[data-testid=nearest-er]")
    assert ("Shitalakshya" in er) or ("শীতলক্ষ্যা" in er), er
    if lang == "bn":
        shot(page, "no-hospital-bn")


def test_no_full_match_asks_the_closest_and_says_what_they_lack(browser, errors):
    desk = new_page(browser, errors, DESKTOP, "desk")
    sign_in(desk, "en", "triage", "buriganga@obhoy.test")
    toggle = desk.locator("[data-specialty=burn_surgeon] input")
    toggle.uncheck()
    desk.click("[data-testid=save]")
    desk.wait_for_selector(".notice--green", timeout=10000)
    try:
        fam = new_page(browser, errors, PHONE, "family")
        _, phone = report(fam, "en", "burns", area="jatrabari")
        main = fam.inner_text("main")
        assert "No hospital nearby has everything" in main
        assert "no burn surgeon on duty" in main
        assert fam.locator("[data-testid=nearest-er]").count() == 1
        first = asked(fam)[0]
        other = new_page(browser, errors, PHONE, "desk2")
        sign_in(other, "bn", "triage", f"{first}@obhoy.test")
        card = other.locator("article[data-request]", has_text=grouped(phone))
        card.wait_for(timeout=10000)
        assert "আপনার নেই" in card.inner_text()
    finally:
        desk.reload()
        desk.wait_for_selector("[data-specialty=burn_surgeon] input")
        desk.locator("[data-specialty=burn_surgeon] input").check()
        desk.click("[data-testid=save]")
        desk.wait_for_selector(".notice--green", timeout=10000)


def test_ai_suggestion_reasons_and_override(browser, errors, ai_on):
    page = new_page(browser, errors, PHONE, "family")
    page.goto(f"{BASE}/en")
    page.wait_for_load_state("networkidle")
    t0 = time.time()
    page.fill("#describe", "my father has crushing chest pain and is sweating a lot")
    page.wait_for_selector("[data-testid=ai-card]", timeout=8000)
    assert time.time() - t0 < 5
    card = page.inner_text("[data-testid=ai-card]")
    assert "Chest pain (heart)" in card and "sure" in card and "Urgency it estimated" in card, card
    assert ("Obhoy's own AI model" if ai_on else "keyword rules") in card
    assert page.locator("[data-testid=ai-card] mark").count() >= 1  # reason words marked in the family's text
    # The family overrides the AI:
    page.click("[data-type=stroke]")
    assert "You chose Stroke" in page.inner_text("[data-testid=ai-card]")
    page.click("[data-testid=none]")
    page.fill("[data-testid=phone]", unique_phone())
    page.click("[data-testid=send]")
    page.wait_for_url(STATUS_URL)
    box = page.inner_text("[data-testid=ai-box]")
    assert "You chose Stroke instead" in box, box


def test_ai_reads_bangla_and_the_family_accepts(browser, errors, ai_on):
    page = new_page(browser, errors, PHONE, "family")
    page.goto(f"{BASE}/bn")
    page.wait_for_load_state("networkidle")
    page.fill("#describe", "বাবার বুকে প্রচণ্ড ব্যথা, খুব ঘামছেন")
    page.wait_for_selector("[data-testid=use-ai]", timeout=8000)
    assert "বুকে ব্যথা (হার্ট)" in page.inner_text("[data-testid=ai-card]")
    shot(page, "ai-card-bn", full=False)
    page.click("[data-testid=use-ai]")
    assert page.get_attribute("[data-type=heart]", "aria-checked") == "true"
    page.click("[data-testid=none]")
    page.fill("[data-testid=phone]", unique_phone())
    page.click("[data-testid=send]")
    page.wait_for_url(STATUS_URL)
    assert "আপনি সেটাই নিশ্চিত করেছেন" in page.inner_text("[data-testid=ai-box]")
    assert set(page.locator("[data-testid=p-source]").all_inner_texts()) == {src_label("bn", ai_on)}


@pytest.mark.parametrize("lang, size", [("bn", PHONE), ("en", DESKTOP)])
def test_radar(browser, errors, ai_on, lang, size):
    page = new_page(browser, errors, size, "radar")
    sign_in(page, lang, "radar", "radar@obhoy.test")
    assert "Obhoy Radar" in page.title()
    short = page.inner_text("[data-testid=shortfalls]")
    assert ("No hospital on Obhoy" if lang == "en" else "Obhoy-তে কোনো হাসপাতাল নেই") in short
    src = page.inner_text("[data-testid=forecast-source]")
    assert src == ("AI forecast" if lang == "en" else "AI পূর্বাভাস") if ai_on else ("Obhoy's estimate" in src or "Obhoy-এর হিসাব" in src)
    unplaced = page.inner_text("[data-testid=unplaced]")
    assert ("No hospital within 40 km" if lang == "en" else "৪০ কিমির মধ্যে হাসপাতাল নেই") in unplaced
    if lang == "bn":
        shot(page, "radar-bn-phone")


def test_privacy_page_and_language_switch(browser, errors):
    page = new_page(browser, errors, PHONE, "family")
    page.goto(f"{BASE}/bn/privacy")
    assert "রোগীর নাম আমরা কখনো চাই না" in page.inner_text("main")
    page.click("a[hreflang=en]")
    page.wait_for_url(re.compile(r".*/en/privacy$"))
    assert "We never ask for the patient's name" in page.inner_text("main")
    page.goto(f"{BASE}/")
    assert page.url.rstrip("/").endswith("/en")


def test_old_staff_addresses_still_work(browser, errors):
    page = new_page(browser, errors, DESKTOP, "family")
    for old, new in [("/bn/desk", "/bn/triage"), ("/en/planner", "/en/radar"), ("/desk", "/en/triage"),
                     ("/triage", "/en/triage"), ("/radar", "/en/radar"), ("/privacy", "/en/privacy")]:
        page.goto(BASE + old)
        assert page.url.rstrip("/").endswith(new), page.url
    # the desk's own data address must not be caught by the old-address rule
    assert page.request.get(BASE + "/api/desk", max_redirects=0).status != 308


def test_only_real_mobile_numbers(browser, errors):
    page = new_page(browser, errors, PHONE, "family")
    page.goto(f"{BASE}/en")
    page.click("[data-type=other]")
    page.click("[data-testid=none]")
    page.fill("[data-testid=phone]", "01212345678")
    assert page.is_disabled("[data-testid=send]")
    assert "11 digits starting 013 to 019" in page.inner_text("main")
    page.fill("[data-testid=phone]", "01000000101")  # the made-up demo range is not a real number
    assert page.is_disabled("[data-testid=send]")


def test_sign_in_rules(browser, errors):
    page = new_page(browser, errors, PHONE, "desk")
    page.goto(f"{BASE}/en/triage")
    page.fill("[data-testid=email]", "nilachal@obhoy.test")
    page.fill("[data-testid=password]", "wrong-password")
    page.click("[data-testid=sign-in]")
    page.wait_for_selector("[role=alert]")
    assert "Wrong email or password" in page.inner_text("[role=alert]")
    page.fill("[data-testid=email]", "radar@obhoy.test")
    page.fill("[data-testid=password]", "obhoy-demo")
    page.click("[data-testid=sign-in]")
    page.wait_for_selector("[role=alert]")
    assert "can't open Obhoy Triage" in page.inner_text("[role=alert]")


def test_no_horizontal_scroll_on_phones(browser, errors):
    page = new_page(browser, errors, PHONE, "family")
    for path in ["/bn", "/en", "/bn/privacy"]:
        page.goto(BASE + path)
        page.wait_for_load_state("networkidle")
        assert page.evaluate("document.documentElement.scrollWidth") <= 375, path
    sign_in(page, "bn", "triage", "hridoy@obhoy.test")
    assert page.evaluate("document.documentElement.scrollWidth") <= 375
