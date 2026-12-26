"""Small input reader. Collects one stable error code per field."""

import datetime as dt
import re
import uuid
from decimal import Decimal

from apps.integration.errors import ApiError

MYANMAR_DIGITS = str.maketrans("၀၁၂၃၄၅၆၇၈၉", "0123456789")


def normalize_digits(value):
    return value.translate(MYANMAR_DIGITS)


def parse_number(value, decimal_places=2):
    """'၄၅', '45', 45 -> Decimal(45). Returns None when it is not a plain number."""
    if isinstance(value, bool) or not isinstance(value, (str, int, float)):
        return None
    text = normalize_digits(str(value)).strip()
    if not re.fullmatch(r"[0-9]{1,4}(\.[0-9]{1,2})?", text):
        return None
    number = Decimal(text)
    return number if number == round(number, decimal_places) else None


def parse_uuid(value):
    try:
        return uuid.UUID(value) if isinstance(value, str) else None
    except ValueError:
        return None


class Form:
    def __init__(self, data):
        if not hasattr(data, "get"):
            raise ApiError("invalid_request")
        self.data, self.errors = data, {}

    def text(self, name, limit, required=True):
        value = self.data.get(name)
        value = value.replace("\x00", "").strip() if isinstance(value, str) else ""
        if required and not value:
            self.errors[name] = "required"
        elif len(value) > limit:
            self.errors[name] = "too_long"
        return value

    def choice(self, name, options):
        value = self.data.get(name)
        if not isinstance(value, str) or value not in options:
            self.errors[name] = "required" if value in (None, "") else "invalid_choice"
        return value

    def id(self, name, required=True):
        raw = self.data.get(name)
        value = parse_uuid(raw)
        if value is None and (required or raw not in (None, "")):
            self.errors[name] = "required"
        return value

    def date(self, name, required=True):
        return self._moment(name, required, dt.date, "%Y-%m-%d")

    def datetime(self, name, zone, required=True):
        """Browser local time ("2026-01-05T16:00") read in the school's timezone."""
        value = self._moment(name, required, dt.datetime, "%Y-%m-%dT%H:%M")
        return value.replace(tzinfo=zone) if value else None

    def _moment(self, name, required, kind, pattern):
        raw = self.data.get(name)
        if raw in (None, ""):
            if required:
                self.errors[name] = "required"
            return None
        try:
            value = dt.datetime.strptime(raw, pattern)
        except (TypeError, ValueError):
            self.errors[name] = "invalid_date"
            return None
        return value.date() if kind is dt.date else value

    def number(self, name, minimum=0, maximum=None, decimal_places=2):
        raw = self.data.get(name)
        if raw in (None, ""):
            self.errors[name] = "required"
            return None
        value = parse_number(raw, decimal_places)
        if value is None:
            self.errors[name] = "invalid_number"
        elif value < minimum or (maximum is not None and value > maximum):
            self.errors[name] = "out_of_range"
        return value

    def check(self):
        if self.errors:
            raise ApiError("validation_failed", fields=self.errors)
