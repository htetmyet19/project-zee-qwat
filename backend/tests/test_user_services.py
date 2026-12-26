import pytest
from helpers import link_parts

from apps.accounts.models import Role, User
from apps.accounts.services import (
    AccountRuleError,
    InvalidActivationLink,
    activate_account,
    create_school_user,
    deactivate_user,
    issue_activation_link,
    reactivate_user,
    reset_password,
    update_school_user,
)
from apps.audit.models import AuditLog


def test_create_school_user_is_pending_in_actor_school(school_admin, school, mailoutbox):
    user, link = create_school_user(actor=school_admin, email="New@Demo.test", full_name="New", role=Role.FACULTY)
    assert (user.email, user.school, user.status) == ("new@demo.test", school, "pending")
    log = AuditLog.objects.get(action="user.created")
    assert log.changes["role"] == [None, "faculty"] and len(mailoutbox) == 1


def test_create_rejects_duplicate_email_any_case(school_admin, make_user):
    make_user(email="t@demo.test")
    with pytest.raises(AccountRuleError, match="already exists"):
        create_school_user(actor=school_admin, email=" T@DEMO.test", full_name="T", role=Role.FACULTY)


def test_create_rejects_super_admin_role(school_admin):
    with pytest.raises(AccountRuleError, match="can't be assigned"):
        create_school_user(actor=school_admin, email="s@demo.test", full_name="S", role=Role.SUPER_ADMIN)


def test_update_records_diff_and_role_change(school_admin, make_user):
    u = make_user(email="t@demo.test", full_name="Old")
    update_school_user(actor=school_admin, user=u, changes={"full_name": "New", "phone": u.phone})
    assert AuditLog.objects.get(action="user.updated").changes == {"full_name": ["Old", "New"]}
    update_school_user(actor=school_admin, user=u, changes={"role": Role.FINANCE})
    assert AuditLog.objects.get(action="user.role_changed").changes == {"role": ["faculty", "finance"]}


def test_update_with_no_changes_writes_no_audit(school_admin, make_user):
    u = make_user(email="t@demo.test")
    update_school_user(actor=school_admin, user=u, changes={"full_name": u.full_name})
    assert not AuditLog.objects.exists()


def test_admin_cannot_change_own_role_or_deactivate_self(school_admin):
    with pytest.raises(AccountRuleError, match="own role"):
        update_school_user(actor=school_admin, user=school_admin, changes={"role": Role.FACULTY})
    with pytest.raises(AccountRuleError, match="own account"):
        deactivate_user(actor=school_admin, user=school_admin)


def test_deactivate_and_reactivate(school_admin, make_user):
    u = make_user(email="t@demo.test")
    assert deactivate_user(actor=school_admin, user=u).status == "inactive"
    with pytest.raises(AccountRuleError, match="already inactive"):
        deactivate_user(actor=school_admin, user=u)
    user, link = reactivate_user(actor=school_admin, user=u)
    assert user.status == "active" and link is None


def test_reactivating_pending_user_issues_link(school_admin, make_user):
    u = make_user(email="p@demo.test", password=None, is_active=False)
    _, link = reactivate_user(actor=school_admin, user=u)
    assert link is not None


def test_reset_password_invalidates_old_password_and_old_link(school_admin, make_user):
    # Adapted from the brief: issue_activation_link now refuses users with a
    # usable password (controller ruling 2), so the "old link" is the one from
    # an earlier reset that the user never used.
    u = make_user(email="t@demo.test")                          # active, password "Str0ng-pass-123"
    uid, old_token = link_parts(reset_password(actor=school_admin, user=u))
    u.refresh_from_db()
    assert not u.check_password("Str0ng-pass-123") and u.status == "pending"
    reset_password(actor=school_admin, user=u)
    with pytest.raises(InvalidActivationLink):
        activate_account(uidb64=uid, token=old_token, password="Brand-new-pass-77")
    assert AuditLog.objects.filter(action="user.password_reset").count() == 2


def test_reset_password_refused_for_inactive_user(school_admin, make_user):
    with pytest.raises(AccountRuleError, match="Activate this user"):
        reset_password(actor=school_admin, user=make_user(email="t@demo.test", is_active=False))


def test_admin_cannot_reset_own_password(school_admin, mailoutbox):
    # Resetting changes the session auth hash: the admin would be signed out
    # mid-action and lose the one-time link. Refused before any write.
    with pytest.raises(AccountRuleError, match="your own password"):
        reset_password(actor=school_admin, user=school_admin)
    school_admin.refresh_from_db()
    assert school_admin.check_password("Str0ng-pass-123")
    assert not AuditLog.objects.exists() and mailoutbox == []


def test_audit_changes_never_contain_password(school_admin, make_user):
    u = make_user(email="t@demo.test")
    reset_password(actor=school_admin, user=u)
    assert all("password" not in log.changes for log in AuditLog.objects.all())


# --- Controller rulings and extra rules ---------------------------------------


def test_deactivate_then_reactivate_does_not_revive_old_link(school_admin, make_user):
    u = make_user(email="p@demo.test", password=None)
    old_uid, old_token = link_parts(issue_activation_link(u))
    deactivate_user(actor=school_admin, user=u)
    _, new_link = reactivate_user(actor=school_admin, user=u)
    with pytest.raises(InvalidActivationLink):
        activate_account(uidb64=old_uid, token=old_token, password="Brand-new-pass-77")
    uid, token = link_parts(new_link)
    activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")
    u.refresh_from_db()
    assert u.status == "active"


def test_issue_activation_link_refuses_user_with_usable_password(make_user, mailoutbox):
    with pytest.raises(ValueError, match="usable password"):
        issue_activation_link(make_user(email="t@demo.test"))
    assert mailoutbox == []


def test_every_rule_error_message_is_exact(school_admin, make_user):
    u = make_user(email="t@demo.test")
    cases = [
        (lambda: create_school_user(actor=school_admin, email="T@demo.test", full_name="T", role=Role.FACULTY),
         "A user with this email already exists."),
        (lambda: create_school_user(actor=school_admin, email="s@demo.test", full_name="S", role=Role.SUPER_ADMIN),
         "This role can't be assigned here."),
        (lambda: update_school_user(actor=school_admin, user=school_admin, changes={"role": Role.FACULTY}),
         "You can't change your own role."),
        (lambda: deactivate_user(actor=school_admin, user=school_admin),
         "You can't deactivate your own account."),
        (lambda: reactivate_user(actor=school_admin, user=u),
         "This user is already active."),
        (lambda: reset_password(actor=school_admin, user=school_admin),
         "You can't reset your own password here."),
    ]
    for call, message in cases:
        with pytest.raises(AccountRuleError) as exc:
            call()
        assert str(exc.value) == message


def test_update_rejects_unknown_fields_and_super_admin_role(school_admin, make_user):
    u = make_user(email="t@demo.test")
    with pytest.raises(ValueError, match="is_active"):
        update_school_user(actor=school_admin, user=u, changes={"is_active": False})
    with pytest.raises(AccountRuleError, match="can't be assigned"):
        update_school_user(actor=school_admin, user=u, changes={"role": Role.SUPER_ADMIN})
    u.refresh_from_db()
    assert (u.is_active, u.role) == (True, Role.FACULTY) and not AuditLog.objects.exists()


def test_update_email_is_normalized_and_checked_for_duplicates(school_admin, make_user):
    make_user(email="taken@demo.test")
    u = make_user(email="t@demo.test")
    with pytest.raises(AccountRuleError, match="already exists"):
        update_school_user(actor=school_admin, user=u, changes={"email": " TAKEN@demo.test "})
    update_school_user(actor=school_admin, user=u, changes={"email": " T@Demo.Test "})
    assert not AuditLog.objects.exists()  # same address, different case: no change
    update_school_user(actor=school_admin, user=u, changes={"email": " New@Demo.Test "})
    u.refresh_from_db()
    assert u.email == "new@demo.test"
    assert AuditLog.objects.get(action="user.updated").changes == {"email": ["t@demo.test", "new@demo.test"]}


def test_every_change_is_audited_in_actor_school_without_sensitive_fields(school_admin, school, make_user):
    u, _ = create_school_user(actor=school_admin, email="n@demo.test", full_name="N", role=Role.STUDENT)
    update_school_user(actor=school_admin, user=u, changes={"phone": "0912345"})
    deactivate_user(actor=school_admin, user=u)
    reactivate_user(actor=school_admin, user=u)
    reset_password(actor=school_admin, user=u)
    logs = AuditLog.objects.order_by("created_at", "id")
    assert [log.action for log in logs] == [
        "user.created", "user.updated", "user.deactivated", "user.activated", "user.password_reset",
    ]
    assert all(log.school == school and log.actor == school_admin for log in logs)
    assert logs[0].changes == {
        "email": [None, "n@demo.test"], "full_name": [None, "N"], "phone": [None, ""],
        "role": [None, "student"], "preferred_language": [None, "en"],
    }
    for log in logs:
        assert set(log.changes) <= {"email", "full_name", "phone", "role", "preferred_language"}


def test_failed_rule_leaves_no_partial_change(school_admin, make_user, mailoutbox):
    u = make_user(email="t@demo.test", is_active=False)
    with pytest.raises(AccountRuleError):
        reset_password(actor=school_admin, user=u)
    u.refresh_from_db()
    assert u.check_password("Str0ng-pass-123") and not AuditLog.objects.exists() and mailoutbox == []


def test_create_requires_actor_with_school(make_user):
    root = make_user(email="root@demo.test", role=Role.SUPER_ADMIN, school=None)
    with pytest.raises(ValueError, match="belongs to a school"):
        create_school_user(actor=root, email="n@demo.test", full_name="N", role=Role.FACULTY)


def test_duplicate_email_lost_race_still_gives_rule_error(school_admin, make_user, monkeypatch, mailoutbox):
    # Simulate another request creating the same email between the check and the save.
    monkeypatch.setattr("apps.accounts.services._check_email_free", lambda *a, **k: None)
    make_user(email="t@demo.test")
    with pytest.raises(AccountRuleError, match="already exists"):
        create_school_user(actor=school_admin, email="T@demo.test", full_name="T", role=Role.FACULTY)
    assert not AuditLog.objects.exists() and mailoutbox == []


# --- Task 12 controller rulings: defence in depth and the mutual-removal race --


@pytest.mark.parametrize("action", ["update", "deactivate", "reactivate", "reset"])
def test_services_refuse_a_user_from_another_school(school_admin, make_user, other_school, action, mailoutbox):
    victim = make_user(email="x@other.test", school=other_school, is_active=(action != "reactivate"))
    calls = {
        "update": lambda: update_school_user(actor=school_admin, user=victim, changes={"full_name": "Hacked"}),
        "deactivate": lambda: deactivate_user(actor=school_admin, user=victim),
        "reactivate": lambda: reactivate_user(actor=school_admin, user=victim),
        "reset": lambda: reset_password(actor=school_admin, user=victim),
    }
    with pytest.raises(ValueError, match="another school"):
        calls[action]()
    victim.refresh_from_db()
    assert victim.full_name == "Test User" and victim.check_password("Str0ng-pass-123")
    assert not AuditLog.objects.exists() and mailoutbox == []


def _active_school_admins(school):
    return User.objects.filter(school=school, role=Role.SCHOOL_ADMIN, is_active=True).count()


def test_demoted_admin_cannot_demote_the_other_admin(school, school_admin, make_user):
    second = make_user(email="second@demo.test", role=Role.SCHOOL_ADMIN)
    stale_second = User.objects.get(pk=second.pk)  # what second's in-flight request still holds
    update_school_user(actor=school_admin, user=second, changes={"role": Role.FACULTY})
    with pytest.raises(AccountRuleError) as exc:
        update_school_user(actor=stale_second, user=school_admin, changes={"role": Role.FACULTY})
    assert str(exc.value) == "You no longer have permission to do this."
    school_admin.refresh_from_db()
    assert school_admin.role == Role.SCHOOL_ADMIN and _active_school_admins(school) == 1


def test_deactivated_admin_cannot_deactivate_the_other_admin(school, school_admin, make_user):
    second = make_user(email="second@demo.test", role=Role.SCHOOL_ADMIN)
    stale_second = User.objects.get(pk=second.pk)
    deactivate_user(actor=school_admin, user=second)
    with pytest.raises(AccountRuleError) as exc:
        deactivate_user(actor=stale_second, user=school_admin)
    assert str(exc.value) == "You no longer have permission to do this."
    school_admin.refresh_from_db()
    assert school_admin.is_active and _active_school_admins(school) == 1


def test_demoted_admin_cannot_deactivate_the_other_admin(school, school_admin, make_user):
    second = make_user(email="second@demo.test", role=Role.SCHOOL_ADMIN)
    stale_second = User.objects.get(pk=second.pk)
    update_school_user(actor=school_admin, user=second, changes={"role": Role.FACULTY})
    with pytest.raises(AccountRuleError, match="no longer have permission"):
        deactivate_user(actor=stale_second, user=school_admin)
    assert _active_school_admins(school) == 1


def test_active_admins_can_still_demote_and_deactivate_each_other(school, school_admin, make_user):
    second = make_user(email="second@demo.test", role=Role.SCHOOL_ADMIN)
    third = make_user(email="third@demo.test", role=Role.SCHOOL_ADMIN)
    update_school_user(actor=second, user=third, changes={"role": Role.FINANCE})
    deactivate_user(actor=school_admin, user=second)
    assert _active_school_admins(school) == 1
    assert AuditLog.objects.filter(action__in=["user.role_changed", "user.deactivated"]).count() == 2
