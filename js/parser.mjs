/**
 * Proxy URL normalization, shorthand parsing, credential redaction, and lint checks.
 */

export const SUPPORTED_SCHEMES = Object.freeze([
  'http',
  'https',
  'socks5',
  'socks5h',
  'socks4',
  'socks4a',
]);

function encodeUserinfo(username, password) {
  return `${encodeURIComponent(username)}:${encodeURIComponent(password)}`;
}

function normalizeAuthority(scheme, authorityAndPath) {
  const slashIdx = authorityAndPath.indexOf('/');
  const authority = (slashIdx === -1 ? authorityAndPath : authorityAndPath.slice(0, slashIdx)).trim();
  const atIdx = authority.lastIndexOf('@');
  if (atIdx === -1) {
    return `${scheme}://${authority}`;
  }

  const userinfo = authority.slice(0, atIdx);
  const hostport = authority.slice(atIdx + 1);
  const colonIdx = userinfo.indexOf(':');
  let encoded;
  if (colonIdx !== -1) {
    const user = userinfo.slice(0, colonIdx);
    const pwd = userinfo.slice(colonIdx + 1);
    const encUser = user.includes('%') ? user : encodeURIComponent(user);
    const encPwd = pwd.includes('%') ? pwd : encodeURIComponent(pwd);
    encoded = `${encUser}:${encPwd}`;
  } else {
    encoded = userinfo.includes('%') ? userinfo : encodeURIComponent(userinfo);
  }
  return `${scheme}://${encoded}@${hostport}`;
}

export function redactProxyString(value) {
  if (!value.includes('@')) {
    return value;
  }
  const schemeIdx = value.indexOf('://');
  if (schemeIdx !== -1) {
    const scheme = value.slice(0, schemeIdx);
    const rest = value.slice(schemeIdx + 3);
    const atIdx = rest.lastIndexOf('@');
    const hostpart = rest.slice(atIdx + 1);
    return `${scheme}://***@${hostpart}`;
  }
  const atIdx = value.lastIndexOf('@');
  return `***@${value.slice(atIdx + 1)}`;
}

export function parseProxy(raw, defaultScheme = 'http') {
  const text = String(raw ?? '').trim();
  if (!text) {
    throw new Error('Empty proxy entry');
  }

  const schemeFallback = String(defaultScheme).toLowerCase().trim();
  if (!SUPPORTED_SCHEMES.includes(schemeFallback)) {
    throw new Error(`Unsupported default scheme: '${defaultScheme}'`);
  }

  let normalized;
  let scheme;
  const schemeIdx = text.indexOf('://');
  if (schemeIdx !== -1) {
    scheme = text.slice(0, schemeIdx).toLowerCase().trim();
    const rest = text.slice(schemeIdx + 3);
    if (!SUPPORTED_SCHEMES.includes(scheme)) {
      throw new Error(`Unsupported proxy scheme: '${scheme}'`);
    }
    normalized = normalizeAuthority(scheme, rest);
  } else {
    scheme = schemeFallback;
    const isIpv6 = text.startsWith('[');
    if (!isIpv6) {
      // Handle host:port:user:pass shorthand (even when password contains '@' or ':')
      const firstColon = text.indexOf(':');
      const secondColon = firstColon !== -1 ? text.indexOf(':', firstColon + 1) : -1;
      const thirdColon = secondColon !== -1 ? text.indexOf(':', secondColon + 1) : -1;
      if (firstColon !== -1 && secondColon !== -1 && thirdColon !== -1) {
        const hostPart = text.slice(0, firstColon);
        const portPart = text.slice(firstColon + 1, secondColon);
        const userPart = text.slice(secondColon + 1, thirdColon);
        const pwdPart = text.slice(thirdColon + 1);
        if (/^\d+$/.test(portPart) && !hostPart.includes('@')) {
          normalized = `${schemeFallback}://${encodeUserinfo(userPart, pwdPart)}@${hostPart}:${portPart}`;
        }
      }
    }
    if (!normalized) {
      normalized = normalizeAuthority(schemeFallback, text);
    }
  }

  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(`Proxy must include both host and port: ${redactProxyString(text)}`);
  }

  // Note: URL() omits default ports (80 for http, 443 for https), so extract explicit port from authority
  const authority = normalized.slice(normalized.indexOf('://') + 3);
  const hostPortPart = authority.includes('@') ? authority.slice(authority.lastIndexOf('@') + 1) : authority;
  let explicitPortStr = '';
  if (hostPortPart.startsWith('[')) {
    const closeBracket = hostPortPart.indexOf(']');
    if (closeBracket !== -1 && hostPortPart[closeBracket + 1] === ':') {
      explicitPortStr = hostPortPart.slice(closeBracket + 2);
    }
  } else {
    const lastColon = hostPortPart.lastIndexOf(':');
    if (lastColon !== -1) {
      explicitPortStr = hostPortPart.slice(lastColon + 1);
    }
  }

  if (!parsed.hostname || !explicitPortStr || !/^\d+$/.test(explicitPortStr)) {
    throw new Error(`Proxy must include both host and port: ${redactProxyString(text)}`);
  }

  const port = Number.parseInt(explicitPortStr, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Proxy port out of range: ${port}`);
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  const hostFmt = hostname.includes(':') ? `[${hostname}]` : hostname;
  const hasAuth = authority.includes('@');
  const display = hasAuth
    ? `${scheme}://***@${hostFmt}:${port}`
    : `${scheme}://${hostFmt}:${port}`;

  const warnings = [];
  if (scheme === 'socks5') {
    warnings.push('LOCAL_DNS_RISK: use socks5h:// for remote DNS resolution');
  } else if (scheme === 'socks4') {
    warnings.push('LOCAL_DNS_RISK: use socks4a:// or socks5h:// for remote DNS');
  }

  return Object.freeze({
    raw_input: text,
    url: normalized,
    scheme,
    host: hostname,
    port,
    has_auth: hasAuth,
    display,
    warnings: Object.freeze(warnings),
  });
}

export function loadProxiesFromLines(lines, defaultScheme = 'http') {
  const valid = [];
  const errors = [];
  for (let i = 0; i < lines.length; i += 1) {
    const stripped = String(lines[i] ?? '').trim();
    if (!stripped || stripped.startsWith('#')) {
      continue;
    }
    try {
      valid.push(parseProxy(stripped, defaultScheme));
    } catch (err) {
      errors.push([i + 1, err instanceof Error ? err.message : String(err)]);
    }
  }
  return { valid, errors };
}
