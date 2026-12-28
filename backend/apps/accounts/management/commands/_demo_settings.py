"""School settings demo data for ``seed_demo``: the profile and switches of the
three demo schools.

Idempotent: each row is matched on its school with ``update_or_create``. The
E2E Test School is reset to a blank profile and the defaults on every run, so
the e2e suite can edit and repeat. Writes no audit entries (it's seed data, not
an admin's action).

Every Burmese value below is marked for review by a native speaker.
"""

from django.db import transaction

from apps.schools.models import School, SchoolSettings

DEMO_SETTINGS = {
    "name_my": "ဇီးကွက် နမူနာကျောင်း",  # Burmese: native review pending
    "address_en": "Sample Street, Yangon",
    "address_my": "နမူနာလမ်း၊ ရန်ကုန်",  # Burmese: native review pending
    "phone": "09 000 000 000",
    "email": "office@demo.zeeqwat.test",
    "attendance_mode": "day",
    "school_week": "mon_fri",
}

NORTH_SETTINGS = {
    "name_my": "မြောက်ပိုင်း နမူနာကျောင်း",  # Burmese: native review pending
    "address_en": "North Road, Mandalay",
    "address_my": "မြောက်ပိုင်းလမ်း၊ မန္တလေး",  # Burmese: native review pending
    "phone": "09 000 000 001",
    "email": "office@north.zeeqwat.test",
    "attendance_mode": "day",
    "school_week": "mon_sat",
}

E2E_SETTINGS = {
    "name_my": "",
    "address_en": "",
    "address_my": "",
    "phone": "",
    "email": "",
    "attendance_mode": "day",
    "school_week": "mon_fri",
}


def seed_settings(demo: School, north: School, e2e: School) -> None:
    # Guard before any write: the reset below must never hit a real school.
    if e2e.code != "e2e":
        raise ValueError("seed_settings resets only the E2E Test School (code 'e2e').")
    with transaction.atomic():
        for school, defaults in ((demo, DEMO_SETTINGS), (north, NORTH_SETTINGS), (e2e, E2E_SETTINGS)):
            SchoolSettings.objects.update_or_create(school=school, defaults=defaults)
