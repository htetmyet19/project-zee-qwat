from datetime import date, datetime, timezone
from decimal import Decimal

from apps.audit.models import AuditAction, AuditLog
from apps.audit.request import get_client_ip, get_user_agent
from apps.audit.services import diff_fields, record_audit

LONG_SCOPED_IPV6 = "fe80::1%" + "a" * 40


def test_record_audit_stores_target_and_changes(school, school_admin, make_user):
    target = make_user(email="t@demo.test")
    log = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED,
                       target=target, changes={"full_name": ["A", "B"]}, ip="10.0.0.1")
    assert (log.target_type, log.target_id, log.changes, log.ip_address) == ("user", str(target.pk), {"full_name": ["A", "B"]}, "10.0.0.1")


def test_record_audit_strips_sensitive_fields(school, school_admin):
    log = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED,
                       target=school_admin, changes={"password": ["x", "y"], "last_login": [1, 2], "phone": ["1", "2"]})
    assert log.changes == {"phone": ["1", "2"]}


def test_diff_fields_returns_only_changed():
    assert diff_fields({"a": 1, "b": 2}, {"a": 1, "b": 3}) == {"b": [2, 3]}


def test_get_client_ip_trusts_forwarded_for_only_when_enabled(rf, settings):
    req = rf.get("/", HTTP_X_FORWARDED_FOR="203.0.113.5, 10.0.0.1", REMOTE_ADDR="127.0.0.1")
    settings.TRUST_X_FORWARDED_FOR = True
    assert get_client_ip(req) == "203.0.113.5"
    settings.TRUST_X_FORWARDED_FOR = False
    assert get_client_ip(req) == "127.0.0.1"


def test_get_user_agent_truncates_to_300_chars(rf):
    assert len(get_user_agent(rf.get("/", HTTP_USER_AGENT="x" * 500))) == 300
    assert get_user_agent(rf.get("/")) == ""


def test_get_client_ip_falls_back_to_remote_addr_for_junk_forwarded_for(rf, settings):
    settings.TRUST_X_FORWARDED_FOR = True
    for junk in ("unknown", "1.2.3.4:5678", "not an ip", "fe80::1%eth0", LONG_SCOPED_IPV6):
        req = rf.get("/", HTTP_X_FORWARDED_FOR=junk, REMOTE_ADDR="127.0.0.1")
        assert get_client_ip(req) == "127.0.0.1"


def test_get_client_ip_returns_none_when_no_valid_ip(rf, settings):
    settings.TRUST_X_FORWARDED_FOR = True
    req = rf.get("/", HTTP_X_FORWARDED_FOR="unknown", REMOTE_ADDR=LONG_SCOPED_IPV6)
    assert get_client_ip(req) is None


def test_get_client_ip_returns_normalized_ipv6(rf, settings):
    settings.TRUST_X_FORWARDED_FOR = True
    req = rf.get("/", HTTP_X_FORWARDED_FOR="2001:0DB8:0000:0000:0000:0000:0000:0001", REMOTE_ADDR="127.0.0.1")
    assert get_client_ip(req) == "2001:db8::1"


def test_record_audit_saves_ip_from_malicious_forwarded_for(rf, settings, school, school_admin):
    settings.TRUST_X_FORWARDED_FOR = True
    for junk, expected in (("unknown", "127.0.0.1"), (LONG_SCOPED_IPV6, "127.0.0.1")):
        req = rf.get("/", HTTP_X_FORWARDED_FOR=junk, REMOTE_ADDR="127.0.0.1")
        log = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED,
                           target=school_admin, ip=get_client_ip(req))
        log.refresh_from_db()
        assert log.ip_address == expected
    req = rf.get("/", HTTP_X_FORWARDED_FOR="unknown", REMOTE_ADDR="garbage")
    log = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED,
                       target=school_admin, ip=get_client_ip(req))
    log.refresh_from_db()
    assert log.ip_address is None


def test_record_audit_stores_dates_and_decimals_as_strings(school, school_admin):
    log = record_audit(
        school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=school_admin,
        changes={
            "date_of_birth": [date(2010, 1, 2), date(2010, 1, 3)],
            "paid_at": [None, datetime(2026, 12, 26, 9, 30, tzinfo=timezone.utc)],
            "fee": [Decimal("150000.00"), Decimal("175000.50")],
        },
    )
    assert AuditLog.objects.get(pk=log.pk).changes == {
        "date_of_birth": ["2010-01-02", "2010-01-03"],
        "paid_at": [None, "2026-12-26T09:30:00Z"],
        "fee": ["150000.00", "175000.50"],
    }
