"""The Myanmar mobile number rule, the same as ``normalizePhone`` in the frontend.

A phone is saved as ``09`` followed by 7 to 9 digits. People may type spaces,
dashes, Burmese digits or the ``+959`` country prefix; all of these are
normalized. Only ASCII digits count after cleaning (``[0-9]``, never ``\\d``,
which would also accept fullwidth or Arabic-Indic digits).
"""

import re

PHONE_INVALID = "Enter a Myanmar mobile number, such as 09 123 456 789."

_BURMESE_DIGITS = str.maketrans("၀၁၂၃၄၅၆၇၈၉", "0123456789")
_SEPARATORS = re.compile(r"[\s\-\u2010-\u2015]")
_MOBILE = re.compile(r"^(?:\+959|09)([0-9]{7,9})$")
_DIGIT = re.compile(r"[0-9]")


def _clean(text: str) -> str:
    """Make Burmese digits Latin and remove whitespace and dashes."""
    return _SEPARATORS.sub("", text.translate(_BURMESE_DIGITS))


def normalize_mm_phone(text: str) -> str | None:
    """Return the phone as ``09…``, or ``None`` when it isn't a Myanmar mobile number."""
    match = _MOBILE.match(_clean(text))
    return "09" + match.group(1) if match else None


def phone_search_fragment(text: str) -> str:
    """Clean a partly typed phone for an ``icontains`` search; ``""`` when it has no digit."""
    cleaned = _clean(text)
    if cleaned.startswith("+959"):
        cleaned = "09" + cleaned[4:]
    return cleaned if _DIGIT.search(cleaned) else ""
