"""Every error reaches the browser in both languages: {message: {en, my}, fields: {name: {en, my}}}."""
from django.db.models import ProtectedError
from rest_framework import exceptions
from rest_framework.views import exception_handler


class BizError(exceptions.APIException):
    """A business rule was broken. Raising it rolls back the surrounding transaction."""

    status_code = 400

    def __init__(self, en, my):
        super().__init__(en)
        self.message = {"en": en, "my": my}


def fail(en, my):
    raise BizError(en, my)


FIELD = {
    "required": "ဒီအကွက်ကို ဖြည့်ပါ",
    "blank": "ဒီအကွက်ကို ဖြည့်ပါ",
    "null": "ဒီအကွက်ကို ဖြည့်ပါ",
    "empty": "ဖိုင်က ဗလာဖြစ်နေပါတယ်",
    "min_value": "ဂဏန်းက အရမ်းနည်းနေပါတယ်",
    "max_value": "ဂဏန်းက အရမ်းများနေပါတယ်",
    "max_length": "စာလုံးရေ များလွန်းပါတယ်",
    "does_not_exist": "ရွေးထားတဲ့အချက်ကို မတွေ့ပါ",
    "unique": "ဒါက ရှိပြီးသား ဖြစ်ပါတယ်",
}
STATUS = {
    401: ("Please sign in again.", "ကျေးဇူးပြု၍ ပြန်ဝင်ပါ။"),
    403: ("You do not have permission to do this.", "ဒါကို လုပ်ဆောင်ခွင့် မရှိပါ။"),
    404: ("Not found.", "ရှာမတွေ့ပါ။"),
    405: ("This action is not allowed.", "ဒီလုပ်ဆောင်ချက်ကို ခွင့်မပြုပါ။"),
    429: ("Too many attempts. Wait a minute and try again.", "ကြိုးစားမှု များလွန်းပါတယ်။ တစ်မိနစ်စောင့်ပြီး ပြန်ကြိုးစားပါ။"),
}


def _first(detail):
    while isinstance(detail, (list, dict)) and "message" not in detail:
        items = list(detail.values()) if isinstance(detail, dict) else detail
        detail = next((i for i in items if i), None)
        if detail is None:
            return {"message": "Invalid value", "code": "invalid"}
    return detail


def handler(exc, context):
    if isinstance(exc, ProtectedError):
        exc = BizError("This record is in use.", "ဒီမှတ်တမ်းကို အသုံးပြုနေပါတယ်။")
    response = exception_handler(exc, context)
    if response is None:
        return None
    fields = {}
    if isinstance(exc, BizError):
        message = exc.message
    elif isinstance(exc, exceptions.ValidationError):
        details = exc.get_full_details()
        if isinstance(details, dict):
            for name, detail in details.items():
                first = _first(detail)
                fields[name] = {
                    "en": str(first["message"]),
                    "my": FIELD.get(first["code"], "ဒီအကွက်ကို ပြန်စစ်ပါ"),
                }
        message = {"en": "Please check the marked fields.", "my": "အမှတ်အသားပြထားတဲ့ အကွက်တွေကို ပြန်စစ်ပါ။"}
    else:
        en, my = STATUS.get(response.status_code, (str(getattr(exc, "detail", exc)), "လုပ်ဆောင်၍ မရပါ။"))
        message = {"en": en, "my": my}
    response.data = {"message": message, "fields": fields}
    return response
