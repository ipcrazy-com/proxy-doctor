![proxy-doctor — Fast Async Proxy Benchmark CLI](assets/banner.png)

**Language:** [English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Русский](README.ru.md)

# proxy-doctor

[![CI](https://github.com/ipcrazy-com/proxy-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/ipcrazy-com/proxy-doctor/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@ipcrazy/proxy-doctor?style=flat-square&color=cb3837)](https://www.npmjs.com/package/@ipcrazy/proxy-doctor)
[![PyPI](https://img.shields.io/pypi/v/ipcrazy-proxy-doctor?style=flat-square&color=3775a9)](https://pypi.org/project/ipcrazy-proxy-doctor/)
[![Node 18+](https://img.shields.io/badge/Node-18+-16a34a?style=flat-square)](https://nodejs.org/)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10+-2563eb?style=flat-square)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-059669?style=flat-square)](./LICENSE)
[![IPCrazy Tools](https://img.shields.io/badge/Web_Tools-ipcrazy.com/tools-0f172a?style=flat-square)](https://ipcrazy.com/tools)
[![X @IPCrazy_com](https://img.shields.io/badge/X-@IPCrazy__com-000000?style=flat-square&logo=x)](https://x.com/IPCrazy_com)

**`proxy-doctor`** is a fast, provider-agnostic async CLI for testing, auditing, and benchmarking **HTTP**, **HTTPS**, and **SOCKS5 (`socks5h://`)** proxies from your terminal or CI/CD pipeline.

Audit any proxy pool in seconds: liveness, `p50 / p95` latency, exit IP & geolocation, ASN/ISP ownership, datacenter/hosting flags, transparent proxy headers (`Via` / `Forwarded` / `X-Forwarded-For`), and `socks5://` local DNS resolution warnings — with **automatic credential redaction** so usernames and passwords never leak into logs, JSON, or CSV reports.

---

## Features & Diagnostic Lints

- **Dual runtime parity**: Ships identically on **Node.js 18+** (`@ipcrazy/proxy-doctor`) and **Python 3.10+** (`ipcrazy-proxy-doctor`) with matching flags, output schemas, and exit codes.
- **High-concurrency async engine**: Configurable `--concurrency`, `--timeout`, `--retries`, and `--rounds` (for measuring unique exit IP rotation across dynamic residential pools).
- **Built-in exit purity & configuration lints**:
  - `DATACENTER_ASN` — Flags exit IPs belonging to cloud, hosting, or datacenter ASNs when you expect residential or ISP egress.
  - `TRANSPARENT_HEADER` — Detects leaked proxy forwarding headers (`Via`, `Forwarded`, `X-Forwarded-For`) echoed by the diagnostic endpoint.
  - `LOCAL_DNS_RISK` — Warns when `socks5://` is used (which resolves hostnames locally before tunneling) and recommends switching to `socks5h://` for remote DNS resolution.
  - **Automatic credential redaction** — Masks `user:pass` as `***` across terminal tables, JSON payloads, CSV exports, and `HTTP 407` authentication error messages.
- **Automation & CI/CD ready**: Aligned ANSI tables, machine-readable `--json`, `--csv` export (file or stdout), `--live-only` filtering, stdin piping (`-f -`), and `--min-pass-rate` quality gates.

---

## Installation

### Node.js / npm (zero-install with `npx`)

```bash
# Run immediately without installing
npx @ipcrazy/proxy-doctor --direct

# Or install globally
npm install -g @ipcrazy/proxy-doctor
```

### Python / PyPI

```bash
# Install via pip
pip install ipcrazy-proxy-doctor

# Or run ephemerally with uvx
uvx --from ipcrazy-proxy-doctor proxy-doctor --direct
```

### From Source (Development)

```bash
git clone https://github.com/ipcrazy-com/proxy-doctor.git
cd proxy-doctor
pip install -e ".[dev]"
```

---

## Supported Proxy Formats

`proxy-doctor` accepts URLs and common shorthand formats via CLI arguments, `--file`, or stdin (`-f -`). Blank lines and `#` comments in files are ignored automatically.

| Format | Example | Notes |
| --- | --- | --- |
| Full HTTP URL | `http://user:pass@proxy.example.com:8080` | Standard HTTP proxy |
| Full HTTPS URL | `https://user:pass@proxy.example.com:8443` | TLS-encrypted HTTP proxy |
| Full SOCKS5h URL | `socks5h://user:pass@static.ipcrazy.com:6616` | **Recommended** — remote DNS resolution |
| Full SOCKS5 URL | `socks5://user:pass@static.ipcrazy.com:6616` | Triggers `LOCAL_DNS_RISK` warning |
| Auth shorthand | `user:pass@host:port` | Uses `--default-scheme` (default: `http`) |
| Colon shorthand | `host:port:user:pass` | Common provider export format; uses `--default-scheme` |
| Unauthenticated | `host:port` | Uses `--default-scheme` (default: `http`) |

> **Tip:** When testing shorthand lists (`host:port:user:pass`) against a SOCKS5 endpoint, pass `--default-scheme socks5h`.

---

## Practical Recipes

### 1. Direct Connection Self-Test (Zero Config)

Verify your local egress IP, ASN/ISP, and baseline latency without any proxy:

```bash
proxy-doctor --direct
```

### 2. Audit a Single Static ISP Proxy

Check exit IP purity, geolocation, ASN, and latency using `socks5h://` (remote DNS):

```bash
proxy-doctor "socks5h://YOUR_USER:YOUR_PASS@static.ipcrazy.com:6616"
```

### 3. Benchmark Dynamic Residential IP Rotation (`--rounds 5`)

Probe a rotating residential gateway multiple rounds to measure unique exit IP diversity and `p50 / p95` latency:

```bash
proxy-doctor "socks5h://YOUR_USER:YOUR_PASS@gate.ipcrazy.com:2000" --rounds 5 --concurrency 5
```

### 4. Batch-Test a Proxy List File (`--file`)

Create a `proxies.txt` file (comments starting with `#` are skipped):

```text
# Static ISP nodes
socks5h://user1:pass1@static.ipcrazy.com:6616
http://user2:pass2@proxy.example.com:8080

# Shorthand format (uses --default-scheme)
gate.ipcrazy.com:2000:user3:pass3
```

Run a concurrent batch audit:

```bash
proxy-doctor --file proxies.txt --concurrency 20 --timeout 10 --retries 1
```

### 5. Pipe Proxies from `stdin` (`-f -`)

Stream proxies from another command, secret manager, or filter script:

```bash
cat proxies.txt | proxy-doctor -f - --default-scheme socks5h --concurrency 20
```

### 6. Filter Live Proxies as JSON (`--live-only --json`)

Extract only working proxies and pipe into `jq` or downstream automation:

```bash
proxy-doctor --file proxies.txt --live-only --json
```

### 7. Export Results to CSV (`--csv`)

Write a full CSV report to disk, or stream CSV directly to stdout with `--csv -`:

```bash
# Save to file (also displays summary table in terminal)
proxy-doctor --file proxies.txt --concurrency 20 --csv report.csv

# Stream CSV directly to stdout
proxy-doctor --file proxies.txt --csv - > report.csv
```

### 8. CI/CD Pass-Rate Gating (`--min-pass-rate`)

Fail a build or scheduled health check (exit code `1`) if the live pass rate drops below 95%:

```bash
proxy-doctor --file proxies.txt --concurrency 20 --retries 1 --min-pass-rate 95 --no-color
```

---

## Example Terminal Output

```text
STATUS  PROXY                            LATENCY  EXIT IP         GEO         ISP / ASN                NOTES
------  -------------------------------  -------  --------------  ----------  -----------------------  ---------
LIVE    socks5h://***@static.ipcrazy...  142 ms   203.0.113.42    US/Ashburn  AS7018 AT&T Services     Clean ISP
LIVE    socks5h://***@gate.ipcrazy.c...  268 ms   198.51.100.19   GB/London   AS2856 British Telecom   Clean ISP
FAIL    http://***@bad-proxy.example...  -        -               -           -                        HTTP 407 Proxy Authentication Required (credentials redacted)

Summary: 2/3 live (66.7%) | 2 unique exits | p50=205 ms | p95=262 ms
Web diagnostics & DNS/WebRTC leak tests: https://ipcrazy.com/tools
```

---

## CLI Options Reference

| Flag | Default | Description |
| --- | --- | --- |
| `proxies...` | — | One or more positional proxy URLs or shorthand entries |
| `-f, --file <path>` | — | Read proxies line by line from a file (`-` for stdin) |
| `--direct` | `false` | Probe your direct network connection without a proxy |
| `--default-scheme <name>` | `http` | Default scheme for entries omitting `://` (`http`, `https`, `socks5`, `socks5h`) |
| `--check-url <url>` | `https://ipcrazy.com/api/tools/my-ip` | Diagnostic JSON or plain-text IP endpoint URL |
| `--fast` | `false` | Use minimal plain-text `https://ipcrazy.com/api/v1/ip` for raw RTT benchmarking |
| `-c, --concurrency <n>` | `10` | Maximum number of concurrent probes |
| `-t, --timeout <sec>` | `12.0` | Per-request timeout in seconds |
| `-r, --retries <n>` | `0` | Retry attempts on transient network errors |
| `--rounds <n>` | `1` | Repeat the proxy list `N` times to measure rotation & stability |
| `--live-only` | `false` | Only include passing (`LIVE`) entries in table, JSON, and CSV output |
| `--json` | `false` | Print structured JSON output to stdout |
| `--csv <path>` | — | Write results to a CSV file (use `-` to print CSV to stdout) |
| `--min-pass-rate <pct>` | — | Exit with code `1` if `summary.pass_rate_pct` is below `<pct>` |
| `--no-color` | `false` | Disable ANSI terminal colors |
| `-V, --version` | — | Print CLI version and exit |
| `-h, --help` | — | Print help text and exit |

---

## Output Schemas (JSON & CSV)

### JSON Output (`--json`)

```json
{
  "summary": {
    "total": 2,
    "live": 2,
    "dead": 0,
    "pass_rate_pct": 100.0,
    "unique_exits": 2,
    "min_ms": 142.3,
    "p50_ms": 205.2,
    "p95_ms": 261.8,
    "max_ms": 268.1
  },
  "results": [
    {
      "target": "socks5h://***@static.ipcrazy.com:6616",
      "scheme": "socks5h",
      "ok": true,
      "status_code": 200,
      "latency_ms": 142.3,
      "exit_ip": "203.0.113.42",
      "country": "US",
      "city": "Ashburn",
      "asn": "AS7018 AT&T Services",
      "isp": "AT&T Services",
      "hosting": false,
      "proxy_flag": false,
      "transparent_headers": [],
      "warnings": [],
      "error": ""
    }
  ]
}
```

### CSV Columns (`--csv`)

`ok`, `target`, `scheme`, `status_code`, `latency_ms`, `exit_ip`, `country`, `city`, `asn`, `isp`, `hosting`, `proxy_flag`, `warnings`, `error`

*(Multiple `warnings` are semicolon-separated. Credentials in `target` and `error` are always redacted.)*

---

## Troubleshooting & Exit Codes

### Exit Codes

| Code | Meaning |
| --- | --- |
| `0` | Success: at least one proxy is `LIVE` (or `--min-pass-rate` threshold was met) |
| `1` | Health check failed: zero proxies passed, or live pass rate fell below `--min-pass-rate` |
| `2` | Usage / input error: invalid CLI flag, missing `--file`, or no valid proxy targets |

### Common Issues

- **`HTTP 407 Proxy Authentication Required`**: Verify your username, password, or IP whitelist with your proxy provider. Credentials are automatically stripped from the error message.
- **`LOCAL_DNS_RISK` warning**: Change `socks5://` to `socks5h://` so DNS queries are resolved by the proxy server instead of your local machine.
- **`DATACENTER_ASN` warning**: The exit IP belongs to a cloud/hosting provider ASN. If your workload requires clean residential or ISP egress, switch to a native ISP or residential pool.
- **Timeouts on high concurrency**: Lower `-c` (e.g., `-c 10`), increase `-t` (e.g., `-t 20`), or add `-r 1` for transient retries.

---

## Browser-Side Diagnostics (Free)

Need WebRTC ICE candidate checks, multi-source DNSBL blacklist scans, or interactive DNS leak tests inside a real browser? Use IPCrazy's 12 free web tools:

- **[Proxy Checker](https://ipcrazy.com/tools/proxy-checker)** · **[IP Lookup & ASN](https://ipcrazy.com/tools/ip-lookup)** · **[IP Blacklist Check](https://ipcrazy.com/tools/ip-blacklist-check)**
- **[DNS Leak Test](https://ipcrazy.com/tools/dns-leak-test)** · **[WebRTC Leak Test](https://ipcrazy.com/tools/webrtc-leak-test)** · **[IPv6 Dual-Stack Test](https://ipcrazy.com/tools/ipv6)**

Explore all tools at **[ipcrazy.com/tools](https://ipcrazy.com/tools)**.

### Official Chrome Proxy Switcher (Manifest V3, Free & Open Source)

Switching and testing HTTP(S)/SOCKS5 proxies directly in Chrome? Install **[IPCrazy Proxy on the Chrome Web Store](https://chromewebstore.google.com/detail/ipcrazy-proxy/gconplafmabijincjjiocmlkbgilenoh)** ([overview](https://ipcrazy.com/chrome-extension) · [GitHub](https://github.com/ipcrazy-com/ipcrazy-proxy-extension)) — works standalone without an account, handles HTTP/HTTPS 407 auto-auth, supports Smart Paste & TXT/CSV import, and verifies live exit IPs in one click.

---

Maintained by **[IPCrazy](https://ipcrazy.com)** — Global Dynamic Residential & Native Static ISP Proxy Network ([Documentation](https://docs.ipcrazy.com) · [Chrome Extension](https://chromewebstore.google.com/detail/ipcrazy-proxy/gconplafmabijincjjiocmlkbgilenoh) · [Web Tools](https://ipcrazy.com/tools) · [X @IPCrazy_com](https://x.com/IPCrazy_com) · `hi@ipcrazy.com`).
