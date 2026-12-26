"""Invoices, payments, credits and refunds. Every change to a student's money first locks the student row."""
import datetime
from decimal import Decimal

from django.db.models import Q
from django.utils import timezone

from apps.audit.models import audit
from apps.common.errors import fail
from apps.students.models import Student

from . import ledger
from .ledger import lock, money_transaction, next_number, post, rounded, settings_for
from .models import (
    ZERO, Allocation, Concession, CreditNote, FollowUp, Invoice, InvoiceLine, MoneyAccount, Notification, Payment,
)


def notify(student, user, en, my):
    Notification.objects.create(
        school=student.school, guardian=student.guardian, student=student, created_by=user, text_en=en, text_my=my
    )


def ks(amount):
    return f"{amount:,.0f}"


# ---------- Invoices ----------


def _concession_lines(student, charges, date, step):
    """Approved concessions as negative lines. A category can never go below zero."""
    left = {}
    for category, amount in charges:
        left[category] = left.get(category, ZERO) + amount
    full = dict(left)
    found = Concession.objects.filter(
        student=student, status="approved", invoice=None, starts__lte=date, ends__gte=date
    ).order_by("id")
    labels = {
        "scholarship": ("Scholarship", "ပညာသင်ဆု"), "sibling": ("Sibling discount", "မောင်နှမလျှော့ငွေ"),
        "waiver": ("Fee waiver", "ကင်းလွတ်ခွင့်"), "other": ("Discount", "လျှော့ငွေ"),
    }
    lines = []
    for concession in found:
        budget = concession.amount
        for category in list(left):
            if concession.category_id and concession.category_id != category.pk:
                continue
            wanted = budget if concession.percent is None else rounded(full[category] * concession.percent / 100, step)
            cut = min(wanted, left[category])
            if cut <= 0:
                continue
            left[category] -= cut
            if concession.percent is None:
                budget -= cut
            en, my = labels[concession.kind]
            lines.append((category, f"{en}: {category.name_en}", f"{my} - {category.name_my}", -cut))
    return lines


def _create_invoice(student, user, date, due, charges, discounts, installment=None):
    """charges and discounts: (category, english, burmese, amount)."""
    school = student.school
    total = sum(l[3] for l in charges + discounts)
    invoice = Invoice.objects.create(
        school=school, student=student, installment=installment, created_by=user, issue_date=date, due_date=due,
        original_due_date=due, total=total, balance=total,
        number=next_number(school, settings_for(school, date).invoice_prefix, date),
    )
    InvoiceLine.objects.bulk_create(
        [InvoiceLine(invoice=invoice, category=c, text_en=en, text_my=my, amount=a) for c, en, my, a in charges]
        + [InvoiceLine(invoice=invoice, kind="discount", category=c, text_en=en, text_my=my, amount=a) for c, en, my, a in discounts]
    )
    lines = [(ledger.RECEIVABLE, total, 0), (ledger.DISCOUNTS, -sum(l[3] for l in discounts), 0)]
    lines += [(category.income_account, 0, amount) for category, _, _, amount in charges]
    post(school, user, date, f"Invoice {invoice.number}", lines, "invoice", invoice)
    audit(user, "post", invoice, total=total)
    use_credit(student, user, date)
    notify(
        student, user, f"Invoice {invoice.number} for {student.name_en}: {ks(total)} Ks, due {due}.",
        f"{student.name_my} အတွက် ငွေတောင်းခံလွှာ {invoice.number}။ {ks(total)} ကျပ်၊ {due} နောက်ဆုံး။",
    )
    return invoice


def installment_charges(structure, installment, student, step):
    """One-time fees fall in the first installment. Rounding differences fall in the last one."""
    parts = list(structure.installments.all())
    before = sum((p.percent for p in parts if p.order < installment.order), ZERO)
    after = before + installment.percent
    chosen = {o.category_id for o in student.fee_options.all()}
    charges = []
    for item in structure.items.all():
        category = item.category
        if category.optional and category.pk not in chosen:
            continue
        if category.kind == "admission" and student.admission_year_id != structure.academic_year_id:
            continue
        if category.one_time:
            amount = item.amount if installment.pk == parts[0].pk else ZERO
        else:
            to = item.amount if after >= 100 else rounded(item.amount * after / 100, step)
            amount = to - (rounded(item.amount * before / 100, step) if before else ZERO)
        if amount > 0:
            charges.append((category, category.name_en, category.name_my, amount))
    return charges


@money_transaction
def bill_installment(installment, user, date, student_ids=None, preview=False):
    structure = installment.structure
    school = structure.school
    if structure.status != structure.PUBLISHED or structure.effective_from > date:
        fail("Publish this fee structure before billing.", "ငွေမတောင်းခံမီ ဒီကြေးနှုန်းဇယားကို ထုတ်ပြန်ပါ။")
    step = settings_for(school, date).rounding
    students = Student.objects.filter(school=school, grade=structure.grade, is_active=True)
    if structure.branch_id:
        students = students.filter(branch=structure.branch)
    if student_ids:
        students = students.filter(pk__in=student_ids)
    students = students.select_related("school", "guardian", "grade").prefetch_related("fee_options").order_by("pk")
    if not preview:
        students = students.select_for_update(of=("self",))
    # A branch price replaces the general one, so the same installment number is only billed once per year.
    done = set(
        Invoice.objects.filter(
            school=school, installment__order=installment.order,
            installment__structure__academic_year=structure.academic_year, installment__structure__grade=structure.grade,
        ).values_list("student_id", flat=True)
    )
    due = max(installment.due_date, date)
    rows = []
    for student in students:
        row = {"student": {"id": student.pk, "code": student.code, "en": student.name_en, "my": student.name_my}}
        rows.append(row)
        if student.pk in done:
            row["skip"] = {"en": "Already billed", "my": "တောင်းခံပြီးသား"}
            continue
        charges = installment_charges(structure, installment, student, step)
        discounts = _concession_lines(student, [(c, a) for c, _, _, a in charges], date, step)
        if not charges:
            row["skip"] = {"en": "Nothing to bill", "my": "တောင်းခံရန် မရှိပါ"}
            continue
        row["charges"] = sum(c[3] for c in charges)
        row["discount"] = -sum((d[3] for d in discounts), ZERO)
        row["total"] = row["charges"] - row["discount"]
        if not preview:
            row["number"] = _create_invoice(student, user, date, due, charges, discounts, installment).number
    return {"due_date": due, "rows": rows}


@money_transaction
def charge_once(student, user, date, due, category, amount, text):
    student = lock(student)
    if due < date:
        fail("The due date is before the invoice date.", "နောက်ဆုံးရက်က တောင်းခံသည့်ရက်ထက် စောနေပါတယ်။")
    charges = [(category, text or category.name_en, text or category.name_my, amount)]
    discounts = _concession_lines(student, [(category, amount)], date, settings_for(student.school, date).rounding)
    return _create_invoice(student, user, date, due, charges, discounts)


@money_transaction
def add_late_fees(school, user, date):
    """Adds each structure's late fee once to invoices past their due date and grace days."""
    ledger.check_date(school, date)
    count = 0
    overdue = Invoice.objects.filter(school=school, balance__gt=0, due_date__lt=date, installment__structure__late_fee__gt=0)
    overdue = overdue.exclude(lines__kind=InvoiceLine.LATE).select_related("installment__structure", "student")
    for invoice in overdue.order_by("student_id", "id"):
        structure = invoice.installment.structure
        if date <= invoice.due_date + datetime.timedelta(days=structure.grace_days):
            continue
        lock(invoice.student)
        invoice = lock(invoice)
        if not invoice.balance or invoice.lines.filter(kind=InvoiceLine.LATE).exists():
            continue
        fee = structure.late_fee
        InvoiceLine.objects.create(invoice=invoice, kind="late_fee", text_en="Late fee", text_my="နောက်ကျကြေး", amount=fee)
        invoice.total += fee
        invoice.balance += fee
        invoice.save(update_fields=["total", "balance"])
        post(school, user, date, f"Late fee {invoice.number}", [(ledger.RECEIVABLE, fee, 0), (ledger.LATE_INCOME, 0, fee)], "invoice", invoice)
        audit(user, "late_fee", invoice, amount=fee)
        count += 1
    return count


# ---------- Payments ----------


def _allocate(payment, wanted=None):
    """Use unallocated money on invoices: the chosen ones, otherwise the oldest due first."""
    used = ZERO
    invoices = Invoice.objects.select_for_update().filter(student_id=payment.student_id, balance__gt=0)
    limits = {int(row["invoice"]): row["amount"] for row in wanted or []}
    if limits:
        invoices = invoices.filter(pk__in=limits)
    for invoice in invoices.order_by("due_date", "id"):
        amount = min(payment.unallocated, invoice.balance)
        if limits:
            amount = min(amount, Decimal(str(limits[invoice.pk])))
        if amount <= 0:
            continue
        row, created = Allocation.objects.get_or_create(payment=payment, invoice=invoice, defaults={"amount": amount})
        if not created:
            row.amount += amount
            row.save(update_fields=["amount"])
        invoice.paid += amount
        invoice.balance -= amount
        invoice.save(update_fields=["paid", "balance"])
        payment.unallocated -= amount
        used += amount
    payment.save(update_fields=["unallocated"])
    return used


def use_credit(student, user, date):
    """Use earlier advance payments on open invoices."""
    for payment in Payment.objects.select_for_update(of=("self",)).filter(
        student=student, status=Payment.POSTED, unallocated__gt=0
    ).order_by("id"):
        used = _allocate(payment)
        if used:
            lines = [(ledger.STUDENT_CREDIT, used, 0), (ledger.RECEIVABLE, 0, used)]
            post(student.school, user, date, f"Advance used from {payment.number}", lines, "payment", payment)


@money_transaction
def record_payment(student, user, account, date, amount, request_key, reference="", evidence=None, requested=None):
    student = lock(student)
    school = student.school
    before = Payment.objects.filter(school=school, request_key=request_key).first()
    if before:
        return before
    ledger.check_date(school, date)
    ledger.check_register(school, [account.ledger_id], date)
    if not account.is_active:
        fail("This payment method is switched off.", "ဒီငွေပေးချေနည်းကို ပိတ်ထားပါတယ်။")
    reference = reference.strip()
    if account.kind != MoneyAccount.CASH:
        if not reference:
            fail("Enter the transfer reference number.", "ငွေလွှဲအမှတ်စဉ်ကို ထည့်ပါ။")
        if Payment.objects.filter(account=account, reference__iexact=reference, status__in=["pending", "posted"]).exists():
            fail("This transfer was already recorded.", "ဒီငွေလွှဲကို စာရင်းသွင်းပြီးသား ဖြစ်ပါတယ်။")
    chosen = [{"invoice": r["invoice"].pk, "amount": str(r["amount"])} for r in requested or []]
    if any(r["invoice"].student_id != student.pk for r in requested or []):
        fail("An invoice belongs to another student.", "ငွေတောင်းခံလွှာက အခြားကျောင်းသားရဲ့ ဖြစ်နေပါတယ်။")
    if sum((r["amount"] for r in requested or []), ZERO) > amount:
        fail("The invoice amounts are more than the payment.", "ခွဲဝေငွေက ပေးငွေထက် များနေပါတယ်။")
    payment = Payment.objects.create(
        school=school, student=student, account=account, date=date, amount=amount, reference=reference,
        evidence=evidence or "", requested=chosen, request_key=request_key, created_by=user,
    )
    if account.kind == MoneyAccount.CASH:
        _post_payment(payment, user)
    else:
        audit(user, "record", payment, amount=amount)
    return payment


def _post_payment(payment, user):
    school = payment.school
    payment.status = Payment.POSTED
    payment.number = next_number(school, settings_for(school, payment.date).receipt_prefix, payment.date)
    payment.unallocated = payment.amount
    payment.save()
    used = _allocate(payment, payment.requested)
    lines = [
        (payment.account.ledger, payment.amount, 0), (ledger.RECEIVABLE, 0, used),
        (ledger.STUDENT_CREDIT, 0, payment.amount - used),
    ]
    post(school, user, payment.date, f"Receipt {payment.number}", lines, "payment", payment)
    audit(user, "post", payment, amount=payment.amount)
    student = payment.student
    notify(
        student, user, f"We received {ks(payment.amount)} Ks for {student.name_en}. Receipt {payment.number}.",
        f"{student.name_my} အတွက် {ks(payment.amount)} ကျပ် လက်ခံရရှိပါပြီ။ ပြေစာ {payment.number}။",
    )


@money_transaction
def verify_payment(payment, user, accept, note=""):
    lock(payment.student)
    payment = lock(payment)
    if payment.status != Payment.PENDING:
        fail("This payment was already checked.", "ဒီငွေပေးချေမှုကို စစ်ဆေးပြီးပါပြီ။")
    if payment.created_by_id == user.pk:
        fail("A different person must check this transfer.", "ဒီငွေလွှဲကို အခြားသူတစ်ဦးက စစ်ဆေးရပါမည်။")
    if not accept and not note:
        fail("Write the reason.", "အကြောင်းရင်း ရေးပါ။")
    payment.verified_by, payment.verified_at, payment.note = user, timezone.now(), note
    if accept:
        _post_payment(payment, user)
    else:
        payment.status = Payment.REJECTED
        payment.save()
        audit(user, "reject", payment, note=note)
        notify(
            payment.student, user, f"The transfer {payment.reference} could not be confirmed. Please contact the school office.",
            f"ငွေလွှဲအမှတ် {payment.reference} ကို အတည်မပြုနိုင်ပါ။ ကျောင်းရုံးခန်းကို ဆက်သွယ်ပါ။",
        )
    return payment


# ---------- Corrections ----------


def credit_invoice(invoice, user, date, amount, reason):
    """Lower an invoice. If it was already paid, the extra money becomes the student's credit."""
    lock(invoice.student)
    invoice = lock(invoice)
    if amount > invoice.total - invoice.credited:
        fail("The credit is more than the invoice.", "လျှော့ငွေက ငွေတောင်းခံလွှာထက် များနေပါတယ်။")
    release = max(amount - invoice.balance, ZERO)
    left = release
    for row in invoice.allocations.select_related("payment").order_by("-id"):
        if not left:
            break
        cut = min(left, row.amount)
        payment = lock(row.payment)
        payment.unallocated += cut
        payment.save(update_fields=["unallocated"])
        if cut == row.amount:
            row.delete()
        else:
            row.amount -= cut
            row.save(update_fields=["amount"])
        left -= cut
    invoice.credited += amount
    invoice.paid -= release
    invoice.balance = invoice.total - invoice.credited - invoice.paid
    invoice.save(update_fields=["credited", "paid", "balance"])
    note = CreditNote.objects.create(
        school=invoice.school, invoice=invoice, created_by=user, date=date, amount=amount, reason=reason,
        number=next_number(invoice.school, "CN", date),
    )
    lines = [(ledger.DISCOUNTS, amount, 0), (ledger.RECEIVABLE, 0, amount - release), (ledger.STUDENT_CREDIT, 0, release)]
    post(invoice.school, user, date, f"Credit note {note.number} for {invoice.number}", lines, "credit_note", note)
    audit(user, "credit", invoice, note=note.number, amount=amount)
    notify(
        invoice.student, user, f"{ks(amount)} Ks was taken off invoice {invoice.number}.",
        f"ငွေတောင်းခံလွှာ {invoice.number} မှ {ks(amount)} ကျပ် လျှော့ပေးပြီးပါပြီ။",
    )
    return note


def reverse_payment(payment, user, date, reason):
    lock(payment.student)
    payment = lock(payment)
    if payment.status != Payment.POSTED or payment.refunded:
        fail("This receipt cannot be reversed.", "ဒီပြေစာကို ပယ်ဖျက်၍ မရပါ။")
    used = ZERO
    for row in payment.allocations.all():
        invoice = lock(row.invoice)
        invoice.paid -= row.amount
        invoice.balance += row.amount
        invoice.save(update_fields=["paid", "balance"])
        used += row.amount
        row.delete()
    lines = [(ledger.RECEIVABLE, used, 0), (ledger.STUDENT_CREDIT, payment.unallocated, 0), (payment.account.ledger, 0, payment.amount)]
    post(payment.school, user, date, f"Reversal of receipt {payment.number}", lines, "payment_reversal", payment)
    payment.status, payment.unallocated, payment.note = Payment.REVERSED, ZERO, reason
    payment.save()
    audit(user, "reverse", payment, reason=reason)
    notify(
        payment.student, user, f"Receipt {payment.number} was cancelled: {reason}",
        f"ပြေစာ {payment.number} ကို ပယ်ဖျက်လိုက်ပါပြီ။ {reason}",
    )


def check_correction(data):
    """Used when a request is made; the same limits are enforced again when it is approved."""
    kind, payment, invoice, amount = data["kind"], data.get("payment"), data.get("invoice"), data.get("amount")
    if kind == "credit_note":
        if not invoice:
            fail("Choose an invoice.", "ငွေတောင်းခံလွှာကို ရွေးပါ။")
        if not amount or amount > invoice.total - invoice.credited:
            fail("The credit is more than the invoice.", "လျှော့ငွေက ငွေတောင်းခံလွှာထက် များနေပါတယ်။")
        return {**data, "payment": None}
    if not payment or payment.status != Payment.POSTED:
        fail("Choose a posted receipt.", "အတည်ပြုပြီး ပြေစာတစ်ခုကို ရွေးပါ။")
    if payment.corrections.filter(kind=kind, status="submitted").exists():
        fail("A request for this receipt is already waiting.", "ဒီပြေစာအတွက် တောင်းဆိုချက် စောင့်ဆိုင်းနေဆဲပါ။")
    if kind == "reversal":
        if payment.refunded:
            fail("This receipt cannot be reversed.", "ဒီပြေစာကို ပယ်ဖျက်၍ မရပါ။")
        return {**data, "invoice": None, "amount": payment.amount}
    if not amount or amount > payment.unallocated:
        fail(
            f"Only {ks(payment.unallocated)} Ks can be refunded. To refund a paid fee, first make a credit note for its invoice.",
            f"{ks(payment.unallocated)} ကျပ်သာ ပြန်အမ်းနိုင်ပါတယ်။ ပေးပြီးသားကြေးကို ပြန်အမ်းရန် ခရက်ဒစ်နုတ် အရင်လုပ်ပါ။",
        )
    return {**data, "invoice": None}


def approve_correction(item, user):
    today = timezone.localdate()
    if item.kind == item.CREDIT:
        credit_invoice(item.invoice, user, today, item.amount, item.reason)
        item.status = item.DONE
    elif item.kind == item.REVERSAL:
        reverse_payment(item.payment, user, today, item.reason)
        item.status = item.DONE
    else:
        lock(item.payment.student)
        payment = lock(item.payment)
        if payment.status != Payment.POSTED or item.amount > payment.unallocated:
            fail("There is not enough credit left to refund.", "ပြန်အမ်းရန် လက်ကျန်ငွေ မလုံလောက်တော့ပါ။")
        payment.unallocated -= item.amount
        payment.refunded += item.amount
        payment.save(update_fields=["unallocated", "refunded"])
        lines = [(ledger.STUDENT_CREDIT, item.amount, 0), (ledger.REFUNDS_PAYABLE, 0, item.amount)]
        post(item.school, user, today, f"Refund approved for {payment.number}", lines, "refund", item)


def check_funds(account, amount, date):
    if not account.is_active:
        fail("This payment method is switched off.", "ဒီငွေပေးချေနည်းကို ပိတ်ထားပါတယ်။")
    # Lock so two payouts at the same moment cannot both spend the last money.
    account = lock(account)
    if min(ledger.ledger_balance(account.ledger, date), ledger.ledger_balance(account.ledger)) < amount:
        fail("There is not enough money in this account.", "ဒီငွေစာရင်းမှာ ငွေမလုံလောက်ပါ။")


@money_transaction
def pay_refund(item, user, account, date, reference="", evidence=None):
    item = lock(item)
    if item.kind != item.REFUND or item.status != item.APPROVED:
        fail("This refund is not ready to be paid.", "ဒီငွေပြန်အမ်းမှုကို ပေးချေရန် အသင့်မဖြစ်သေးပါ။")
    check_funds(account, item.amount, date)
    lines = [(ledger.REFUNDS_PAYABLE, item.amount, 0), (account.ledger, 0, item.amount)]
    post(item.school, user, date, f"Refund paid for {item.payment.number}", lines, "refund_paid", item)
    item.status, item.paid_from, item.paid_on, item.reference = item.DONE, account, date, reference
    item.evidence = evidence or ""
    item.save()
    audit(user, "pay", item, amount=item.amount)
    student = item.payment.student
    notify(
        student, user, f"A refund of {ks(item.amount)} Ks was paid for {student.name_en}.",
        f"{student.name_my} အတွက် {ks(item.amount)} ကျပ် ပြန်အမ်းပြီးပါပြီ။",
    )
    return item


# ---------- Concessions, extensions and reminders ----------


def approve_concession(item, user):
    if not item.invoice_id:
        return
    invoice = item.invoice
    lines = invoice.lines.filter(~Q(kind=InvoiceLine.LATE))
    if item.category_id:
        lines = lines.filter(category=item.category)
    base = min(sum((l.amount for l in lines), ZERO), invoice.total - invoice.credited)
    amount = item.amount if item.percent is None else rounded(base * item.percent / 100, settings_for(item.school).rounding)
    amount = min(amount, base)
    if amount <= 0:
        fail("Nothing on this invoice can be reduced.", "ဒီငွေတောင်းခံလွှာမှာ လျှော့ပေးစရာ မရှိပါ။")
    credit_invoice(invoice, user, timezone.localdate(), amount, item.reason)


def approve_extension(item, user):
    invoice = lock(item.invoice)
    invoice.due_date = item.new_due_date
    invoice.save(update_fields=["due_date"])


@money_transaction
def remind(user, invoices):
    count = 0
    today = timezone.localdate()
    for invoice in invoices.select_related("student__guardian", "student__school"):
        # At most one reminder per invoice per day.
        if invoice.balance <= 0 or invoice.follow_ups.filter(kind="reminder", created_at__date=today).exists():
            continue
        student = invoice.student
        en = f"Reminder: {ks(invoice.balance)} Ks is due for {student.name_en} by {invoice.due_date} ({invoice.number})."
        my = f"သတိပေးချက် - {student.name_my} အတွက် {ks(invoice.balance)} ကျပ် ပေးရန်ရှိပါတယ်။ {invoice.due_date} နောက်ဆုံး ({invoice.number})။"
        notify(student, user, en, my)
        FollowUp.objects.create(school=invoice.school, invoice=invoice, created_by=user, kind="reminder", note=en)
        count += 1
    return count
