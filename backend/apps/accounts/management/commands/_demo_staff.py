"""Staff demo data for ``seed_demo``: staff records and their attendance, relative to today.

Idempotent:
- Records are matched by ``(school, staff_code)`` and refreshed; ``joined_on`` and
  ``left_on`` are set on create only (the former cleaner's leaving date is relative
  to the first seed day).
- A login is linked only when the record has none and no other record uses the
  login. ``user`` is set directly: ``services.link_account`` always audits.
- A linked record's blank ``email`` is filled from its login's email, and a blank
  ``phone`` from the login's phone when it has one. Only blanks are filled, so an
  admin's edits are kept.
- Marks go through ``services.save_day`` and the close through
  ``services.close_month`` (same lock, same closed-month check) with
  ``audit=False``: seed data writes no audit entries. Marks are created only where
  none exist, so an admin's changes are kept, and a closed month is never touched.
- ``manager@`` and ``cashier@`` come from ``seed_finance``, which runs ``seed_demo``
  first: they get records the next time ``seed_demo`` runs.

Every Burmese value below is marked for review by a native speaker.
"""

from datetime import date, timedelta

from django.core.management.base import CommandError
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.schools.api_base import RuleError
from apps.staff import services
from apps.staff.models import StaffAttendance, StaffMember, StaffType
from apps.staff.selectors import month_bounds, month_is_closed

EMAIL_DOMAIN = "demo.zeeqwat.test"
ADMIN_EMAIL = f"admin@{EMAIL_DOMAIN}"
FINANCE_OFFICE_LOGINS = ("manager", "cashier")

TEACHING, NON_TEACHING = StaffType.TEACHING, StaffType.NON_TEACHING

# (code, name, name_my, position, position_my, type, joined_on, login or None)
DEMO_STAFF = [
    ("T-001", "Daw Hnin Wai", "ဒေါ်နှင်းဝေ", "Myanmar teacher", "မြန်မာစာ ဆရာမ", TEACHING, date(2019, 6, 3), "teacher1"),  # Burmese: native review pending
    ("T-002", "U Min Thu", "ဦးမင်းသူ", "English teacher", "အင်္ဂလိပ်စာ ဆရာ", TEACHING, date(2020, 6, 1), "teacher2"),  # Burmese: native review pending
    ("T-003", "Daw Ei Phyu", "ဒေါ်အိဖြူ", "Mathematics teacher", "သင်္ချာ ဆရာမ", TEACHING, date(2022, 6, 1), "teacher3"),  # Burmese: native review pending
    ("T-004", "U Zaw Lin", "ဦးဇော်လင်း", "Science teacher", "သိပ္ပံ ဆရာ", TEACHING, date(2024, 6, 3), "teacher4"),  # Burmese: native review pending
    ("T-005", "Daw Khin Myat", "ဒေါ်ခင်မြတ်", "Art teacher (part-time)", "အနုပညာ ဆရာမ (အချိန်ပိုင်း)", TEACHING, date(2023, 1, 9), None),  # Burmese: native review pending
    ("F-001", "U Kyaw Zin", "ဦးကျော်ဇင်", "Finance clerk", "ငွေစာရင်း စာရေး", NON_TEACHING, date(2021, 4, 1), "finance"),  # Burmese: native review pending
    ("F-002", "U Kyaw Kyaw", "ဦးကျော်ကျော်", "Finance manager", "ငွေစာရင်း မန်နေဂျာ", NON_TEACHING, date(2020, 4, 1), "manager"),  # Burmese: native review pending
    ("F-003", "Ma Su", "မစု", "Cashier", "ငွေကိုင်", NON_TEACHING, date(2022, 4, 1), "cashier"),  # Burmese: native review pending
    ("S-001", "U Aung Naing", "ဦးအောင်နိုင်", "Driver", "ယာဉ်မောင်း", NON_TEACHING, date(2019, 6, 3), None),  # Burmese: native review pending
    ("S-002", "Daw Mya Sein", "ဒေါ်မြစိန်", "Cleaner", "သန့်ရှင်းရေး ဝန်ထမ်း", NON_TEACHING, date(2021, 1, 4), None),  # Burmese: native review pending
    ("S-003", "U Thein Win", "ဦးသိန်းဝင်း", "Security guard", "လုံခြုံရေး ဝန်ထမ်း", NON_TEACHING, date(2020, 1, 6), None),  # Burmese: native review pending
    ("S-004", "Ma Hla Hla", "မလှလှ", "Cleaner", "သန့်ရှင်းရေး ဝန်ထမ်း", NON_TEACHING, date(2021, 8, 2), None),  # Burmese: native review pending
]
DEMO_ADDRESSES = {"T-001": "No. 12, Sample Road, Yangon"}
FORMER_STAFF = "S-004"  # left on the last day of the month before last

# (code, name, position, position_my)
NORTH_STAFF = [
    ("N-001", "U Tun Lin", "Driver", "ယာဉ်မောင်း"),  # Burmese: native review pending
    ("N-002", "Daw Aye Mya", "Cleaner", "သန့်ရှင်းရေး ဝန်ထမ်း"),  # Burmese: native review pending
]
NORTH_JOINED = date(2022, 6, 1)

# (staff code, 0-based index of the day among the month's weekdays, status); every other mark is present.
PREVIOUS_MONTH_EXCEPTIONS = [
    ("T-002", 3, "late"),
    ("T-004", 7, "absent"),
    ("S-001", 10, "leave"),
    ("S-002", 10, "leave"),
    ("F-001", 14, "late"),
    ("S-003", 18, "absent"),
]
CURRENT_MONTH_EXCEPTIONS = [("T-003", 2, "late"), ("S-001", 5, "late")]

FINANCE_OFFICE_NOTE = "manager@ and cashier@ (from seed_finance) get staff records the next time seed_demo runs."


def _phone(n: int) -> str:
    return f"09 400 000 {n:03d}"


def seed_staff(demo, north, *, stdout) -> None:
    """Create or refresh the staff demo data; a failure leaves the accounts seeded before it intact."""
    try:
        with transaction.atomic():
            today = timezone.localdate()
            previous = _previous_month(today)
            seeded = _seed_demo_records(demo, today)
            _seed_north_records(north)
            admin = User.objects.get(email=ADMIN_EMAIL)
            _seed_previous_month(demo, admin, seeded, *previous)
            _seed_current_month(demo, admin, seeded, today)
    except (IntegrityError, RuleError) as exc:
        raise CommandError(
            f"The demo accounts and passwords were refreshed, but the staff demo data could not be: {exc}"
        ) from exc

    linked = sum(1 for s in seeded if s.user_id is not None)
    month = f"{services.MONTH_NAMES[previous[1] - 1]} {previous[0]}"
    stdout.write(
        f"Staff: demo {len(seeded)} records ({linked} linked), {month} closed; north {len(NORTH_STAFF)} records."
    )
    logins = [_login(demo, name) for name in FINANCE_OFFICE_LOGINS]
    if any(login is None or not StaffMember.objects.filter(user=login).exists() for login in logins):
        stdout.write(FINANCE_OFFICE_NOTE)


def _previous_month(today: date) -> tuple[int, int]:
    return (today.year - 1, 12) if today.month == 1 else (today.year, today.month - 1)


def _login(school, name: str) -> User | None:
    return User.objects.filter(
        email=f"{name}@{EMAIL_DOMAIN}", school=school, role__in=services.STAFF_LOGIN_ROLES
    ).first()


def _seed_demo_records(demo, today: date) -> list[StaffMember]:
    """The seeded Demo records, in table order. F-002 and F-003 only when their login exists."""
    year, month = _previous_month(today)
    former_left_on = month_bounds(*_previous_month(date(year, month, 1)))[1]
    seeded = []
    for n, (code, name, name_my, position, position_my, staff_type, joined_on, login_name) in enumerate(
        DEMO_STAFF, start=1
    ):
        login = _login(demo, login_name) if login_name else None
        if login_name in FINANCE_OFFICE_LOGINS and login is None:
            continue
        refreshed = {
            "full_name": name, "name_my": name_my, "position": position, "position_my": position_my,
            "staff_type": staff_type, "phone": _phone(n), "address": DEMO_ADDRESSES.get(code, ""),
            "is_active": True,
        }
        record, _ = StaffMember.objects.update_or_create(
            school=demo,
            staff_code=code,
            defaults=refreshed,
            create_defaults={
                **refreshed, "joined_on": joined_on, "left_on": former_left_on if code == FORMER_STAFF else None,
            },
        )
        if login is not None and record.user_id is None and not StaffMember.objects.filter(user=login).exists():
            record.user = login
            record.save(update_fields=["user"])
        if record.user_id is not None:
            _fill_contact_from_login(record)
        seeded.append(record)
    return seeded


def _fill_contact_from_login(record: StaffMember) -> None:
    """Fill the record's blank email and phone from its linked login; never overwrite."""
    login = record.user
    filled = {
        field: getattr(login, field)
        for field in ("email", "phone")
        if not getattr(record, field) and getattr(login, field)
    }
    if filled:
        for field, value in filled.items():
            setattr(record, field, value)
        record.save(update_fields=list(filled))


def _seed_north_records(north) -> None:
    for n, (code, name, position, position_my) in enumerate(NORTH_STAFF, start=len(DEMO_STAFF) + 1):
        refreshed = {
            "full_name": name, "position": position, "position_my": position_my,
            "staff_type": NON_TEACHING, "phone": _phone(n), "is_active": True,
        }
        StaffMember.objects.update_or_create(
            school=north, staff_code=code, defaults=refreshed,
            create_defaults={**refreshed, "joined_on": NORTH_JOINED},
        )


def _weekdays(first: date, last: date) -> list[date]:
    days = (first + timedelta(days=i) for i in range((last - first).days + 1))
    return [d for d in days if d.weekday() < 5]


def _mark_weekdays(demo, admin, seeded, first: date, last: date, exceptions) -> None:
    """Mark the seeded people on each weekday from ``first`` (a month's 1st) to ``last``, only where no mark exists.

    The exception index counts the month's weekdays from the 1st.
    """
    status_for = {(code, index): status for code, index, status in exceptions}
    existing = set(
        StaffAttendance.objects.filter(school=demo, staff__in=seeded, date__range=(first, last))
        .values_list("staff_id", "date")
    )
    for index, day in enumerate(_weekdays(first, last)):
        entries = [
            services.MarkEntry(staff=s, status=status_for.get((s.staff_code, index), "present"))
            for s in seeded
            if s.is_active and s.employed_on(day) and (s.pk, day) not in existing
        ]
        if entries:
            services.save_day(actor=admin, school=demo, day=day, entries=entries, audit=False)


def _seed_previous_month(demo, admin, seeded, year: int, month: int) -> None:
    """Every weekday of the month, then close it. A closed month is never touched."""
    if month_is_closed(demo, year, month):
        return
    first, last = month_bounds(year, month)
    _mark_weekdays(demo, admin, seeded, first, last, PREVIOUS_MONTH_EXCEPTIONS)
    if StaffAttendance.objects.filter(school=demo, date__range=(first, last)).exists():
        services.close_month(actor=admin, school=demo, year=year, month=month, audit=False)


def _seed_current_month(demo, admin, seeded, today: date) -> None:
    """Weekdays from the 1st to yesterday (none on the 1st), left open. Today stays unmarked."""
    if month_is_closed(demo, today.year, today.month):
        return
    first = today.replace(day=1)
    _mark_weekdays(demo, admin, seeded, first, today - timedelta(days=1), CURRENT_MONTH_EXCEPTIONS)
