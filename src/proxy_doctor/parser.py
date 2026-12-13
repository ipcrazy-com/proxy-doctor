"""Proxy URL normalization, shorthand parsing, credential redaction, and lint checks."""

from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import quote, urlsplit

SUPPORTED_SCHEMES = ("http", "https", "socks5", "socks5h", "socks4", "socks4a")


@dataclass(frozen=True)
class ParsedProxy:
    """Normalized proxy target with redacted display label and pre-flight warnings."""

    raw_input: str
    url: str
    scheme: str
    host: str
    port: int
    has_auth: bool
    display: str
    warnings: tuple[str, ...]


def _encode_userinfo(username: str, password: str) -> str:
    return f"{quote(username, safe='')}:{quote(password, safe='')}"


def parse_proxy(raw: str, default_scheme: str = "http") -> ParsedProxy:
    """Parse common proxy formats into a safe URL and redacted label.

    Supported formats:
      - http://user:pass@host:port
      - socks5h://user:pass@host:port
      - socks5://host:port
      - user:pass@host:port
      - host:port:user:pass
      - host:port
    """
    text = raw.strip()
    if not text:
        raise ValueError("Empty proxy entry")

    scheme_fallback = default_scheme.lower().strip()
    if scheme_fallback not in SUPPORTED_SCHEMES:
        raise ValueError(f"Unsupported default scheme: {default_scheme!r}")

    if "://" in text:
        scheme_part, rest = text.split("://", 1)
        scheme = scheme_part.lower().strip()
        if scheme not in SUPPORTED_SCHEMES:
            raise ValueError(f"Unsupported proxy scheme: {scheme!r}")
        normalized = _normalize_authority(scheme, rest)
    else:
        # Handle host:port:user:pass shorthand (even when password contains '@' or ':')
        parts = text.split(":", 3) if not text.startswith("[") else []
        if len(parts) == 4 and parts[1].isdigit() and "@" not in parts[0]:
            host, port_str, user, pwd = parts[0], parts[1], parts[2], parts[3]
            normalized = f"{scheme_fallback}://{_encode_userinfo(user, pwd)}@{host}:{port_str}"
        else:
            normalized = _normalize_authority(scheme_fallback, text)

    parsed = urlsplit(normalized)
    if not parsed.hostname or parsed.port is None:
        raise ValueError(f"Proxy must include both host and port: {redact_proxy_string(text)}")

    if not (1 <= parsed.port <= 65535):
        raise ValueError(f"Proxy port out of range: {parsed.port}")

    host_fmt = f"[{parsed.hostname}]" if ":" in parsed.hostname else parsed.hostname
    has_auth = parsed.username is not None
    display = f"{parsed.scheme}://{host_fmt}:{parsed.port}"
    if has_auth:
        display = f"{parsed.scheme}://***@{host_fmt}:{parsed.port}"

    warnings: list[str] = []
    if parsed.scheme == "socks5":
        warnings.append("LOCAL_DNS_RISK: use socks5h:// for remote DNS resolution")
    elif parsed.scheme == "socks4":
        warnings.append("LOCAL_DNS_RISK: use socks4a:// or socks5h:// for remote DNS")

    return ParsedProxy(
        raw_input=text,
        url=normalized,
        scheme=parsed.scheme,
        host=parsed.hostname,
        port=parsed.port,
        has_auth=has_auth,
        display=display,
        warnings=tuple(warnings),
    )


def _normalize_authority(scheme: str, authority_and_path: str) -> str:
    """Safely percent-encode unencoded credentials containing '@', ':', or '%'."""
    authority = authority_and_path.split("/", 1)[0].strip()
    if "@" not in authority:
        return f"{scheme}://{authority}"

    # Use rsplit so passwords containing '@' are handled cleanly
    userinfo, hostport = authority.rsplit("@", 1)
    if ":" in userinfo:
        user, pwd = userinfo.split(":", 1)
        # Only re-encode if not already percent-encoded cleanly
        enc_user = user if "%" in user else quote(user, safe="")
        enc_pwd = pwd if "%" in pwd else quote(pwd, safe="")
        encoded = f"{enc_user}:{enc_pwd}"
    else:
        encoded = userinfo if "%" in userinfo else quote(userinfo, safe="")
    return f"{scheme}://{encoded}@{hostport}"


def redact_proxy_string(value: str) -> str:
    """Mask any embedded user:pass credentials in arbitrary proxy strings."""
    if "@" not in value:
        return value
    if "://" in value:
        scheme, rest = value.split("://", 1)
        _, hostpart = rest.rsplit("@", 1)
        return f"{scheme}://***@{hostpart}"
    _, hostpart = value.rsplit("@", 1)
    return f"***@{hostpart}"


def load_proxies_from_lines(
    lines: list[str], default_scheme: str = "http"
) -> tuple[list[ParsedProxy], list[tuple[int, str]]]:
    """Parse proxy list lines, ignoring blank lines and '#' comments."""
    valid: list[ParsedProxy] = []
    errors: list[tuple[int, str]] = []
    for idx, line in enumerate(lines, 1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        try:
            valid.append(parse_proxy(stripped, default_scheme=default_scheme))
        except ValueError as exc:
            errors.append((idx, str(exc)))
    return valid, errors
