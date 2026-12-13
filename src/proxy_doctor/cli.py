"""Command-line interface for proxy-doctor."""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

from . import __version__
from .checker import (
    DEFAULT_CHECK_URL,
    FAST_CHECK_URL,
    ProbeResult,
    probe_target,
    run_batch,
    summarize_results,
)
from .formatter import format_csv, format_json, format_table
from .parser import ParsedProxy, load_proxies_from_lines, parse_proxy


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="proxy-doctor",
        description=(
            "Fast async CLI to benchmark HTTP(S) & SOCKS5 proxies: latency (p50/p95), "
            "exit IP/ASN/ISP, hosting flags, proxy-header & DNS-leak warnings."
        ),
        epilog="Free browser diagnostics (WebRTC/DNS/Blacklist): https://ipcrazy.com/tools",
    )
    p.add_argument(
        "proxies",
        nargs="*",
        help="One or more proxy URLs (http://, https://, socks5h://, host:port:user:pass).",
    )
    p.add_argument(
        "-f",
        "--file",
        dest="proxy_file",
        help="Path to a text file with one proxy per line (use '-' for stdin).",
    )
    p.add_argument(
        "--direct",
        action="store_true",
        help="Probe your current direct connection without a proxy (quick self-test).",
    )
    p.add_argument(
        "--default-scheme",
        default="http",
        choices=["http", "https", "socks5", "socks5h"],
        help="Scheme to apply when proxy entries omit '://' (default: http).",
    )
    p.add_argument(
        "--check-url",
        default=DEFAULT_CHECK_URL,
        help=f"Diagnostic endpoint URL (default: {DEFAULT_CHECK_URL}).",
    )
    p.add_argument(
        "--fast",
        action="store_true",
        help=f"Use minimal plain-text IP endpoint ({FAST_CHECK_URL}) for raw speed checks.",
    )
    p.add_argument(
        "-c",
        "--concurrency",
        type=int,
        default=10,
        help="Max concurrent proxy probes (default: 10).",
    )
    p.add_argument(
        "-t",
        "--timeout",
        type=float,
        default=12.0,
        help="Per-request timeout in seconds (default: 12.0).",
    )
    p.add_argument(
        "-r",
        "--retries",
        type=int,
        default=0,
        help="Retry attempts on transient errors (default: 0).",
    )
    p.add_argument(
        "--rounds",
        type=int,
        default=1,
        help="Repeat the proxy list N rounds to measure IP rotation & stability (default: 1).",
    )
    p.add_argument(
        "--live-only",
        action="store_true",
        help="Only show passing (LIVE) proxies in output.",
    )
    p.add_argument(
        "--json",
        dest="as_json",
        action="store_true",
        help="Print structured JSON output to stdout.",
    )
    p.add_argument(
        "--csv",
        dest="csv_path",
        help="Write full results to a CSV file (use '-' to print CSV to stdout).",
    )
    p.add_argument(
        "--min-pass-rate",
        type=float,
        default=None,
        help="Exit with code 1 if live pass rate percentage is below this threshold (e.g. 90).",
    )
    p.add_argument(
        "--no-color",
        action="store_true",
        help="Disable ANSI terminal colors.",
    )
    p.add_argument(
        "-V",
        "--version",
        action="version",
        version=f"proxy-doctor {__version__}",
    )
    return p


def _collect_targets(args: argparse.Namespace) -> tuple[list[ParsedProxy], list[str]]:
    targets: list[ParsedProxy] = []
    parse_errors: list[str] = []

    for raw in args.proxies:
        try:
            targets.append(parse_proxy(raw, default_scheme=args.default_scheme))
        except ValueError as exc:
            parse_errors.append(str(exc))

    if args.proxy_file:
        if args.proxy_file == "-":
            lines = sys.stdin.read().splitlines()
        else:
            path = Path(args.proxy_file)
            if not path.exists():
                raise FileNotFoundError(f"Proxy file not found: {args.proxy_file}")
            lines = path.read_text(encoding="utf-8").splitlines()
        valid, errs = load_proxies_from_lines(lines, default_scheme=args.default_scheme)
        targets.extend(valid)
        for line_no, msg in errs:
            parse_errors.append(f"Line {line_no}: {msg}")

    return targets, parse_errors


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    check_url = FAST_CHECK_URL if args.fast else args.check_url

    if not args.direct and not args.proxies and not args.proxy_file:
        parser.print_help(sys.stderr)
        return 2

    results: list[ProbeResult] = []
    if args.direct:
        res = asyncio.run(
            probe_target(
                None,
                check_url=check_url,
                timeout=args.timeout,
                retries=args.retries,
            )
        )
        results.append(res)

    if args.proxies or args.proxy_file:
        try:
            targets, parse_errors = _collect_targets(args)
        except FileNotFoundError as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2

        for err in parse_errors:
            print(f"Parse warning: {err}", file=sys.stderr)

        if targets:
            batch_res = asyncio.run(
                run_batch(
                    targets,
                    check_url=check_url,
                    concurrency=args.concurrency,
                    timeout=args.timeout,
                    retries=args.retries,
                    rounds=args.rounds,
                )
            )
            results.extend(batch_res)

    if not results:
        print("Error: No valid proxy targets to test.", file=sys.stderr)
        return 2

    summary = summarize_results(results)
    visible = [r for r in results if r.ok] if args.live_only else results

    if args.csv_path:
        csv_text = format_csv(visible)
        if args.csv_path == "-":
            sys.stdout.write(csv_text)
        else:
            Path(args.csv_path).write_text(csv_text, encoding="utf-8")
            if not args.as_json:
                print(f"Saved CSV report to {args.csv_path}", file=sys.stderr)

    if args.as_json:
        print(format_json(visible, summary))
    elif args.csv_path != "-":
        print(format_table(visible, summary, no_color=args.no_color))

    if args.min_pass_rate is not None:
        return 0 if summary.pass_rate_pct >= args.min_pass_rate else 1
    return 0 if summary.live > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
