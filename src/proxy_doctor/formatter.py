"""Terminal table, JSON, and CSV formatters for proxy-doctor results."""

from __future__ import annotations

import csv
import io
import json
import sys

from .checker import BenchmarkSummary, ProbeResult

RESET = "\033[0m"
GREEN = "\033[32m"
RED = "\033[31m"
YELLOW = "\033[33m"
CYAN = "\033[36m"
DIM = "\033[2m"
BOLD = "\033[1m"


def _supports_color(no_color: bool) -> bool:
    if no_color:
        return False
    return hasattr(sys.stdout, "isatty") and sys.stdout.isatty()


def _truncate(text: str, max_len: int) -> str:
    if len(text) <= max_len:
        return text
    return text[: max_len - 1] + "…"


def format_table(
    results: list[ProbeResult],
    summary: BenchmarkSummary,
    *,
    no_color: bool = False,
) -> str:
    use_color = _supports_color(no_color)

    def paint(txt: str, code: str) -> str:
        return f"{code}{txt}{RESET}" if use_color else txt

    headers = ["STATUS", "PROXY", "LATENCY", "EXIT IP", "GEO", "ISP / ASN", "NOTES"]
    rows: list[list[str]] = []

    for r in results:
        status_raw = "LIVE" if r.ok else "FAIL"
        latency = f"{r.latency_ms:.0f} ms" if r.latency_ms is not None else "-"
        exit_ip = r.exit_ip or "-"
        geo = f"{r.country}/{r.city}".strip("/") if (r.country or r.city) else "-"
        isp_asn = r.asn or r.isp or "-"
        if not r.ok:
            notes = r.error or "Failed"
        elif r.warnings:
            notes = "; ".join(r.warnings)
        elif r.hosting is False:
            notes = "Clean ISP"
        else:
            notes = "OK"

        rows.append(
            [
                status_raw,
                _truncate(r.target, 34),
                latency,
                _truncate(exit_ip, 22),
                _truncate(geo, 20),
                _truncate(isp_asn, 28),
                _truncate(notes, 44),
            ]
        )

    widths = [len(h) for h in headers]
    for row in rows:
        for i, cell in enumerate(row):
            widths[i] = max(widths[i], len(cell))

    lines: list[str] = []
    header_line = "  ".join(h.ljust(widths[i]) for i, h in enumerate(headers))
    sep_line = "  ".join("-" * widths[i] for i in range(len(headers)))
    lines.append(paint(header_line, BOLD))
    lines.append(paint(sep_line, DIM))

    for row in rows:
        padded = [cell.ljust(widths[i]) for i, cell in enumerate(row)]
        if row[0] == "LIVE":
            padded[0] = paint(padded[0], GREEN)
        else:
            padded[0] = paint(padded[0], RED)
        if row[6].startswith(("LOCAL_DNS_RISK", "TRANSPARENT_HEADER", "DATACENTER_ASN")):
            padded[6] = paint(padded[6], YELLOW)
        lines.append("  ".join(padded))

    p50_str = f"{summary.p50_ms:.0f} ms" if summary.p50_ms is not None else "-"
    p95_str = f"{summary.p95_ms:.0f} ms" if summary.p95_ms is not None else "-"
    summary_line = (
        f"\nSummary: {summary.live}/{summary.total} live ({summary.pass_rate_pct:.1f}%) | "
        f"{summary.unique_exits} unique exits | p50={p50_str} | p95={p95_str}"
    )
    lines.append(paint(summary_line, CYAN))
    lines.append(
        paint(
            "Web diagnostics & DNS/WebRTC leak tests: https://ipcrazy.com/tools",
            DIM,
        )
    )
    return "\n".join(lines)


def format_json(results: list[ProbeResult], summary: BenchmarkSummary) -> str:
    payload = {
        "summary": summary.to_dict(),
        "results": [r.to_dict() for r in results],
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)


def format_csv(results: list[ProbeResult]) -> str:
    buf = io.StringIO()
    fields = [
        "ok",
        "target",
        "scheme",
        "status_code",
        "latency_ms",
        "exit_ip",
        "country",
        "city",
        "asn",
        "isp",
        "hosting",
        "proxy_flag",
        "warnings",
        "error",
    ]
    writer = csv.DictWriter(buf, fieldnames=fields)
    writer.writeheader()
    for r in results:
        row = r.to_dict()
        row["warnings"] = "; ".join(r.warnings)
        row.pop("transparent_headers", None)
        writer.writerow(row)
    return buf.getvalue()
