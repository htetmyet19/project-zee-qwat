from urllib.parse import parse_qs, urlsplit

from apps.accounts.services import ActivationLink


def link_parts(link: ActivationLink) -> tuple[str, str]:
    """Return (uid, token) from an activation link's query string."""
    query = parse_qs(urlsplit(link.url).query)
    return query["uid"][0], query["token"][0]
