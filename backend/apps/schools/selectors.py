"""Read helpers for school settings: the only way to read them.

None of them fails or writes on a school with no settings row: they use an
unsaved row with the defaults. Never ``.save()`` the row ``school_settings()``
returns; only the admin settings service writes.
"""

from .models import School, SchoolSettings

SCHOOL_WEEK_DAYS: dict[str, tuple[int, ...]] = {"mon_fri": (0, 1, 2, 3, 4), "mon_sat": (0, 1, 2, 3, 4, 5)}


def school_settings(school: School) -> SchoolSettings:
    """The school's saved row, else an unsaved one with the defaults (one query, no write)."""
    return SchoolSettings.objects.filter(school=school).first() or SchoolSettings(school=school)


def school_days(school: School) -> tuple[int, ...]:
    """The school's teaching weekdays as ``date.weekday()`` numbers (Monday = 0). Holidays aren't included."""
    return SCHOOL_WEEK_DAYS[school_settings(school).school_week]


def school_profile(school: School) -> dict:
    """The school's name, address, phone and email. Each Burmese value falls back to the English one.

    The same shape as Finance's ``letterhead(school)``, plus ``email``.
    """
    s = school_settings(school)
    return {
        "name": {"en": school.name, "my": s.name_my or school.name},
        "address": {"en": s.address_en, "my": s.address_my or s.address_en},
        "phone": s.phone,
        "email": s.email,
    }
