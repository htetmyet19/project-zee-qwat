from decimal import Decimal

import pytest

from apps.finance.models import Invoice, JournalEntry, Notification, Payment


def test_installments_add_up_exactly_and_one_time_fees_come_first(desk):
    totals = [desk.bill(i).total for i in range(3)]
    assert totals == [33330 + 20000, 33330, 33340]


def test_optional_fee_only_for_students_who_chose_it(desk):
    desk.call("accountant", "post", f"students/{desk.student.pk}/options", {"categories": [desk.fees["hostel"].pk]})
    assert desk.bill().total == 33330 + 20000 + 16665


def test_preview_creates_nothing_and_billing_twice_is_skipped(desk):
    data = {"installment": desk.parts[0].pk, "date": str(desk.today), "preview": True}
    rows = desk.call("accountant", "post", "invoices/bill", data).data["rows"]
    assert rows[0]["total"] == 53330 and not Invoice.objects.exists()
    desk.bill()
    desk.bill()
    assert Invoice.objects.count() == 1


def test_invoice_posts_to_ledger_and_tells_the_guardian(desk):
    desk.bill()
    assert desk.balance("1100") == 53330
    assert desk.balance("4000") == -33330 and desk.balance("4010") == -20000
    assert Notification.objects.count() == 1


def test_concession_lowers_new_invoices(desk):
    data = {
        "student": desk.student.pk, "kind": "sibling", "category": desk.fees["tuition"].pk, "percent": 10,
        "starts": str(desk.today), "ends": str(desk.today), "reason": "x",
    }
    pk = desk.call("accountant", "post", "concessions", data).data["id"]
    desk.approve("manager", "concession", pk)
    assert desk.bill().total == 53330 - 3333
    assert desk.balance("4900") == 3333


def test_concession_on_an_invoice_makes_a_credit_note(desk):
    invoice = desk.bill()
    data = {
        "student": desk.student.pk, "kind": "waiver", "invoice": invoice.pk, "amount": 10000,
        "starts": str(desk.today), "ends": str(desk.today), "reason": "x",
    }
    desk.approve("manager", "concession", desk.call("accountant", "post", "concessions", data).data["id"])
    invoice.refresh_from_db()
    assert invoice.balance == 43330 and invoice.credit_notes.count() == 1


def test_partial_payment_then_advance_is_used_on_the_next_invoice(desk):
    invoice = desk.bill()
    desk.pay(50000)
    invoice.refresh_from_db()
    assert invoice.balance == 3330
    receipt = desk.pay(10000).data
    assert Decimal(receipt["unallocated"]) == 6670 and desk.balance("2100") == -6670
    second = desk.bill(1)
    second.refresh_from_db()
    assert second.balance == 33330 - 6670 and desk.balance("2100") == 0
    assert desk.balance("1100") == second.balance


def test_double_click_makes_one_receipt(desk):
    import uuid

    desk.bill()
    key = uuid.uuid4()
    first, again = desk.pay(1000, key=key).data, desk.pay(1000, key=key).data
    assert first["id"] == again["id"] and Payment.objects.count() == 1


def test_transfer_waits_for_a_second_person_and_cannot_repeat(desk):
    invoice = desk.bill()
    assert desk.pay(5000, account=desk.bank, ok=False).status_code == 400  # no reference
    item = desk.pay(5000, role="accountant", account=desk.bank, reference="TX1").data
    invoice.refresh_from_db()
    assert item["status"] == "pending" and invoice.paid == 0 and desk.balance("1001") == 0
    assert desk.pay(5000, account=desk.bank, reference="tx1", ok=False).status_code == 400
    assert desk.call("accountant", "post", f"payments/{item['id']}/verify", ok=False).status_code == 400
    assert desk.call("cashier", "post", f"payments/{item['id']}/verify", ok=False).status_code == 403
    done = desk.call("manager", "post", f"payments/{item['id']}/verify").data
    invoice.refresh_from_db()
    assert done["number"] and invoice.paid == 5000 and desk.balance("1001") == 5000


def test_rejected_transfer_reference_can_be_entered_again(desk):
    item = desk.pay(5000, account=desk.bank, reference="TX1").data
    desk.call("accountant", "post", f"payments/{item['id']}/reject", {"note": "not found"})
    assert desk.pay(5000, account=desk.bank, reference="TX1").data["status"] == "pending"


def test_chosen_invoices_cannot_exceed_the_payment(desk):
    invoice = desk.bill()
    data = {"requested": [{"invoice": invoice.pk, "amount": 9000}]}
    assert desk.pay(5000, data=data, ok=False).status_code == 400
    desk.pay(9000, data={"requested": [{"invoice": invoice.pk, "amount": 4000}]})
    invoice.refresh_from_db()
    assert invoice.paid == 4000


def test_credit_note_on_a_paid_invoice_can_then_be_refunded(desk):
    invoice = desk.bill()
    receipt = desk.pay(53330).data
    ask = lambda role, **d: desk.call(role, "post", "corrections", {"reason": "x", **d}, ok=False)  # noqa: E731
    assert ask("cashier", kind="refund", payment=receipt["id"], amount=10000).status_code == 400
    credit = ask("cashier", kind="credit_note", invoice=invoice.pk, amount=10000).data
    desk.approve("manager", "correction", credit["id"])
    invoice.refresh_from_db()
    assert (invoice.balance, invoice.paid, invoice.credited) == (0, 43330, 10000)
    assert desk.balance("2100") == -10000
    refund = ask("cashier", kind="refund", payment=receipt["id"], amount=10000).data
    desk.approve("manager", "correction", refund["id"])
    assert desk.balance("2110") == -10000 and desk.balance("1000") == 53330
    desk.call("cashier", "post", f"corrections/{refund['id']}/pay", {"account": desk.cash.pk, "date": str(desk.today)})
    assert desk.balance("2110") == 0 and desk.balance("1000") == 43330
    again = desk.call("cashier", "post", f"corrections/{refund['id']}/pay", {"account": desk.cash.pk, "date": str(desk.today)}, ok=False)
    assert again.status_code == 400 and desk.balance("1000") == 43330


def test_receipt_reversal_reopens_the_invoice(desk):
    invoice = desk.bill()
    receipt = desk.pay(60000).data
    item = desk.call("cashier", "post", "corrections", {"kind": "reversal", "payment": receipt["id"], "reason": "wrong student"}).data
    desk.approve("manager", "correction", item["id"])
    invoice.refresh_from_db()
    assert invoice.balance == invoice.total == 53330
    assert desk.balance("1000") == 0 and desk.balance("2100") == 0 and desk.balance("1100") == 53330
    assert Payment.objects.get().status == "reversed"


def test_late_fee_is_added_once(desk, yesterday):
    invoice = desk.bill()
    Invoice.objects.filter(pk=invoice.pk).update(due_date=yesterday)
    assert desk.call("accountant", "post", "invoices/late-fees").data["count"] == 1
    assert desk.call("accountant", "post", "invoices/late-fees").data["count"] == 0
    invoice.refresh_from_db()
    assert invoice.balance == 58330 and desk.balance("4100") == -5000


def test_reminder_goes_out_once_a_day(desk):
    invoice = desk.bill()
    send = lambda: desk.call("cashier", "post", "invoices/remind", {"invoices": [invoice.pk]}).data["count"]  # noqa: E731
    assert (send(), send()) == (1, 0)


def test_remind_everyone_only_reaches_overdue_invoices(desk, yesterday):
    late, _ = desk.bill(0), desk.bill(1)
    Invoice.objects.filter(pk=late.pk).update(due_date=yesterday)
    assert desk.call("cashier", "post", "invoices/remind", {"all_overdue": True}).data["count"] == 1


def test_posted_records_cannot_be_deleted(desk):
    invoice = desk.bill()
    desk.pay(100)
    for model in (Invoice, Payment, JournalEntry):
        with pytest.raises(RuntimeError):
            model.objects.first().delete()
        with pytest.raises(RuntimeError):
            model.objects.all().delete()
    assert desk.call("admin", "delete", f"invoices/{invoice.pk}", ok=False).status_code == 403
