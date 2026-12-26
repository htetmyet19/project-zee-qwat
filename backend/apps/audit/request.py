import ipaddress

from django.conf import settings

USER_AGENT_MAX_LENGTH = 300


def _valid_ip(value: str | None) -> str | None:
    if not value:
        return None
    try:
        ip = ipaddress.ip_address(value.strip())
    except ValueError:
        return None
    if getattr(ip, "scope_id", None):
        return None  # zoned IPv6 (fe80::1%eth0) does not fit the inet column
    return str(ip)


def get_client_ip(request) -> str | None:
    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if settings.TRUST_X_FORWARDED_FOR and forwarded_for:
        candidate = _valid_ip(forwarded_for.split(",")[0])
        if candidate:
            return candidate
    return _valid_ip(request.META.get("REMOTE_ADDR"))


def get_user_agent(request) -> str:
    return request.META.get("HTTP_USER_AGENT", "")[:USER_AGENT_MAX_LENGTH]
