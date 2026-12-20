/**
 * Command-line interface for @ipcrazy/proxy-doctor.
 */

import fs from 'node:fs';
import { parseArgs } from 'node:util';
import {
  DEFAULT_CHECK_URL,
  FAST_CHECK_URL,
  VERSION,
  probeTarget,
  runBatch,
  summarizeResults,
} from './checker.mjs';
import { formatCsv, formatJson, formatTable } from './formatter.mjs';
import { loadProxiesFromLines, parseProxy } from './parser.mjs';

const VALID_DEFAULT_SCHEMES = new Set(['http', 'https', 'socks5', 'socks5h']);

export function getHelpText() {
  return `usage: proxy-doctor [options] [proxies...]

Fast async CLI to benchmark HTTP(S) & SOCKS5 proxies: latency (p50/p95),
exit IP/ASN/ISP, hosting flags, proxy-header & DNS-leak warnings.

positional arguments:
  proxies                  One or more proxy URLs (http://, https://, socks5h://, host:port:user:pass)

options:
  -f, --file <path>        Path to a text file with one proxy per line (use '-' for stdin)
  --direct                 Probe your current direct connection without a proxy (quick self-test)
  --default-scheme <name>  Scheme when entries omit '://' (http|https|socks5|socks5h, default: http)
  --check-url <url>        Diagnostic endpoint URL (default: ${DEFAULT_CHECK_URL})
  --fast                   Use minimal plain-text IP endpoint (${FAST_CHECK_URL})
  -c, --concurrency <n>    Max concurrent proxy probes (default: 10)
  -t, --timeout <sec>      Per-request timeout in seconds (default: 12.0)
  -r, --retries <n>        Retry attempts on transient errors (default: 0)
  --rounds <n>             Repeat the proxy list N rounds to measure IP rotation (default: 1)
  --live-only              Only show passing (LIVE) proxies in output
  --json                   Print structured JSON output to stdout
  --csv <path>             Write full results to a CSV file (use '-' to print CSV to stdout)
  --min-pass-rate <pct>    Exit with code 1 if live pass rate percentage is below this threshold
  --no-color               Disable ANSI terminal colors
  -V, --version            Show program's version number and exit
  -h, --help               Show this help message and exit

Free browser diagnostics (WebRTC/DNS/Blacklist): https://ipcrazy.com/tools`;
}

function readStdinSync() {
  return fs.readFileSync(0, 'utf8');
}

export async function main(argv = process.argv.slice(2)) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        file: { type: 'string', short: 'f' },
        direct: { type: 'boolean', default: false },
        'default-scheme': { type: 'string', default: 'http' },
        'check-url': { type: 'string', default: DEFAULT_CHECK_URL },
        fast: { type: 'boolean', default: false },
        concurrency: { type: 'string', short: 'c', default: '10' },
        timeout: { type: 'string', short: 't', default: '12.0' },
        retries: { type: 'string', short: 'r', default: '0' },
        rounds: { type: 'string', default: '1' },
        'live-only': { type: 'boolean', default: false },
        json: { type: 'boolean', default: false },
        csv: { type: 'string' },
        'min-pass-rate': { type: 'string' },
        'no-color': { type: 'boolean', default: false },
        version: { type: 'boolean', short: 'V', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (err) {
    process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    return 2;
  }

  const { values, positionals } = parsed;

  if (values.help) {
    process.stdout.write(`${getHelpText()}\n`);
    return 0;
  }
  if (values.version) {
    process.stdout.write(`proxy-doctor ${VERSION}\n`);
    return 0;
  }

  const defaultScheme = values['default-scheme'];
  if (!VALID_DEFAULT_SCHEMES.has(defaultScheme)) {
    process.stderr.write(
      `Error: --default-scheme must be one of http, https, socks5, socks5h (got '${defaultScheme}')\n`
    );
    return 2;
  }

  const concurrency = Number.parseInt(values.concurrency, 10);
  const timeout = Number.parseFloat(values.timeout);
  const retries = Number.parseInt(values.retries, 10);
  const rounds = Number.parseInt(values.rounds, 10);
  const minPassRate =
    values['min-pass-rate'] !== undefined ? Number.parseFloat(values['min-pass-rate']) : null;

  if (!Number.isFinite(concurrency) || concurrency < 1) {
    process.stderr.write('Error: --concurrency must be a positive integer\n');
    return 2;
  }
  if (!Number.isFinite(timeout) || timeout <= 0) {
    process.stderr.write('Error: --timeout must be a positive number\n');
    return 2;
  }
  if (!Number.isFinite(retries) || retries < 0) {
    process.stderr.write('Error: --retries must be a non-negative integer\n');
    return 2;
  }
  if (!Number.isFinite(rounds) || rounds < 1) {
    process.stderr.write('Error: --rounds must be a positive integer\n');
    return 2;
  }
  if (minPassRate !== null && !Number.isFinite(minPassRate)) {
    process.stderr.write('Error: --min-pass-rate must be a valid number\n');
    return 2;
  }

  const checkUrl = values.fast ? FAST_CHECK_URL : values['check-url'];

  if (!values.direct && positionals.length === 0 && !values.file) {
    process.stderr.write(`${getHelpText()}\n`);
    return 2;
  }

  const results = [];
  if (values.direct) {
    const directRes = await probeTarget(null, { checkUrl, timeout, retries });
    results.push(directRes);
  }

  if (positionals.length > 0 || values.file) {
    const targets = [];
    const parseErrors = [];

    for (const raw of positionals) {
      try {
        targets.push(parseProxy(raw, defaultScheme));
      } catch (err) {
        parseErrors.push(err instanceof Error ? err.message : String(err));
      }
    }

    if (values.file) {
      let text;
      if (values.file === '-') {
        text = readStdinSync();
      } else {
        if (!fs.existsSync(values.file)) {
          process.stderr.write(`Error: Proxy file not found: ${values.file}\n`);
          return 2;
        }
        text = fs.readFileSync(values.file, 'utf8');
      }
      const { valid, errors } = loadProxiesFromLines(text.split(/\r?\n/), defaultScheme);
      targets.push(...valid);
      for (const [lineNo, msg] of errors) {
        parseErrors.push(`Line ${lineNo}: ${msg}`);
      }
    }

    for (const err of parseErrors) {
      process.stderr.write(`Parse warning: ${err}\n`);
    }

    if (targets.length > 0) {
      const batchRes = await runBatch(targets, {
        checkUrl,
        concurrency,
        timeout,
        retries,
        rounds,
      });
      results.push(...batchRes);
    }
  }

  if (results.length === 0) {
    process.stderr.write('Error: No valid proxy targets to test.\n');
    return 2;
  }

  const summary = summarizeResults(results);
  const visible = values['live-only'] ? results.filter((r) => r.ok) : results;

  if (values.csv) {
    const csvText = formatCsv(visible);
    if (values.csv === '-') {
      process.stdout.write(csvText);
    } else {
      fs.writeFileSync(values.csv, csvText, 'utf8');
      if (!values.json) {
        process.stderr.write(`Saved CSV report to ${values.csv}\n`);
      }
    }
  }

  if (values.json) {
    process.stdout.write(`${formatJson(visible, summary)}\n`);
  } else if (values.csv !== '-') {
    process.stdout.write(`${formatTable(visible, summary, { noColor: values['no-color'] })}\n`);
  }

  if (minPassRate !== null) {
    return summary.pass_rate_pct >= minPassRate ? 0 : 1;
  }
  return summary.live > 0 ? 0 : 1;
}
