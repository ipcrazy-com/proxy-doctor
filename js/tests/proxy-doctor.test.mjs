import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseProxy,
  redactProxyString,
  loadProxiesFromLines,
  probeTarget,
  runBatch,
  summarizeResults,
  formatJson,
  formatCsv,
  formatTable,
} from '../index.mjs';

test('parseProxy handles standard URLs and redacts credentials', () => {
  const p = parseProxy('socks5h://alice:s3cr@t:pw@static.ipcrazy.com:6616');
  assert.equal(p.scheme, 'socks5h');
  assert.equal(p.host, 'static.ipcrazy.com');
  assert.equal(p.port, 6616);
  assert.equal(p.has_auth, true);
  assert.equal(p.display, 'socks5h://***@static.ipcrazy.com:6616');
  assert.deepEqual(p.warnings, []);
});

test('parseProxy handles host:port:user:pass shorthand', () => {
  const p = parseProxy('gate.ipcrazy.com:2000:u1:p@ss:word', 'socks5h');
  assert.equal(p.scheme, 'socks5h');
  assert.equal(p.host, 'gate.ipcrazy.com');
  assert.equal(p.port, 2000);
  assert.equal(p.display, 'socks5h://***@gate.ipcrazy.com:2000');
  assert.ok(p.url.includes('u1:p%40ss%3Aword@gate.ipcrazy.com:2000'));
});

test('parseProxy emits LOCAL_DNS_RISK warning for socks5://', () => {
  const p = parseProxy('socks5://1.2.3.4:1080');
  assert.equal(p.warnings.length, 1);
  assert.ok(p.warnings[0].startsWith('LOCAL_DNS_RISK'));
});

test('redactProxyString masks userinfo', () => {
  assert.equal(
    redactProxyString('http://user:pass@proxy.example.com:8080'),
    'http://***@proxy.example.com:8080'
  );
  assert.equal(redactProxyString('proxy.example.com:8080'), 'proxy.example.com:8080');
});

test('loadProxiesFromLines ignores comments and blank lines', () => {
  const { valid, errors } = loadProxiesFromLines([
    '# comment',
    '',
    'http://1.2.3.4:8080',
    'bad-entry-without-port',
  ]);
  assert.equal(valid.length, 1);
  assert.equal(errors.length, 1);
  assert.equal(errors[0][0], 4);
});

test('probeTarget parses IPCrazy JSON payload and flags datacenter/headers', async () => {
  const p = parseProxy('http://u:p@proxy.example.com:8080');
  const res = await probeTarget(p, {
    requester: async () => ({
      statusCode: 200,
      contentType: 'application/json',
      text: JSON.stringify({
        geo: {
          ip: '203.0.113.42',
          countryCode: 'US',
          city: 'Ashburn',
          asn: 'AS7018',
          isp: 'AT&T Services',
          hosting: true,
          proxy: false,
        },
        headers: { via: '1.1 squid' },
      }),
    }),
  });
  assert.equal(res.ok, true);
  assert.equal(res.exit_ip, '203.0.113.42');
  assert.equal(res.country, 'US');
  assert.equal(res.city, 'Ashburn');
  assert.ok(res.warnings.some((w) => w.startsWith('TRANSPARENT_HEADER')));
  assert.ok(res.warnings.some((w) => w.startsWith('DATACENTER_ASN')));
});

test('probeTarget redacts HTTP 407 errors', async () => {
  const p = parseProxy('http://secretuser:secretpass@proxy.example.com:8080');
  const res = await probeTarget(p, {
    requester: async () => ({
      statusCode: 407,
      contentType: 'text/plain',
      text: 'Proxy Auth Required',
    }),
  });
  assert.equal(res.ok, false);
  assert.equal(res.status_code, 407);
  assert.ok(res.error.includes('407'));
  assert.ok(!res.error.includes('secretpass'));
});

test('runBatch, summarizeResults, and formatters work end to end', async () => {
  const proxies = [
    parseProxy('socks5h://u:p@a.example.com:1080'),
    parseProxy('socks5h://u:p@b.example.com:1080'),
  ];
  let n = 0;
  const results = await runBatch(proxies, {
    rounds: 2,
    concurrency: 2,
    requester: async () => {
      n += 1;
      return {
        statusCode: 200,
        contentType: 'text/plain',
        text: `198.51.100.${n}\n`,
      };
    },
  });
  assert.equal(results.length, 4);
  const summary = summarizeResults(results);
  assert.equal(summary.total, 4);
  assert.equal(summary.live, 4);
  assert.equal(summary.unique_exits, 4);
  assert.equal(summary.pass_rate_pct, 100);

  const table = formatTable(results, summary, { noColor: true });
  assert.ok(table.includes('Summary: 4/4 live (100.0%)'));
  const json = JSON.parse(formatJson(results, summary));
  assert.equal(json.results.length, 4);
  const csv = formatCsv(results);
  assert.ok(csv.startsWith('ok,target,scheme,'));
});
