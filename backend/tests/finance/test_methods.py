"""Payment methods such as KBZPay, AYA Pay and MMQR, with the QR picture that families scan."""
import uuid

from django.core.files.uploadedfile import SimpleUploadedFile

from apps.audit.models import AuditLog
from apps.finance import billing, ledger
from apps.finance.models import MoneyAccount

from .conftest import PNG, Desk, read_file

URL = "/api/finance/money-accounts/"


def picture(name="qr.png", content=PNG):
    return SimpleUploadedFile(name, content)


def add(desk, role="manager", **extra):
    data = {"name_en": "KBZPay", "name_my": "KBZPay", "kind": "wallet", "number": "09 1", "is_active": "true", "qr": picture(), **extra}
    return desk.clients[role].post(URL, data, format="multipart")


def test_method_with_qr_is_added_and_everyone_in_finance_can_show_it(db):
    desk = Desk("qr1")
    made = add(desk)
    assert made.status_code == 201 and made.data["qr"] is True and made.data["is_active"] is True
    file = f"/api/finance/files/qr/{made.data['id']}/"
    for role in ("cashier", "clerk", "manager", "admin"):
        reply = desk.clients[role].get(file)
        assert reply.status_code == 200 and read_file(reply) == PNG
    listed = {a["id"]: a for a in desk.clients["cashier"].get("/api/finance/lookups/").data["money_accounts"]}
    assert listed[made.data["id"]]["qr"] is True and listed[desk.cash.pk]["qr"] is False
    assert desk.clients["cashier"].get(f"/api/finance/files/qr/{desk.cash.pk}/").status_code == 404


def test_only_deciders_change_a_method_because_the_qr_decides_where_money_goes(db):
    desk = Desk("qr2")
    pk = add(desk).data["id"]
    for role in ("admin", "clerk", "cashier", "faculty", "parent"):
        assert add(desk, role).status_code == 403
        assert desk.clients[role].patch(f"{URL}{pk}/edit/", {"number": "09 9"}, format="multipart").status_code == 403
    assert MoneyAccount.objects.get(pk=pk).number == "09 1"


def test_number_and_qr_are_changed_and_the_change_is_recorded(db):
    desk = Desk("qr3")
    pk = add(desk).data["id"]
    old = MoneyAccount.objects.get(pk=pk).qr.name
    reply = desk.clients["manager"].patch(f"{URL}{pk}/edit/", {"name_en": "KBZPay school", "number": "09 2", "kind": "cash", "qr": picture()}, format="multipart")
    assert reply.status_code == 200
    item = MoneyAccount.objects.get(pk=pk)
    assert (item.name_en, item.ledger.name_en, item.number, item.kind, item.is_active) == ("KBZPay school", "KBZPay school", "09 2", "wallet", True)
    assert item.qr.name != old
    log = AuditLog.objects.filter(action__endswith="edit").first()
    assert log.changes["number"] == ["09 1", "09 2"] and log.changes["qr"] == [None, "changed"]
    shown = desk.clients["admin"].get("/api/finance/audit/?q=KBZPay school").data["results"][0]
    assert shown["label"] == "KBZPay school" and shown["detail"] == {"number": "09 1 → 09 2", "qr": "changed"}
    # Without a new picture the old one stays, until it is removed on purpose.
    assert desk.clients["manager"].patch(f"{URL}{pk}/edit/", {"number": "09 3"}, format="json").data["qr"] is True
    assert desk.clients["manager"].patch(f"{URL}{pk}/edit/", {"number": ""}, format="json").data["number"] == ""
    assert desk.clients["manager"].patch(f"{URL}{pk}/edit/", {"remove_qr": True}, format="json").data["qr"] is False


def test_qr_must_be_a_picture(db):
    desk = Desk("qr4")
    assert add(desk, qr=picture("qr.pdf", b"%PDF-1.4 x")).status_code == 400
    assert add(desk, qr=picture("qr.png", b"<script>")).status_code == 400


def test_other_schools_cannot_see_or_change_it(db):
    desk, other = Desk("qr5"), Desk("qr6")
    pk = add(desk).data["id"]
    assert other.clients["admin"].get(f"/api/finance/files/qr/{pk}/").status_code == 404
    assert other.clients["manager"].patch(f"{URL}{pk}/edit/", {"number": "x"}, format="json").status_code == 404


def test_daily_report_shows_each_method_in_its_own_column(db):
    desk = Desk("qr7")
    methods = [ledger.add_money_account(desk.school, None, name_en=n, name_my=n, kind="wallet") for n in ("KBZPay", "AYA Pay")]
    for method, amount in zip(methods, (1000, 2500)):
        payment = billing.record_payment(desk.student, desk.users["cashier"], method, desk.today, amount, uuid.uuid4(), f"T{amount}")
        billing.verify_payment(payment, desk.users["manager"], True)
    report = desk.clients["manager"].get(f"/api/finance/reports/collections/?start={desk.today}&end={desk.today}").data
    assert [c["en"] if "en" in c else c["label"]["en"] for c in report["columns"]] == ["Date", "KBZPay", "AYA Pay", "Total"]
    assert [int(v) for k, v in report["rows"][0].items() if k != "date"] == [1000, 2500, 3500]
