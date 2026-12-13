"""Async concurrent proxy diagnostics and latency benchmarking engine."""

from __future__ import annotations

import asyncio
import math
import time
from dataclasses import asdict, dataclass, field
from typing import Any

import httpx

from . import __version__
from .parser import ParsedProxy

DEFAULT_CHECK_URL = "https://ipcrazy.com/api/tools/my-ip"
FAST_CHECK_URL = "https://ipcrazy.com/api/v1/ip"


@dataclass
class ProbeResult:
    """Diagnostic outcome for a single proxy (or direct connection) check."""

    target: str
    scheme: str
    ok: bool
    status_code: int | None = None
    latency_ms: float | None = None
    exit_ip: str = ""
    country: str = ""
    city: str = ""
    asn: str = ""
    isp: str = ""
    hosting: bool | None = None
    proxy_flag: bool | None = None
    transparent_headers: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    error: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class BenchmarkSummary:
    """Aggregate statistics across a batch of probe results."""

    total: int
    live: int
    dead: int
    pass_rate_pct: float
    unique_exits: int
    min_ms: float | None
    p50_ms: float | None
    p95_ms: float | None
    max_ms: float | None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _percentile(sorted_vals: list[float], pct: float) -> float | None:
    if not sorted_vals:
        return None
    if len(sorted_vals) == 1:
        return round(sorted_vals[0], 1)
    k = (len(sorted_vals) - 1) * (pct / 100.0)
    low = math.floor(k)
    high = math.ceil(k)
    if low == high:
        return round(sorted_vals[low], 1)
    val = sorted_vals[low] + (sorted_vals[high] - sorted_vals[low]) * (k - low)
    return round(val, 1)


def summarize_results(results: list[ProbeResult]) -> BenchmarkSummary:
    total = len(results)
    live_rows = [r for r in results if r.ok]
    live = len(live_rows)
    dead = total - live
    pass_rate = round((live / total) * 100.0, 1) if total else 0.0
    unique_exits = len({r.exit_ip for r in live_rows if r.exit_ip})
    latencies = sorted(r.latency_ms for r in live_rows if r.latency_ms is not None)

    return BenchmarkSummary(
        total=total,
        live=live,
        dead=dead,
        pass_rate_pct=pass_rate,
        unique_exits=unique_exits,
        min_ms=round(latencies[0], 1) if latencies else None,
        p50_ms=_percentile(latencies, 50),
        p95_ms=_percentile(latencies, 95),
        max_ms=round(latencies[-1], 1) if latencies else None,
    )


def _extract_payload(response: httpx.Response) -> dict[str, Any]:
    """Parse IPCrazy /api/tools/my-ip JSON, generic JSON IP endpoints, or plain-text IP."""
    text = response.text.strip()
    content_type = response.headers.get("content-type", "").lower()

    if "json" in content_type or (text.startswith("{") and text.endswith("}")):
        try:
            data = response.json()
        except ValueError:
            data = {}
        if isinstance(data, dict):
            geo = data.get("geo") if isinstance(data.get("geo"), dict) else data
            headers = data.get("headers") if isinstance(data.get("headers"), dict) else {}
            transparent: list[str] = []
            for hkey in ("via", "forwarded", "xForwardedFor", "x-forwarded-for"):
                val = headers.get(hkey)
                if isinstance(val, str) and val.strip():
                    transparent.append(f"{hkey}={val.strip()}")

            return {
                "exit_ip": str(geo.get("ip") or data.get("origin") or "").strip(),
                "country": str(geo.get("countryCode") or geo.get("country") or "").strip(),
                "city": str(geo.get("city") or "").strip(),
                "asn": str(geo.get("asn") or "").strip(),
                "isp": str(geo.get("isp") or geo.get("org") or "").strip(),
                "hosting": geo.get("hosting") if isinstance(geo.get("hosting"), bool) else None,
                "proxy_flag": geo.get("proxy") if isinstance(geo.get("proxy"), bool) else None,
                "transparent_headers": transparent,
            }

    # Plain-text IP endpoint (e.g. https://ipcrazy.com/api/v1/ip)
    first_line = text.splitlines()[0].strip() if text else ""
    return {
        "exit_ip": first_line if len(first_line) <= 64 else "",
        "country": "",
        "city": "",
        "asn": "",
        "isp": "",
        "hosting": None,
        "proxy_flag": None,
        "transparent_headers": [],
    }


def _classify_error(exc: Exception) -> str:
    """Return a clean, redacted single-line failure reason (never echoes credentials)."""
    msg = str(exc)
    if "407" in msg:
        return "HTTP 407 Proxy Authentication Required (credentials redacted)"
    if isinstance(exc, httpx.ConnectTimeout):
        return "Connect timeout"
    if isinstance(exc, httpx.ReadTimeout):
        return "Read timeout"
    if isinstance(exc, httpx.TimeoutException):
        return "Request timeout"
    if isinstance(exc, httpx.ProxyError):
        return "Proxy handshake/connection error"
    if isinstance(exc, httpx.ConnectError):
        return "Connection refused or unreachable"
    return f"{type(exc).__name__}"


async def probe_target(
    proxy: ParsedProxy | None,
    *,
    check_url: str = DEFAULT_CHECK_URL,
    timeout: float = 12.0,
    retries: int = 0,
    transport: httpx.AsyncBaseTransport | None = None,
) -> ProbeResult:
    """Probe a single proxy (or direct connection when proxy=None)."""
    target_label = proxy.display if proxy else "direct"
    scheme = proxy.scheme if proxy else "direct"
    base_warnings = list(proxy.warnings) if proxy else []

    headers = {
        "User-Agent": f"proxy-doctor/{__version__} (+https://github.com/ipcrazy-com/proxy-doctor)",
        "Accept": "application/json, text/plain;q=0.9",
    }

    last_error = ""
    last_status: int | None = None

    for attempt in range(retries + 1):
        t0 = time.perf_counter()
        client_kwargs: dict[str, Any] = {
            "timeout": httpx.Timeout(timeout),
            "follow_redirects": True,
            "headers": headers,
            "trust_env": False,
        }
        if transport is not None:
            client_kwargs["transport"] = transport
        elif proxy is not None:
            client_kwargs["proxy"] = proxy.url

        try:
            async with httpx.AsyncClient(**client_kwargs) as client:
                resp = await client.get(check_url)
            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
            last_status = resp.status_code

            if resp.status_code == 407:
                return ProbeResult(
                    target=target_label,
                    scheme=scheme,
                    ok=False,
                    status_code=407,
                    latency_ms=elapsed_ms,
                    warnings=base_warnings,
                    error="HTTP 407 Proxy Authentication Required (credentials redacted)",
                )

            if resp.status_code >= 400:
                last_error = f"HTTP {resp.status_code}"
                if attempt < retries:
                    continue
                return ProbeResult(
                    target=target_label,
                    scheme=scheme,
                    ok=False,
                    status_code=resp.status_code,
                    latency_ms=elapsed_ms,
                    warnings=base_warnings,
                    error=last_error,
                )

            parsed = _extract_payload(resp)
            warnings = list(base_warnings)
            if parsed["transparent_headers"]:
                warnings.append(
                    "TRANSPARENT_HEADER: " + "; ".join(parsed["transparent_headers"])
                )
            if parsed["hosting"] is True:
                warnings.append("DATACENTER_ASN: exit flagged as hosting/datacenter")

            return ProbeResult(
                target=target_label,
                scheme=scheme,
                ok=True,
                status_code=resp.status_code,
                latency_ms=elapsed_ms,
                exit_ip=parsed["exit_ip"],
                country=parsed["country"],
                city=parsed["city"],
                asn=parsed["asn"],
                isp=parsed["isp"],
                hosting=parsed["hosting"],
                proxy_flag=parsed["proxy_flag"],
                transparent_headers=parsed["transparent_headers"],
                warnings=warnings,
            )
        except Exception as exc:
            last_error = _classify_error(exc)
            if attempt < retries:
                continue

    return ProbeResult(
        target=target_label,
        scheme=scheme,
        ok=False,
        status_code=last_status,
        warnings=base_warnings,
        error=last_error or "Unknown probe error",
    )


async def run_batch(
    proxies: list[ParsedProxy],
    *,
    check_url: str = DEFAULT_CHECK_URL,
    concurrency: int = 10,
    timeout: float = 12.0,
    retries: int = 0,
    rounds: int = 1,
    transport: httpx.AsyncBaseTransport | None = None,
) -> list[ProbeResult]:
    """Run concurrent diagnostic probes across a list of proxies."""
    sem = asyncio.Semaphore(max(1, concurrency))
    expanded: list[ParsedProxy] = []
    for _ in range(max(1, rounds)):
        expanded.extend(proxies)

    async def _worker(p: ParsedProxy) -> ProbeResult:
        async with sem:
            return await probe_target(
                p,
                check_url=check_url,
                timeout=timeout,
                retries=retries,
                transport=transport,
            )

    return await asyncio.gather(*(_worker(p) for p in expanded))
