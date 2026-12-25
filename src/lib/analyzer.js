export class UrlValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UrlValidationError';
  }
}

export const ENGINE = 'mock-heuristic-v0.1';
export const VERDICT_LABELS = {
  safe: 'Safe',
  suspicious: 'Suspicious',
  phishing: 'Phishing',
};

const SUSPICIOUS_TLDS = new Set([
  'zip', 'mov', 'click', 'top', 'xyz', 'live', 'link', 'country', 'gq', 'tk', 'ml', 'cf',
  'work', 'support', 'cam', 'rest', 'fit', 'buzz', 'monster', 'sbs', 'quest', 'icu', 'cyou',
]);

const SHORTENERS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'rb.gy', 'cutt.ly', 'is.gd', 'shorturl.at', 'tiny.cc',
  'ow.ly', 'buff.ly',
]);

const BRANDS = [
  ['paypal', ['paypal.com']],
  ['apple', ['apple.com', 'icloud.com']],
  ['google', ['google.com', 'youtube.com', 'gmail.com']],
  ['microsoft', ['microsoft.com', 'live.com', 'office.com', 'outlook.com']],
  ['amazon', ['amazon.com', 'amazon.co.uk', 'amazon.in']],
  ['netflix', ['netflix.com']],
  ['facebook', ['facebook.com', 'fb.com']],
  ['instagram', ['instagram.com']],
  ['whatsapp', ['whatsapp.com']],
  ['binance', ['binance.com']],
  ['coinbase', ['coinbase.com']],
  ['steam', ['steampowered.com', 'steamcommunity.com']],
  ['dhl', ['dhl.com']],
  ['fedex', ['fedex.com']],
  ['hsbc', ['hsbc.com', 'hsbc.co.uk', 'hsbc.in']],
  ['chase', ['chase.com']],
  ['wellsfargo', ['wellsfargo.com']],
  ['dropbox', ['dropbox.com']],
  ['linkedin', ['linkedin.com']],
  ['telegram', ['telegram.org', 't.me']],
  ['usps', ['usps.com']],
  ['irs', ['irs.gov']],
];

const LURE_WORDS = new Set([
  'login', 'signin', 'verify', 'verification', 'account', 'update', 'secure', 'password',
  'passwd', 'recover', 'unlock', 'confirm', 'billing', 'payment', 'invoice', 'wallet',
  'seed', 'airdrop', 'prize', 'bonus', 'gift', 'claim', 'suspend', 'suspended',
]);

const SECOND_LEVEL_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'co.in', 'com.au', 'co.jp', 'com.br', 'co.za',
  'com.sg', 'com.mx', 'co.nz', 'com.tr',
]);

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const PUNYCODE_LABEL = /^xn--/i;

function fail(message) {
  throw new UrlValidationError(message);
}

export function hashString(value) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function getVerdict(score) {
  if (score <= 29) return 'safe';
  if (score <= 64) return 'suspicious';
  return 'phishing';
}

export function normalizeUrl(raw) {
  if (typeof raw !== 'string') fail('Paste a link to get started.');
  const trimmed = raw.trim();
  if (!trimmed) fail('Paste a link to analyze.');
  if (/\s/.test(trimmed)) fail("Links can't contain spaces. Check the address and try again.");
  if (trimmed.length > 2048) fail('That link is too long for this demo.');

  let candidate = trimmed;
  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    const rest = trimmed.slice(schemeMatch[0].length);
    if (scheme === 'http' || scheme === 'https') {
      candidate = rest.startsWith('//') ? trimmed : `${scheme}://${rest.replace(/^\/+/, '')}`;
    } else if (/^\d/.test(rest)) {
      // A dotted host followed by :port matches the scheme pattern; treat it as a host:port.
      candidate = `https://${trimmed}`;
    } else {
      fail('Only http:// and https:// links can be analyzed in this demo.');
    }
  } else {
    candidate = `https://${trimmed}`;
  }

  let url;
  try {
    url = new URL(candidate);
  } catch {
    fail("That doesn't look like a valid link. Try something like example.com/page.");
  }

  if (!url.hostname) fail("That doesn't look like a valid link. Try something like example.com/page.");

  const hostname = url.hostname.toLowerCase();
  const isIpv6 = hostname.startsWith('[') && hostname.endsWith(']');
  const isIpv4 = IPV4.test(hostname);
  const isIp = isIpv4 || isIpv6;

  if (!isIp) {
    const labels = hostname.split('.');
    const invalidLabel = labels.some(
      (label) =>
        !label ||
        label.length > 63 ||
        !/^[a-z0-9-]+$/.test(label) ||
        label.startsWith('-') ||
        label.endsWith('-'),
    );
    if (labels.length < 2) {
      fail('Enter a full web address, like example.com or https://example.com/page.');
    }
    if (invalidLabel) {
      fail("That doesn't look like a valid domain. Check for typos like double dots.");
    }
  }

  url.hash = '';
  const normalizedUrl = url.href;
  const tld = isIp ? '' : hostname.split('.').at(-1);

  return {
    normalizedUrl,
    parts: {
      scheme: url.protocol.slice(0, -1),
      host: url.host.toLowerCase(),
      hostname,
      port: url.port,
      path: url.pathname,
      query: url.search,
      tld,
    },
  };
}

function splitLabels(hostname) {
  return hostname.split(/[.-]/).filter(Boolean);
}

function getRegisteredDomain(hostname) {
  const labels = hostname.split('.');
  const suffixLength = SECOND_LEVEL_SUFFIXES.has(labels.slice(-2).join('.')) ? 3 : 2;
  return {
    domain: labels.slice(-suffixLength).join('.'),
    labelCount: suffixLength,
  };
}

function lowerFirst(text) {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function joinList(items) {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function buildSummary(verdict, host, signals) {
  const ids = new Set(signals.map((signal) => signal.id));
  if (verdict === 'safe') {
    const reasons = [];
    if (ids.has('transport-https')) reasons.push('it uses HTTPS');
    if (ids.has('reserved-example')) reasons.push('it sits on a reserved example domain');
    const detail = reasons.length
      ? ` — ${joinList(reasons)}`
      : ' and shows few phishing patterns';
    return `${host} shows few warning signs in this simulated scan${detail}. Still, treat unexpected links with care.`;
  }

  const notable = signals
    .filter(
      (signal) =>
        signal.weight > 0 && signal.id !== 'baseline' && signal.id !== 'reputation-pulse',
    )
    .slice(0, verdict === 'phishing' ? 3 : 2)
    .map((signal) => lowerFirst(signal.label));

  if (verdict === 'suspicious') {
    const reason = notable.length ? ` — ${joinList(notable)}` : '';
    return `This simulated scan flags ${host} as suspicious${reason}. Confirm the sender through another channel before clicking.`;
  }

  const reason = notable.length ? ` — ${joinList(notable)} carry the most risk` : '';
  return `This simulated scan finds phishing-style patterns on ${host}${reason}. Treat the link as dangerous and verify the sender independently.`;
}

/**
 * Deterministic, offline mock analyzer. No network requests are made.
 * Risk weights add up to the displayed score (clamped to 0–100).
 */
export function analyzeUrl(raw) {
  const { normalizedUrl, parts } = normalizeUrl(raw);
  const { scheme, host, hostname, port, path, query, tld } = parts;
  const lowerUrl = normalizedUrl.toLowerCase();
  const target = `${path}${query}`.toLowerCase();
  const isIp = IPV4.test(hostname) || (hostname.startsWith('[') && hostname.endsWith(']'));
  const hash = hashString(normalizedUrl);
  const pulse = 1 + (hash % 8);
  const signals = [];

  signals.push({
    id: 'baseline',
    label: 'Unseen link baseline',
    detail: 'Every new link starts with a little doubt until its signals are weighed.',
    weight: 14,
  });

  if (scheme === 'https') {
    signals.push({
      id: 'transport-https',
      label: 'Encrypted transport',
      detail: 'Uses HTTPS, so the connection to the site is encrypted in transit.',
      weight: -10,
    });
  } else {
    signals.push({
      id: 'transport-http',
      label: 'Unencrypted transport',
      detail: 'Uses plain HTTP. Modern browsers warn on sites that do not use HTTPS.',
      weight: 14,
    });
  }

  if (isIp) {
    signals.push({
      id: 'ip-host',
      label: 'Raw IP address',
      detail: 'The link points to a numbered address instead of a domain name.',
      weight: 26,
    });
  }

  if (lowerUrl.includes('@') && (normalizedUrl.match(/^https?:\/\/[^/]*@/i) ?? []).length) {
    signals.push({
      id: 'embedded-userinfo',
      label: 'Embedded login text',
      detail: `Text before the "@" can disguise the destination. The real host is ${hostname}.`,
      weight: 24,
    });
  }

  if (!isIp && hostname.split('.').some((label) => PUNYCODE_LABEL.test(label))) {
    signals.push({
      id: 'punycode-host',
      label: 'Punycode domain',
      detail: 'Encoded characters can make a lookalike domain hard to read at a glance.',
      weight: 22,
    });
  }

  if (tld && SUSPICIOUS_TLDS.has(tld)) {
    signals.push({
      id: 'suspicious-tld',
      label: 'Watch-listed TLD',
      detail: `".${tld}" is on the prototype's watch list of frequently abused top-level domains.`,
      weight: 14,
    });
  }

  if (SHORTENERS.has(hostname) || [...SHORTENERS].some((domain) => hostname.endsWith(`.${domain}`))) {
    signals.push({
      id: 'shortener',
      label: 'Shortened link',
      detail: 'A link shortener hides the final destination until after the click.',
      weight: 14,
    });
  }

  if (!isIp) {
    const { domain: registeredDomain, labelCount } = getRegisteredDomain(hostname);
    const tokens = splitLabels(hostname);
    const brandMatch = BRANDS.find(([brand, officialDomains]) => {
      if (!tokens.includes(brand)) return false;
      return !officialDomains.includes(registeredDomain);
    });
    if (brandMatch) {
      signals.push({
        id: 'brand-lookalike',
        label: 'Brand on unrelated domain',
        detail: `"${brandMatch[0]}" appears in the host, but the registered domain is ${registeredDomain}.`,
        weight: 22,
      });
    }

    const subdomainCount = hostname.split('.').length - labelCount;
    if (subdomainCount >= 2) {
      signals.push({
        id: 'subdomain-depth',
        label: 'Deep subdomain nesting',
        detail: `${subdomainCount} subdomains sit in front of ${registeredDomain}, which can make a host look official.`,
        weight: 7,
      });
    }

    if (hostname.includes('-')) {
      signals.push({
        id: 'host-hyphen',
        label: 'Hyphenated hostname',
        detail: 'Hyphens often stitch brand words onto a less trusted domain.',
        weight: 7,
      });
    }

    const hostDigits = (hostname.match(/\d/g) ?? []).length;
    if (hostDigits >= 2) {
      signals.push({
        id: 'host-digits',
        label: 'Numbers in hostname',
        detail: `${hostDigits} digits appear in the hostname, a common trick in lookalike domains.`,
        weight: 6,
      });
    }
  }

  if (port) {
    signals.push({
      id: 'nonstandard-port',
      label: 'Non-standard port',
      detail: `Runs on port ${port} instead of the usual 80 or 443.`,
      weight: 9,
    });
  }

  const lureWords = [...new Set(target.split(/[^a-z0-9]+/).filter((token) => LURE_WORDS.has(token)))];
  if (lureWords.length) {
    signals.push({
      id: 'lure-language',
      label: 'Credential or urgency wording',
      detail: `The path or query uses ${lureWords.map((word) => `"${word}"`).join(', ')} to prompt a quick action.`,
      weight: Math.min(lureWords.length, 3) * 4,
    });
  }

  if (normalizedUrl.length > 140) {
    signals.push({
      id: 'long-url',
      label: 'Unusually long link',
      detail: `At ${normalizedUrl.length} characters, the link is long enough to hide its real destination.`,
      weight: 12,
    });
  } else if (normalizedUrl.length > 75) {
    signals.push({
      id: 'long-url',
      label: 'Long link',
      detail: `At ${normalizedUrl.length} characters, the link is long enough to bury details.`,
      weight: 7,
    });
  }

  if (/\d/.test(target)) {
    signals.push({
      id: 'digits-in-target',
      label: 'Numeric link details',
      detail: 'Numbers in the path or query often make a link look unique or tracked.',
      weight: 3,
    });
  }

  const isReservedExample = ['example.com', 'example.org', 'example.net'].some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
  if (isReservedExample) {
    signals.push({
      id: 'reserved-example',
      label: 'Reserved example domain',
      detail: 'Uses a domain reserved for documentation, so it is treated as low risk in this demo.',
      weight: -8,
    });
  }

  signals.push({
    id: 'reputation-pulse',
    label: 'Simulated reputation pulse',
    detail: `A deterministic hash of the normalised link sets this placeholder value (${pulse}/8). No real threat feed is queried.`,
    weight: pulse,
  });

  signals.sort((a, b) => b.weight - a.weight);

  const rawScore = signals.reduce((total, signal) => total + signal.weight, 0);
  const score = Math.max(0, Math.min(100, rawScore));
  const verdict = getVerdict(score);

  const nearestBoundary = Math.min(Math.abs(score - 29.5), Math.abs(score - 64.5));
  const separation = Math.min(nearestBoundary, 35) / 35;
  const confidence =
    Math.round(
      Math.min(0.97, Math.max(0.72, 0.76 + separation * 0.13 + ((hash >>> 8) % 6) / 100)) * 100,
    ) / 100;

  return {
    simulated: true,
    engine: ENGINE,
    normalizedUrl,
    host,
    score,
    verdict,
    verdictLabel: VERDICT_LABELS[verdict],
    confidence,
    summary: buildSummary(verdict, host, signals),
    signals,
  };
}
