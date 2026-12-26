import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from openpyxl import Workbook, load_workbook

from apps.audit.models import AuditLog
from apps.finance.models import Invoice, Payment, SalaryProfile, Supplier
from apps.finance.sheets import EXPORTS, IMPORTS, MAX_ROWS


def book(response):
    assert response.status_code == 200, getattr(response, "data", response)
    return load_workbook(io.BytesIO(response.content))


def xlsx(*rows):
    out, wb = io.BytesIO(), Workbook()
    for row in rows:
        wb.active.append(row)
    wb.save(out)
    return SimpleUploadedFile("data.xlsx", out.getvalue())


def send(desk, kind, *rows, preview=False, role="accountant", ok=True):
    return desk.call(role, "post", f"import/{kind}", {"file": xlsx(*rows), "preview": str(preview).lower()}, form=True, ok=ok).data


PAY = ["Student ID", "Date", "Amount", "Paid by", "Transfer number"]


def test_every_list_opens_in_excel_in_both_languages(desk):
    desk.bill()
    desk.pay(1000)
    desk.staff()
    desk.call("accountant", "post", "payroll", {"month": str(desk.today.replace(day=1))})
    for name in EXPORTS:
        for lang in ("en", "my"):
            wb = book(desk.call("admin", "get", f"{name}?file=xlsx&lang={lang}"))
            assert len(wb.worksheets) == 2, name
    sheet = book(desk.call("admin", "get", "payments?file=xlsx&lang=en")).worksheets[0]
    row = dict(zip([c.value for c in sheet[1]], [c.value for c in sheet[2]]))
    assert row["Amount"] == 1000 and row["Date"].date() == desk.today and row["Student ID"] == "S1"
    assert "zq_payments" in sheet.tables


def test_export_keeps_filters_roles_and_schools_apart(desk, other):
    desk.bill()
    desk.pay(1000)
    other.bill()
    assert book(desk.call("cashier", "get", "invoices?file=xlsx&q=nobody")).worksheets[0].max_row == 1
    names = book(desk.call("cashier", "get", "export?lang=en")).sheetnames
    assert "Bills" in names and "Salaries by month" not in names and "Account book" not in names
    assert desk.call("cashier", "get", "export?only=payroll", ok=False).status_code == 404
    assert desk.call("cashier", "get", "salaries?file=xlsx", ok=False).status_code == 403
    assert desk.call("parent", "get", "export", ok=False).status_code == 403
    every = book(desk.call("admin", "get", "export?lang=en"))
    assert len(every.sheetnames) == len(EXPORTS) + 1
    assert every["Bills"].max_row == 2
    assert AuditLog.objects.filter(school=desk.school, action="export").exists()


def test_text_in_a_file_is_never_a_formula(desk):
    desk.student.name_en = "=1+1"
    desk.student.save()
    cell = book(desk.call("admin", "get", "students?file=xlsx&lang=en")).worksheets[0]["B2"]
    assert (cell.value, cell.data_type) == ("=1+1", "s") or cell.quotePrefix


def test_payments_preview_saves_nothing_then_saves_once(desk):
    invoice = desk.bill()
    rows = [PAY, ["S1", desk.today, 1000, "Cash office", None], ["s1", str(desk.today), "၂,၀၀၀", "Bank", "T-9"]]
    seen = send(desk, "payments", *rows, preview=True)
    assert seen["counts"] == {"new": 2, "changed": 0, "same": 0, "error": 0} and not seen["saved"]
    assert not Payment.objects.exists() and desk.balance("1000") == 0
    assert send(desk, "payments", *rows)["saved"]
    invoice.refresh_from_db()
    assert invoice.paid == 1000 and desk.balance("1000") == 1000
    # A transfer from a file still waits for a second person.
    assert Payment.objects.get(reference="T-9").status == "pending"
    again = send(desk, "payments", *rows)
    assert again["counts"]["same"] == 2 and Payment.objects.count() == 2


def test_two_equal_cash_payments_in_one_file_are_both_real(desk):
    row = ["S1", desk.today, 500, "Cash office"]
    assert send(desk, "payments", PAY, row, row)["counts"]["new"] == 2
    assert send(desk, "payments", PAY, row, row, row)["counts"] == {"new": 1, "changed": 0, "same": 2, "error": 0}
    assert Payment.objects.count() == 3


def test_one_wrong_row_stops_the_whole_file(desk):
    out = send(
        desk, "payments", PAY, ["S1", desk.today, 1000, "Cash office"], ["NOPE", desk.today, 1000, "Cash office"], ["S1", "soon", 1000, "Cash office"],
        ["S1", desk.today, -5, "Cash office"], ["S1", desk.today, 10, "Bank", ""], [None, desk.today, 10, "Bank"],
    )
    assert not out["saved"] and out["counts"]["error"] == 5 and out["counts"]["new"] == 1
    assert all(r["error"]["en"] and r["error"]["my"] for r in out["rows"][1:])
    assert not Payment.objects.exists() and desk.balance("1000") == 0
    assert AuditLog.objects.filter(action="import").count() == 0


def test_import_rules_on_columns_files_and_roles(desk, other):
    assert send(desk, "payments", ["Student ID", "Date"], ["S1", desk.today], ok=False)["message"]["en"].startswith("These columns are missing: Amount, Paid by")
    assert "no rows" in send(desk, "payments", PAY, ok=False)["message"]["en"]
    assert str(MAX_ROWS) in send(desk, "payments", PAY, *[["S1", desk.today, 1, "Cash office"]] * (MAX_ROWS + 1), ok=False)["message"]["en"]
    broken = SimpleUploadedFile("x.xlsx", b"not excel")
    assert desk.call("admin", "post", "import/payments", {"file": broken}, form=True, ok=False).status_code == 400
    assert desk.call("cashier", "get", "import/payments", ok=False).status_code == 403
    assert desk.call("admin", "get", "import/users", ok=False).status_code == 404
    other.student.code = "X9"
    other.student.save()
    assert send(desk, "payments", PAY, ["X9", desk.today, 1, "Cash office"])["counts"]["error"] == 1


def test_charges_and_suppliers(desk):
    charge = [["Student ID", "Fee", "Amount", "Bill date", "Pay by", "What it is for"], ["S1", "Books and activities", 7000, desk.today, desk.today, "Trip"]]
    assert send(desk, "charges", *charge)["saved"]
    assert Invoice.objects.get().total == 7000 and desk.balance("1100") == 7000
    assert send(desk, "charges", *charge)["counts"]["same"] == 1 and Invoice.objects.count() == 1
    shops = [["မြန်မာအမည်", "ဖုန်း"], ["ဆိုင်", 912345]]
    assert send(desk, "suppliers", *shops)["counts"]["new"] == 1 and send(desk, "suppliers", *shops)["counts"]["same"] == 1
    assert Supplier.objects.get().phone == "912345"


@pytest.mark.parametrize("lang", ["en", "my"])
def test_salary_file_can_be_changed_and_sent_back(desk, lang):
    """Both the template and the export work as an import file."""
    desk.staff()
    for step, path in enumerate((f"import/salaries?lang={lang}", f"salaries?file=xlsx&lang={lang}"), 1):
        wb = book(desk.call("accountant", "get", path))
        sheet = wb.worksheets[0]
        column = next(c.column for c in sheet[1] if c.value.strip(" *") in ("Salary", "လစာ"))
        sheet.cell(2, column).value = 300000 + step
        out = io.BytesIO()
        wb.active = 1
        wb.save(out)
        file = SimpleUploadedFile("s.xlsx", out.getvalue())
        data = desk.call("accountant", "post", "import/salaries", {"file": file, "preview": "false"}, form=True).data
        assert data["counts"] == {"new": 0, "changed": 1, "same": 0, "error": 0}, data
        assert SalaryProfile.objects.get().base == 300000 + step


def test_columns_have_different_names():
    """Excel repairs, and so damages, a table with two equal column names."""
    for _, _, _, _, columns in EXPORTS.values():
        for i in (0, 1):
            assert len({c[i].casefold() for c in columns}) == len(columns)


def test_templates_open(desk):
    for kind in IMPORTS:
        assert len(book(desk.call("manager", "get", f"import/{kind}?lang=my")).worksheets) == 2
