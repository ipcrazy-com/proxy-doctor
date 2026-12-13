"""Async unit tests for proxy_doctor.checker and formatters."""

import asyncio
import json

import httpx

from proxy_doctor.checker import probe_target, run_batch, summarize_results
from proxy_doctor.formatter import format_csv, format_json, format_table
from proxy_doctor.parser import parse_proxy


def test_probe_ipcrazy_my_ip_json():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "geo": {
                    "ip": "203.0.113.42",
                    "countryCode": "US",
                    "city": "Ashburn",
                    "asn": "AS7018 AT&T Services",
                    "isp": "AT&T Services",
                    "hosting": False,
                    "proxy": False,
                },
                "headers": {"via": "", "forwarded": ""},
            },
        )

    transport = httpx.MockTransport(handler)
    proxy = parse_proxy("socks5h://u:p@static.ipcrazy.com:6616")
    res = asyncio.run(probe_target(proxy, transport=transport))

    assert res.ok is True
    assert res.exit_ip == "203.0.113.42"
    assert res.country == "US"
    assert res.city == "Ashburn"
    assert res.hosting is False
    assert res.warnings == []
    assert "p@" not in res.target


def test_probe_flags_datacenter_and_transparent_headers():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "geo": {
                    "ip": "198.51.100.7",
                    "countryCode": "DE",
                    "city": "Frankfurt",
                    "asn": "AS14061 DigitalOcean",
                    "hosting": True,
                },
                "headers": {"via": "1.1 squid-proxy"},
            },
        )

    transport = httpx.MockTransport(handler)
    proxy = parse_proxy("socks5://u:p@example.com:1080")
    res = asyncio.run(probe_target(proxy, transport=transport))

    assert res.ok is True
    assert any("LOCAL_DNS_RISK" in w for w in res.warnings)
    assert any("DATACENTER_ASN" in w for w in res.warnings)
    assert any("TRANSPARENT_HEADER" in w for w in res.warnings)


def test_probe_plain_text_ip_endpoint():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="192.0.2.99\n", headers={"content-type": "text/plain"})

    transport = httpx.MockTransport(handler)
    res = asyncio.run(probe_target(None, transport=transport))
    assert res.ok is True
    assert res.exit_ip == "192.0.2.99"


def test_probe_407_auth_failure_redacts_credentials():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(407, text="Proxy Authentication Required")

    transport = httpx.MockTransport(handler)
    proxy = parse_proxy("http://secretuser:topsecret@gate.ipcrazy.com:2000")
    res = asyncio.run(probe_target(proxy, transport=transport))

    assert res.ok is False
    assert res.status_code == 407
    assert "407" in res.error
    assert "topsecret" not in res.error
    assert "topsecret" not in res.target


def test_batch_summary_and_formatters():
    ips = iter(["203.0.113.1", "203.0.113.2", "203.0.113.1"])

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"geo": {"ip": next(ips), "countryCode": "US", "city": "NYC", "hosting": False}},
        )

    transport = httpx.MockTransport(handler)
    proxies = [parse_proxy("http://u:p@gate.ipcrazy.com:2000")]
    results = asyncio.run(run_batch(proxies, rounds=3, concurrency=2, transport=transport))
    summary = summarize_results(results)

    assert summary.total == 3
    assert summary.live == 3
    assert summary.unique_exits == 2
    assert summary.pass_rate_pct == 100.0
    assert summary.p50_ms is not None

    table = format_table(results, summary, no_color=True)
    assert "LIVE" in table
    assert "203.0.113.1" in table
    assert "ipcrazy.com/tools" in table

    payload = json.loads(format_json(results, summary))
    assert payload["summary"]["unique_exits"] == 2
    assert len(payload["results"]) == 3

    csv_out = format_csv(results)
    assert "exit_ip" in csv_out
    assert "203.0.113.2" in csv_out
