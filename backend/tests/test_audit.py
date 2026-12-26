from apps.audit.models import AuditAction
from apps.audit.request import get_client_ip, get_user_agent
from apps.audit.services import diff_fields, record_audit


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
    for junk in ("unknown", "1.2.3.4:5678", "not an ip"):
        req = rf.get("/", HTTP_X_FORWARDED_FOR=junk, REMOTE_ADDR="127.0.0.1")
        assert get_client_ip(req) == "127.0.0.1"


def test_get_client_ip_returns_none_when_no_valid_ip(rf, settings):
    settings.TRUST_X_FORWARDED_FOR = True
    req = rf.get("/", HTTP_X_FORWARDED_FOR="unknown", REMOTE_ADDR="garbage")
    assert get_client_ip(req) is None
