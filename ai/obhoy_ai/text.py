"""Text clean-up shared by training and serving.

Bangla needs care: vowel signs and the hasanta are combining marks, which
Python's \\w does not match, so a plain \\w+ pattern would cut Bangla words
apart. Tokens here keep the whole Bangla block (U+0980 to U+09FF) and the
zero-width joiners used in words like র‍্যাশ."""

import re
import unicodedata

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
TOKEN = r"[\wঀ-৿‌‍]+"
_TOKEN_RE = re.compile(TOKEN)
_JUNK = re.compile(r"[^\wঀ-৿‌‍\s]+")
_SPACE = re.compile(r"\s+")


def normalise(text: str) -> str:
    """NFC, lower case, Latin digits, punctuation (including the Bangla danda) to spaces."""
    t = unicodedata.normalize("NFC", str(text)).lower().translate(BN_DIGITS)
    t = t.replace("।", " ").replace("॥", " ")
    t = _JUNK.sub(" ", t)
    return _SPACE.sub(" ", t).strip()


def tokens(text: str) -> list[str]:
    return _TOKEN_RE.findall(normalise(text))


# Words that carry no meaning on their own; never shown as a "reason".
STOPWORDS = set(
    """
    a an the and or but is are was were be been am of to in on at for with from by as it its this that these those
    my his her he she him we our you your they them their i me now since after before very not no yes has have had do
    does did will can could just also again all any some there here then than so too only still about into over
    আর ও এবং থেকে কিন্তু খুব একটু এখন আমার আমাদের তার তাঁর হয়ে করে দিয়ে সাথে নেই না হচ্ছে গেছে এর যে কি কী এই সেই
    আছে আছেন হয় হলে তবে তাই কোন কোনো জন্য পর পরে আগে ধরে এক দুই তিন
    ar o theke kintu khub ektu ekhon amar amader tar hoye kore diye sathe nai na hocche gese er e r ki je ei shei ase
    achen hoy hole tobe tai kon kono jonno por age dhore ek dui tin
    """.split()
)
