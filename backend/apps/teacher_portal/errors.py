"""API errors with a stable code, so the frontend can translate them.

Body: {"code": "...", "params": {...}, "fields": {field: code}}. DRF returns a
dictionary ``detail`` unchanged, so the shared settings need no custom handler.
"""

from rest_framework.exceptions import APIException


class ApiError(APIException):
    def __init__(self, code, status=400, params=None, fields=None):
        super().__init__(code)
        self.status_code = status
        self.code, self.fields = code, fields or {}
        self.detail = {"code": code, "params": params or {}, "fields": self.fields}
