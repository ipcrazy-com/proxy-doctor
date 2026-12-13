"""Unit tests for proxy_doctor.parser."""

import pytest

from proxy_doctor.parser import (
    load_proxies_from_lines,
    parse_proxy,
    redact_proxy_string,
)


def test_parse_standard_http_with_auth():
    p = parse_proxy("http://alice:s3cr3t@gate.ipcrazy.com:2000")
    assert p.scheme == "http"
    assert p.host == "gate.ipcrazy.com"
    assert p.port == 2000
    assert p.has_auth is True
    assert p.display == "http://***@gate.ipcrazy.com:2000"
    assert "s3cr3t" not in p.display
    assert p.warnings == ()


def test_parse_socks5_warns_local_dns():
    p = parse_proxy("socks5://user:pass@static.ipcrazy.com:6616")
    assert p.scheme == "socks5"
    assert any("LOCAL_DNS_RISK" in w for w in p.warnings)

    p_remote = parse_proxy("socks5h://user:pass@static.ipcrazy.com:6616")
    assert p_remote.scheme == "socks5h"
    assert p_remote.warnings == ()


def test_parse_special_chars_in_password():
    p = parse_proxy("http://user:p@ss:word@gate.ipcrazy.com:2000")
    assert p.host == "gate.ipcrazy.com"
    assert p.port == 2000
    assert "p%40ss%3Aword" in p.url
    assert p.display == "http://***@gate.ipcrazy.com:2000"


def test_parse_shorthand_host_port_user_pass():
    p = parse_proxy("static.ipcrazy.com:6616:bob:my@pass", default_scheme="socks5h")
    assert p.scheme == "socks5h"
    assert p.host == "static.ipcrazy.com"
    assert p.port == 6616
    assert p.has_auth is True
    assert "my%40pass" in p.url
    assert p.display == "socks5h://***@static.ipcrazy.com:6616"


def test_parse_host_port_without_auth():
    p = parse_proxy("127.0.0.1:8080")
    assert p.url == "http://127.0.0.1:8080"
    assert p.has_auth is False
    assert p.display == "http://127.0.0.1:8080"


def test_parse_invalid_entries():
    with pytest.raises(ValueError):
        parse_proxy("")
    with pytest.raises(ValueError):
        parse_proxy("ftp://example.com:21")
    with pytest.raises(ValueError):
        parse_proxy("http://no-port.example.com")


def test_redact_proxy_string():
    assert redact_proxy_string("http://u:secret@host:8080") == "http://***@host:8080"
    assert redact_proxy_string("u:secret@host:8080") == "***@host:8080"
    assert redact_proxy_string("host:8080") == "host:8080"


def test_load_proxies_from_lines():
    lines = [
        "# comment line",
        "",
        "http://u:p@gate.ipcrazy.com:2000",
        "bad-entry-without-port",
        "static.ipcrazy.com:6616:u:p",
    ]
    valid, errors = load_proxies_from_lines(lines, default_scheme="socks5h")
    assert len(valid) == 2
    assert len(errors) == 1
    assert errors[0][0] == 4
