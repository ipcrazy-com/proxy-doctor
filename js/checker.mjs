/**
 * Async concurrent proxy diagnostics and latency benchmarking engine.
 */

import http from 'node:http';
import https from 'node:https';
import { performance } from 'node:perf_hooks';
import { HttpProxyAgent } from 'http-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';

export const VERSION = '0.1.0';
export const DEFAULT_CHECK_URL = 'https://ipcrazy.com/api/tools/my-ip';
export const FAST_CHECK_URL = 'https://ipcrazy.com/api/v1/ip';

function round1(val) {
  return Math.round(val * 10) / 10;
}

function percentile(sortedVals, pct) {
  if (!sortedVals.length) return null;
  if (sortedVals.length === 1) return round1(sortedVals[0]);
  const k = (sortedVals.length - 1) * (pct / 100.0);
  const low = Math.floor(k);
  const high = Math.ceil(k);
  if (low === high) return round1(sortedVals[low]);
  const val = sortedVals[low] + (sortedVals[high] - sortedVals[low]) * (k - low);
  return round1(val);
}

export function summarizeResults(results) {
  const total = results.length;
  const liveRows = results.filter((r) => r.ok);
  const live = liveRows.length;
  const dead = total - live;
  const passRate = total ? round1((live / total) * 100.0) : 0.0;
  const uniqueExits = new Set(liveRows.map((r) => r.exit_ip).filter(Boolean)).size;
  const latencies = liveRows
    .map((r) => r.latency_ms)
    .filter((v) => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b);

  return {
    total,
    live,
    dead,
    pass_rate_pct: passRate,
    unique_exits: uniqueExits,
    min_ms: latencies.length ? round1(latencies[0]) : null,
    p50_ms: percentile(latencies, 50),
    p95_ms: percentile(latencies, 95),
    max_ms: latencies.length ? round1(latencies[latencies.length - 1]) : null,
  };
}

export function extractPayload(bodyText, contentType = '') {
  const text = String(bodyText ?? '').trim();
  const ct = String(contentType ?? '').toLowerCase();

  if (ct.includes('json') || (text.startsWith('{') && text.endsWith('}'))) {
    let data = {};
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed;
      }
    } catch {
      data = {};
    }

    const geo = data.geo && typeof data.geo === 'object' && !Array.isArray(data.geo) ? data.geo : data;
    const headers =
      data.headers && typeof data.headers === 'object' && !Array.isArray(data.headers)
        ? data.headers
        : {};
    const transparent = [];
    for (const hkey of ['via', 'forwarded', 'xForwardedFor', 'x-forwarded-for']) {
      const val = headers[hkey];
      if (typeof val === 'string' && val.trim()) {
        transparent.push(`${hkey}=${val.trim()}`);
      }
    }

    return {
      exit_ip: String(geo.ip || data.origin || '').trim(),
      country: String(geo.countryCode || geo.country || '').trim(),
      city: String(geo.city || '').trim(),
      asn: String(geo.asn || '').trim(),
      isp: String(geo.isp || geo.org || '').trim(),
      hosting: typeof geo.hosting === 'boolean' ? geo.hosting : null,
      proxy_flag: typeof geo.proxy === 'boolean' ? geo.proxy : null,
      transparent_headers: transparent,
    };
  }

  const firstLine = text ? text.split(/\r?\n/, 1)[0].trim() : '';
  return {
    exit_ip: firstLine.length <= 64 ? firstLine : '',
    country: '',
    city: '',
    asn: '',
    isp: '',
    hosting: null,
    proxy_flag: null,
    transparent_headers: [],
  };
}

function classifyError(err) {
  const msg = String(err?.message || err || '');
  const code = String(err?.code || '');
  if (msg.includes('407')) {
    return 'HTTP 407 Proxy Authentication Required (credentials redacted)';
  }
  if (code === 'ETIMEDOUT' || msg.toLowerCase().includes('timeout')) {
    return 'Request timeout';
  }
  if (code === 'ECONNREFUSED' || code === 'EHOSTUNREACH' || code === 'ENOTFOUND' || code === 'ECONNRESET') {
    return 'Connection refused or unreachable';
  }
  if (msg.toLowerCase().includes('proxy') || msg.toLowerCase().includes('socks')) {
    return 'Proxy handshake/connection error';
  }
  return err?.name || 'RequestError';
}

function createAgent(proxy, targetProtocol, timeoutMs) {
  if (!proxy) return undefined;
  if (proxy.scheme.startsWith('socks')) {
    return new SocksProxyAgent(proxy.url, { timeout: timeoutMs });
  }
  if (targetProtocol === 'http:') {
    return new HttpProxyAgent(proxy.url);
  }
  return new HttpsProxyAgent(proxy.url);
}

function requestOnce(urlStr, { proxy, headers, timeoutMs, maxRedirects = 5 }) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(urlStr);
    const isHttps = parsedUrl.protocol === 'https:';
    const mod = isHttps ? https : http;
    const agent = createAgent(proxy, parsedUrl.protocol, timeoutMs);

    const req = mod.request(
      parsedUrl,
      {
        method: 'GET',
        headers,
        agent,
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (
          status >= 300 &&
          status < 400 &&
          res.headers.location &&
          maxRedirects > 0
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsedUrl).toString();
          resolve(
            requestOnce(nextUrl, {
              proxy,
              headers,
              timeoutMs,
              maxRedirects: maxRedirects - 1,
            })
          );
          return;
        }

        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: status,
            contentType: String(res.headers['content-type'] || ''),
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
        res.on('error', reject);
      }
    );

    req.on('timeout', () => {
      const err = new Error('Request timeout');
      err.code = 'ETIMEDOUT';
      req.destroy(err);
    });
    req.on('error', reject);
    req.end();
  });
}

export async function probeTarget(
  proxy,
  {
    checkUrl = DEFAULT_CHECK_URL,
    timeout = 12.0,
    retries = 0,
    requester = null,
  } = {}
) {
  const targetLabel = proxy ? proxy.display : 'direct';
  const scheme = proxy ? proxy.scheme : 'direct';
  const baseWarnings = proxy ? [...proxy.warnings] : [];

  const headers = {
    'User-Agent': `proxy-doctor/${VERSION} (+https://github.com/ipcrazy-com/proxy-doctor)`,
    Accept: 'application/json, text/plain;q=0.9',
  };

  const timeoutMs = Math.max(100, Math.round(timeout * 1000));
  let lastError = '';
  let lastStatus = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const t0 = performance.now();
    try {
      const resp = requester
        ? await requester(checkUrl, { proxy, headers, timeoutMs })
        : await requestOnce(checkUrl, { proxy, headers, timeoutMs });
      const elapsedMs = round1(performance.now() - t0);
      lastStatus = resp.statusCode;

      if (resp.statusCode === 407) {
        return {
          target: targetLabel,
          scheme,
          ok: false,
          status_code: 407,
          latency_ms: elapsedMs,
          exit_ip: '',
          country: '',
          city: '',
          asn: '',
          isp: '',
          hosting: null,
          proxy_flag: null,
          transparent_headers: [],
          warnings: baseWarnings,
          error: 'HTTP 407 Proxy Authentication Required (credentials redacted)',
        };
      }

      if (resp.statusCode >= 400) {
        lastError = `HTTP ${resp.statusCode}`;
        if (attempt < retries) continue;
        return {
          target: targetLabel,
          scheme,
          ok: false,
          status_code: resp.statusCode,
          latency_ms: elapsedMs,
          exit_ip: '',
          country: '',
          city: '',
          asn: '',
          isp: '',
          hosting: null,
          proxy_flag: null,
          transparent_headers: [],
          warnings: baseWarnings,
          error: lastError,
        };
      }

      const parsed = extractPayload(resp.text, resp.contentType);
      const warnings = [...baseWarnings];
      if (parsed.transparent_headers.length) {
        warnings.push(`TRANSPARENT_HEADER: ${parsed.transparent_headers.join('; ')}`);
      }
      if (parsed.hosting === true) {
        warnings.push('DATACENTER_ASN: exit flagged as hosting/datacenter');
      }

      return {
        target: targetLabel,
        scheme,
        ok: true,
        status_code: resp.statusCode,
        latency_ms: elapsedMs,
        exit_ip: parsed.exit_ip,
        country: parsed.country,
        city: parsed.city,
        asn: parsed.asn,
        isp: parsed.isp,
        hosting: parsed.hosting,
        proxy_flag: parsed.proxy_flag,
        transparent_headers: parsed.transparent_headers,
        warnings,
        error: '',
      };
    } catch (err) {
      lastError = classifyError(err);
      if (attempt < retries) continue;
    }
  }

  return {
    target: targetLabel,
    scheme,
    ok: false,
    status_code: lastStatus,
    latency_ms: null,
    exit_ip: '',
    country: '',
    city: '',
    asn: '',
    isp: '',
    hosting: null,
    proxy_flag: null,
    transparent_headers: [],
    warnings: baseWarnings,
    error: lastError || 'Unknown probe error',
  };
}

export async function runBatch(
  proxies,
  {
    checkUrl = DEFAULT_CHECK_URL,
    concurrency = 10,
    timeout = 12.0,
    retries = 0,
    rounds = 1,
    requester = null,
  } = {}
) {
  const expanded = [];
  const totalRounds = Math.max(1, rounds);
  for (let i = 0; i < totalRounds; i += 1) {
    expanded.push(...proxies);
  }

  const results = new Array(expanded.length);
  const limit = Math.max(1, Math.min(concurrency, expanded.length || 1));
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= expanded.length) return;
      results[idx] = await probeTarget(expanded[idx], {
        checkUrl,
        timeout,
        retries,
        requester,
      });
    }
  }

  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
}
