from django.db import migrations

FIRST = [
    ("admission", "Admission fee", "ဝင်ခွင့်ကြေး", "4010", True, False),
    ("tuition", "Tuition fee", "ကျောင်းလခ", "4000", False, False),
    ("hostel", "Hostel fee", "အဆောင်ကြေး", "4020", False, True),
    ("transport", "Transport fee", "ကျောင်းကားကြေး", "4030", False, True),
    ("other", "Books and activities", "စာအုပ်နှင့် လှုပ်ရှားမှုကြေး", "4040", True, False),
]


def add(apps, schema_editor):
    """A school that was set up before billing existed gets the same first fees as a new one (ledger.setup_school)."""
    Account, FeeCategory = apps.get_model("finance", "Account"), apps.get_model("finance", "FeeCategory")
    for school in Account.objects.order_by().values_list("school", flat=True).distinct():
        if FeeCategory.objects.filter(school=school).exists():
            continue
        accounts = dict(Account.objects.filter(school=school).values_list("code", "pk"))
        for kind, en, my, code, one_time, optional in FIRST:
            if code in accounts:
                FeeCategory.objects.create(
                    school_id=school, kind=kind, name_en=en, name_my=my, income_account_id=accounts[code],
                    one_time=one_time, optional=optional,
                )


class Migration(migrations.Migration):
    dependencies = [("finance", "0002_fees_and_billing")]
    operations = [migrations.RunPython(add, migrations.RunPython.noop)]
