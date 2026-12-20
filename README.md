# proxy-doctor

[![CI](https://github.com/ipcrazy-com/proxy-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/ipcrazy-com/proxy-doctor/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@ipcrazy/proxy-doctor?style=flat-square&color=cb3837)](https://www.npmjs.com/package/@ipcrazy/proxy-doctor)
[![PyPI](https://img.shields.io/pypi/v/ipcrazy-proxy-doctor?style=flat-square&color=3775a9)](https://pypi.org/project/ipcrazy-proxy-doctor/)
[![Node 18+](https://img.shields.io/badge/Node-18+-16a34a?style=flat-square)](https://nodejs.org/)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10+-2563eb?style=flat-square)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-059669?style=flat-square)](./LICENSE)
[![IPCrazy Tools](https://img.shields.io/badge/Web_Tools-ipcrazy.com/tools-0f172a?style=flat-square)](https://ipcrazy.com/tools)
[![X @IPCrazy_com](https://img.shields.io/badge/X-@IPCrazy__com-000000?style=flat-square&logo=x)](https://x.com/IPCrazy_com)

**`proxy-doctor`** is a fast, provider-agnostic async CLI for testing and benchmarking **HTTP**, **HTTPS**, and **SOCKS5 (`socks5h://`)** proxies from your terminal or CI/CD pipeline.

Check any proxy list in seconds: liveness, `p50 / p95` latency, exit IP & geolocation, ASN/ISP ownership, datacenter/hosting flags, transparent proxy headers (`Via` / `Forwarded`), and `socks5://` local DNS leak warnings — with automatic credential redaction so passwords never leak into logs.

## Features

- **All standard proxy formats**: `http://user:pass@host:port`, `socks5h://user:pass@host:port`, `user:pass@host:port`, `host:port:user:pass`, and `host:port`
- **Concurrent async engine**: Powered by `httpx[socks]` + `asyncio` with configurable `--concurrency`, `--timeout`, `--retries`, and `--rounds` (for measuring unique IP rotation)
- **Exit purity & leak lints**:
  - Flags **hosting / datacenter ASNs** (`DATACENTER_ASN`)
  - Flags **transparent proxy headers** (`TRANSPARENT_HEADER: via=...`)
  - Flags **`socks5://` local DNS leak risk** (`LOCAL_DNS_RISK` → recommends `socks5h://`)
  - Redacts `user:pass` in terminal tables, JSON, CSV, and `HTTP 407` error logs
- **CI-ready outputs**: Aligned terminal table, `--json`, `--csv report.csv`, `--live-only`, and `--min-pass-rate 95` exit codes

## Installation

### Node.js / npm (zero-install with `npx`)

```bash
# Run directly without installing
npx @ipcrazy/proxy-doctor --direct

# Or install globally
npm install -g @ipcrazy/proxy-doctor
```

### Python / PyPI

```bash
pip install ipcrazy-proxy-doctor
# or run ephemerally with uvx
uvx --from ipcrazy-proxy-doctor proxy-doctor --direct
```

Or install from source in editable mode:

```bash
git clone https://github.com/ipcrazy-com/proxy-doctor.git
cd proxy-doctor
pip install -e ".[dev]"
```

## Quickstart

### 1. Test your current direct connection (zero config)

```bash
proxy-doctor --direct
```

### 2. Audit a single HTTP or SOCKS5h proxy

```bash
# Static ISP proxy (recommended socks5h:// for remote DNS resolution)
proxy-doctor "socks5h://YOUR_USER:YOUR_PASS@static.ipcrazy.com:6616"

# Dynamic residential proxy — run 5 rounds to measure rotation & p50/p95 latency
proxy-doctor "socks5h://YOUR_USER:YOUR_PASS@gate.ipcrazy.com:2000" --rounds 5
```

### 3. Batch-test a proxy list & export CSV / JSON

```bash
# proxies.txt supports comments (#), URLs, and host:port:user:pass shorthand
proxy-doctor --file proxies.txt --concurrency 20 --timeout 10 --csv report.csv

# Filter live-only proxies in JSON format for downstream scripts
proxy-doctor --file proxies.txt --live-only --json

# Gate a CI pipeline on >= 95% pass rate
proxy-doctor --file proxies.txt --min-pass-rate 95
```

### Example Terminal Output

```text
STATUS  PROXY                            LATENCY  EXIT IP         GEO         ISP / ASN                NOTES
------  -------------------------------  -------  --------------  ----------  -----------------------  ---------
LIVE    socks5h://***@static.ipcrazy...  142 ms   203.0.113.42    US/Ashburn  AS7018 AT&T Services     Clean ISP
LIVE    socks5h://***@gate.ipcrazy.c...  268 ms   198.51.100.19   GB/London   AS2856 British Telecom   Clean ISP
FAIL    http://***@bad-proxy.example...  -        -               -           -                        HTTP 407 Proxy Authentication Required (credentials redacted)

Summary: 2/3 live (66.7%) | 2 unique exits | p50=205 ms | p95=262 ms
Web diagnostics & DNS/WebRTC leak tests: https://ipcrazy.com/tools
```

## CLI Options

| Flag | Default | Description |
| --- | --- | --- |
| `-f, --file <path>` | — | Read proxies line by line (`-` for stdin) |
| `--direct` | `false` | Probe your direct network connection without a proxy |
| `--default-scheme` | `http` | Scheme for entries omitting `://` (`http`, `https`, `socks5`, `socks5h`) |
| `--check-url <url>` | `https://ipcrazy.com/api/tools/my-ip` | Diagnostic JSON or plain-text IP endpoint |
| `--fast` | `false` | Use minimal plain-text `https://ipcrazy.com/api/v1/ip` for raw RTT speed |
| `-c, --concurrency` | `10` | Maximum concurrent probes |
| `-t, --timeout` | `12.0` | Per-request timeout in seconds |
| `-r, --retries` | `0` | Retry count on transient errors |
| `--rounds` | `1` | Repeat list N times to inspect rotation and stability |
| `--live-only` | `false` | Only display passing (`LIVE`) entries |
| `--json` | `false` | Output machine-readable JSON |
| `--csv <path>` | — | Write CSV report (`-` for stdout) |
| `--min-pass-rate <pct>` | — | Exit with code `1` if live pass rate is below `<pct>` |

## Browser-Side Diagnostics (Free)

Need WebRTC ICE candidate checks, multi-source DNSBL blacklist scans, or interactive DNS leak tests inside a real browser? Use IPCrazy's 12 free web tools:

- **[Proxy Checker](https://ipcrazy.com/tools/proxy-checker)** · **[IP Lookup & ASN](https://ipcrazy.com/tools/ip-lookup)** · **[IP Blacklist Check](https://ipcrazy.com/tools/ip-blacklist-check)**
- **[DNS Leak Test](https://ipcrazy.com/tools/dns-leak-test)** · **[WebRTC Leak Test](https://ipcrazy.com/tools/webrtc-leak-test)** · **[IPv6 Dual-Stack Test](https://ipcrazy.com/tools/ipv6)**

Maintained by **[IPCrazy](https://ipcrazy.com)** — Global Dynamic Residential & Native Static ISP Proxy Network ([Documentation](https://docs.ipcrazy.com) · [Pricing](https://ipcrazy.com/pricing) · [X @IPCrazy_com](https://x.com/IPCrazy_com) · `hi@ipcrazy.com`).
