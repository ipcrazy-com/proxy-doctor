/**
 * Terminal table, JSON, and CSV formatters for proxy-doctor results.
 */

const RESET = '\x1b[0m';
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';

function supportsColor(noColor) {
  if (noColor) return false;
  return Boolean(process.stdout && process.stdout.isTTY);
}

function truncate(text, maxLen) {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

export function formatTable(results, summary, { noColor = false } = {}) {
  const useColor = supportsColor(noColor);
  const paint = (txt, code) => (useColor ? `${code}${txt}${RESET}` : txt);

  const headers = ['STATUS', 'PROXY', 'LATENCY', 'EXIT IP', 'GEO', 'ISP / ASN', 'NOTES'];
  const rows = results.map((r) => {
    const statusRaw = r.ok ? 'LIVE' : 'FAIL';
    const latency = typeof r.latency_ms === 'number' ? `${Math.round(r.latency_ms)} ms` : '-';
    const exitIp = r.exit_ip || '-';
    const geo =
      r.country || r.city
        ? `${r.country}/${r.city}`.replace(/^\/+|\/+$/g, '')
        : '-';
    const ispAsn = r.asn || r.isp || '-';
    let notes;
    if (!r.ok) {
      notes = r.error || 'Failed';
    } else if (r.warnings && r.warnings.length) {
      notes = r.warnings.join('; ');
    } else if (r.hosting === false) {
      notes = 'Clean ISP';
    } else {
      notes = 'OK';
    }

    return [
      statusRaw,
      truncate(r.target, 34),
      latency,
      truncate(exitIp, 22),
      truncate(geo, 20),
      truncate(ispAsn, 28),
      truncate(notes, 44),
    ];
  });

  const widths = headers.map((h) => h.length);
  for (const row of rows) {
    for (let i = 0; i < row.length; i += 1) {
      widths[i] = Math.max(widths[i], row[i].length);
    }
  }

  const lines = [];
  const headerLine = headers.map((h, i) => h.padEnd(widths[i])).join('  ');
  const sepLine = widths.map((w) => '-'.repeat(w)).join('  ');
  lines.push(paint(headerLine, BOLD));
  lines.push(paint(sepLine, DIM));

  for (const row of rows) {
    const padded = row.map((cell, i) => cell.padEnd(widths[i]));
    padded[0] = paint(padded[0], row[0] === 'LIVE' ? GREEN : RED);
    if (
      row[6].startsWith('LOCAL_DNS_RISK') ||
      row[6].startsWith('TRANSPARENT_HEADER') ||
      row[6].startsWith('DATACENTER_ASN')
    ) {
      padded[6] = paint(padded[6], YELLOW);
    }
    lines.push(padded.join('  '));
  }

  const p50Str = typeof summary.p50_ms === 'number' ? `${Math.round(summary.p50_ms)} ms` : '-';
  const p95Str = typeof summary.p95_ms === 'number' ? `${Math.round(summary.p95_ms)} ms` : '-';
  const summaryLine =
    `\nSummary: ${summary.live}/${summary.total} live (${summary.pass_rate_pct.toFixed(1)}%) | ` +
    `${summary.unique_exits} unique exits | p50=${p50Str} | p95=${p95Str}`;
  lines.push(paint(summaryLine, CYAN));
  lines.push(paint('Web diagnostics & DNS/WebRTC leak tests: https://ipcrazy.com/tools', DIM));
  return lines.join('\n');
}

export function formatJson(results, summary) {
  return JSON.stringify({ summary, results }, null, 2);
}

function csvEscape(value) {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatCsv(results) {
  const fields = [
    'ok',
    'target',
    'scheme',
    'status_code',
    'latency_ms',
    'exit_ip',
    'country',
    'city',
    'asn',
    'isp',
    'hosting',
    'proxy_flag',
    'warnings',
    'error',
  ];
  const lines = [fields.join(',')];
  for (const r of results) {
    const row = {
      ...r,
      warnings: Array.isArray(r.warnings) ? r.warnings.join('; ') : '',
    };
    lines.push(fields.map((f) => csvEscape(row[f])).join(','));
  }
  return `${lines.join('\n')}\n`;
}
