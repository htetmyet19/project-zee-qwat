from datetime import timedelta
from decimal import Decimal

import pytest
from academic_factories import enrol, make_grade, make_section, make_student, make_year

from apps.finance.models import Invoice, JournalEntry, Payment


def test_installments_add_up_exactly_and_one_time_fees_come_first(desk):
    totals = [desk.bill(i).total for i in range(3)]
    assert totals == [33330 + 20000, 33330, 33340]


def test_optional_fee_only_for_students_who_chose_it(desk):
    desk.call("clerk", "post", f"students/{desk.student.pk}/options", {"categories": [desk.fees["hostel"].pk]})
    assert desk.bill().total == 33330 + 20000 + 16665


def test_preview_creates_nothing_and_billing_twice_is_skipped(desk):
    data = {"installment": desk.parts[0].pk, "date": str(desk.today), "preview": True}
    rows = desk.call("clerk", "post", "invoices/bill", data).data["rows"]
    assert rows[0]["total"] == 53330 and not Invoice.objects.exists()
    desk.bill()
    desk.bill()
    assert Invoice.objects.count() == 1


def test_invoice_posts_to_ledger(desk):
    desk.bill()
    assert desk.balance("1100") == 53330
    assert desk.balance("4000") == -33330 and desk.balance("4010") == -20000


def test_concession_lowers_new_invoices(desk):
    data = {
        "student": desk.student.pk, "kind": "sibling", "category": desk.fees["tuition"].pk, "percent": 10,
        "starts": str(desk.today), "ends": str(desk.today), "reason": "x",
    }
    pk = desk.call("clerk", "post", "concessions", data).data["id"]
    desk.approve("manager", "concession", pk)
    assert desk.bill().total == 53330 - 3333
    assert desk.balance("4900") == 3333


def test_concession_on_an_invoice_makes_a_credit_note(desk):
    invoice = desk.bill()
    data = {
        "student": desk.student.pk, "kind": "waiver", "invoice": invoice.pk, "amount": 10000,
        "starts": str(desk.today), "ends": str(desk.today), "reason": "x",
    }
    desk.approve("manager", "concession", desk.call("clerk", "post", "concessions", data).data["id"])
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
    item = desk.pay(5000, role="clerk", account=desk.bank, reference="TX1").data
    invoice.refresh_from_db()
    assert item["status"] == "pending" and invoice.paid == 0 and desk.balance("1001") == 0
    assert desk.pay(5000, account=desk.bank, reference="tx1", ok=False).status_code == 400
    assert desk.call("clerk", "post", f"payments/{item['id']}/verify", ok=False).status_code == 400
    assert desk.call("cashier", "post", f"payments/{item['id']}/verify", ok=False).status_code == 403
    done = desk.call("manager", "post", f"payments/{item['id']}/verify").data
    invoice.refresh_from_db()
    assert done["number"] and invoice.paid == 5000 and desk.balance("1001") == 5000


def test_rejected_transfer_reference_can_be_entered_again(desk):
    item = desk.pay(5000, account=desk.bank, reference="TX1").data
    desk.call("clerk", "post", f"payments/{item['id']}/reject", {"note": "not found"})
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
    assert desk.call("clerk", "post", "invoices/late-fees").data["count"] == 1
    assert desk.call("clerk", "post", "invoices/late-fees").data["count"] == 0
    invoice.refresh_from_db()
    assert invoice.balance == 58330 and desk.balance("4100") == -5000


def test_posted_records_cannot_be_deleted(desk):
    invoice = desk.bill()
    desk.pay(100)
    for model in (Invoice, Payment, JournalEntry):
        with pytest.raises(RuntimeError):
            model.objects.first().delete()
        with pytest.raises(RuntimeError):
            model.objects.all().delete()
    assert desk.call("admin", "delete", f"invoices/{invoice.pk}", ok=False).status_code == 403


def shares(desk, start):
    desk.enrolment.start_date = start
    desk.enrolment.save()
    return [invoice and invoice.total for invoice in (desk.bill(i) for i in range(3))]


def test_a_student_who_joins_halfway_pays_from_the_month_of_joining(desk):
    # The test year has 12 months. Joining in July leaves 6 of them: 50,000 of the 100,000, all in the later installments.
    first = desk.enrolment.start_date.replace(month=7, day=20)
    assert shares(desk, first)[0] == 20000  # only the admission fee, which is paid once
    totals = list(Invoice.objects.order_by("id").values_list("total", flat=True))
    assert totals == [20000, 16660, 33340]


def test_a_school_can_ask_the_full_price_from_everyone(desk):
    desk.structure.part_year = False
    desk.structure.save()
    assert shares(desk, desk.enrolment.start_date.replace(month=7))[1:] == [33330, 33340]


def test_admission_is_only_paid_in_the_first_year(desk):
    old = make_year(desk.school, "Old", desk.year.start_date - timedelta(days=365), desk.year.start_date - timedelta(days=1), is_current=False)
    enrol(desk.student, make_section(old, desk.grade))
    assert desk.bill().total == 33330


def test_only_students_of_the_grade_who_are_still_here_are_billed(desk, yesterday):
    left, elsewhere = make_student(desk.school, "S2", "B"), make_student(desk.school, "S3", "C")
    enrol(left, desk.section, end_date=yesterday)
    enrol(elsewhere, make_section(desk.year, make_grade(desk.school, "G2", 2)))
    make_student(desk.school, "S4", "D")
    desk.bill()
    assert set(Invoice.objects.values_list("student__admission_no", flat=True)) == {"S1"}


def test_a_family_can_still_pay_after_the_student_left(desk, yesterday):
    invoice = desk.bill()
    desk.enrolment.end_date = yesterday
    desk.enrolment.save()
    desk.student.is_active = False
    desk.student.save()
    assert desk.call("cashier", "get", "students?q=S1").data["count"] == 1
    desk.pay(53330)
    invoice.refresh_from_db()
    assert invoice.balance == 0


def test_students_come_from_the_admin_records_with_a_burmese_name_only_when_there_is_one(desk):
    row = desk.call("cashier", "get", "students?q=S1").data["results"][0]
    assert (row["code"], row["name_en"], row["name_my"], row["grade"]["en"], row["section"]["en"]) == ("S1", "A", "A", "G1", "G1 A")
    desk.student.name_my = "အောင်"
    desk.student.save()
    assert desk.call("cashier", "get", f"students/{desk.student.pk}").data["name_my"] == "အောင်"
    make_student(desk.school, "S2", "No class")
    assert desk.call("cashier", "get", "students?q=S2").data["results"][0]["grade"] is None
    assert desk.call("manager", "delete", f"students/{desk.student.pk}", ok=False).status_code == 403


def test_fee_prices_are_approved_then_published(desk):
    today = str(desk.today)
    data = {
        "academic_year": desk.year.pk, "grade": desk.grade.pk, "effective_from": today, "late_fee": 0, "grace_days": 7,
        "items": [{"category": desk.fees["tuition"].pk, "amount": 5000}], "installments": [{"percent": 60, "due_date": today}],
    }
    assert desk.call("clerk", "post", "fee-structures", data, ok=False).status_code == 400
    item = desk.call("clerk", "post", "fee-structures", {**data, "installments": [{"percent": 100, "due_date": today}]}).data
    assert item["part_year"] and item["approval"]["needs"] == "admin"
    assert desk.call("clerk", "post", f"fee-structures/{item['id']}/publish", ok=False).status_code == 400
    desk.approve("admin", "fee-structure", item["id"])
    assert desk.call("clerk", "post", f"fee-structures/{item['id']}/publish").data["status"] == "published"


def test_a_new_due_date_needs_the_manager(desk, yesterday):
    invoice = desk.bill()
    later = desk.today + timedelta(days=10)
    item = desk.call("cashier", "post", "extensions", {"invoice": invoice.pk, "new_due_date": str(later), "reason": "x"}).data
    desk.approve("manager", "extension", item["id"])
    invoice.refresh_from_db()
    assert (invoice.due_date, invoice.original_due_date) == (later, desk.today)
    note = desk.call("cashier", "post", f"invoices/{invoice.pk}/follow-up", {"note": "Called"}).data
    assert note["follow_ups"][0]["note"] == "Called"
