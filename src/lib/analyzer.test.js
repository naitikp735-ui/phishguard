import test from 'node:test';
import assert from 'node:assert/strict';

import {
  UrlValidationError,
  analyzeUrl,
  getVerdict,
  hashString,
  normalizeUrl,
} from './analyzer.js';
import { SAMPLE_URLS as SAMPLES } from './samples.js';

const signalIds = (result) => result.signals.map((signal) => signal.id);

test('normalizeUrl adds https, lowercases the host and drops fragments', () => {
  assert.equal(normalizeUrl('  Example.COM/help#team ').normalizedUrl, 'https://example.com/help');
  assert.equal(
    normalizeUrl('HTTPS://EXAMPLE.COM:443/Path?A=1#frag').normalizedUrl,
    'https://example.com/Path?A=1',
  );
});

test('normalizeUrl rejects empty, malformed and non-http inputs', () => {
  for (const [raw, message] of [
    ['', /paste a link/i],
    ['   ', /paste a link/i],
    ['not a url', /spaces/i],
    ['javascript:alert(1)', /http/i],
    ['ftp://example.com/file', /http/i],
    ['https://localhost/secret', /full web address/i],
    ['https://example..com/', /valid domain/i],
    ['http://', /valid link/i],
  ]) {
    assert.throws(() => normalizeUrl(raw), (error) => {
      assert.ok(error instanceof UrlValidationError, `expected UrlValidationError for "${raw}"`);
      assert.match(error.message, message);
      return true;
    });
  }
});

test('normalizeUrl splits the address into display parts', () => {
  const { parts } = normalizeUrl('http://example.com:8080/login/verify-account?id=4821');
  assert.equal(parts.scheme, 'http');
  assert.equal(parts.hostname, 'example.com');
  assert.equal(parts.host, 'example.com:8080');
  assert.equal(parts.port, '8080');
  assert.equal(parts.path, '/login/verify-account');
  assert.equal(parts.query, '?id=4821');
  assert.equal(parts.tld, 'com');
});

test('hashString is deterministic, unsigned and sensitive to input', () => {
  assert.equal(hashString('example.com'), hashString('example.com'));
  assert.notEqual(hashString('example.com'), hashString('example.org'));
  assert.ok(hashString('anything') >= 0);
  assert.ok(hashString('anything') <= 0xffffffff);
});

test('verdict thresholds split the score at 30 and 65', () => {
  assert.equal(getVerdict(0), 'safe');
  assert.equal(getVerdict(29), 'safe');
  assert.equal(getVerdict(30), 'suspicious');
  assert.equal(getVerdict(64), 'suspicious');
  assert.equal(getVerdict(65), 'phishing');
  assert.equal(getVerdict(100), 'phishing');
});

test('each bundled sample lands in its intended verdict band', () => {
  assert.equal(analyzeUrl(SAMPLES.safe).verdict, 'safe');
  assert.equal(analyzeUrl(SAMPLES.suspicious).verdict, 'suspicious');
  assert.equal(analyzeUrl(SAMPLES.phishing).verdict, 'phishing');
});

test('safe sample is low risk with trust signals and no fear-mongering', () => {
  const result = analyzeUrl(SAMPLES.safe);
  assert.equal(result.simulated, true);
  assert.equal(result.normalizedUrl, 'https://example.com/welcome');
  assert.ok(result.score >= 0 && result.score <= 29);
  assert.ok(result.confidence >= 0.7 && result.confidence <= 0.98);
  assert.ok(result.summary.length > 20);
  const ids = signalIds(result);
  assert.ok(ids.includes('transport-https'));
  assert.ok(ids.includes('reserved-example'));
  assert.ok(ids.includes('reputation-pulse'));
  assert.ok(!ids.includes('transport-http'));
  assert.ok(result.signals.find((signal) => signal.id === 'transport-https').weight < 0);
});

test('suspicious sample explains transport, port, language and example-domain signals', () => {
  const result = analyzeUrl(SAMPLES.suspicious);
  assert.ok(result.score >= 30 && result.score <= 64);
  const ids = signalIds(result);
  for (const id of ['transport-http', 'nonstandard-port', 'lure-language', 'reserved-example']) {
    assert.ok(ids.includes(id), `expected signal ${id}`);
  }
  assert.match(result.summary, /simulat/i);
});

test('phishing sample carries brand-lookalike, risky TLD, hyphen and plain-HTTP signals', () => {
  const result = analyzeUrl(SAMPLES.phishing);
  assert.ok(result.score >= 65 && result.score <= 100);
  assert.equal(result.host, 'paypal-secure-login.example-account.xyz');
  const ids = signalIds(result);
  for (const id of ['transport-http', 'brand-lookalike', 'suspicious-tld', 'host-hyphen', 'long-url']) {
    assert.ok(ids.includes(id), `expected signal ${id}`);
  }
  const brand = result.signals.find((signal) => signal.id === 'brand-lookalike');
  assert.match(brand.detail, /paypal/i);
  assert.match(brand.detail, /example-account\.xyz/i);
});

test('identical links and normalised aliases return identical results', () => {
  const first = analyzeUrl(SAMPLES.suspicious);
  const second = analyzeUrl(SAMPLES.suspicious);
  assert.deepEqual(first, second);

  const alias = analyzeUrl('  HTTP://EXAMPLE.com:8080/login/verify-account?id=4821#frag ');
  assert.deepEqual(alias, analyzeUrl('http://example.com:8080/login/verify-account?id=4821'));
  assert.equal(alias.verdict, 'suspicious');
});

test('display score equals clamped sum of signal weights', () => {
  for (const raw of [
    ...Object.values(SAMPLES),
    'http://192.168.10.25/login',
    'https://bit.ly/3xYzAbC',
    'http://xn--pypal-4ve.com/verify',
    'https://paypal.com@evil.example/verify',
    'https://www.paypal.com/signin',
  ]) {
    const result = analyzeUrl(raw);
    const sum = result.signals.reduce((total, signal) => total + signal.weight, 0);
    assert.equal(result.score, Math.max(0, Math.min(100, sum)), raw);
    assert.equal(result.verdict, getVerdict(result.score), raw);
    assert.equal(result.simulated, true);
    assert.equal(typeof result.engine, 'string');
  }
});

test('structure-derived signals fire for IP hosts, shorteners, punycode, userinfo and lookalikes', () => {
  assert.ok(signalIds(analyzeUrl('http://192.168.10.25/login')).includes('ip-host'));
  assert.ok(signalIds(analyzeUrl('https://bit.ly/3xYzAbC')).includes('shortener'));
  assert.ok(signalIds(analyzeUrl('http://xn--pypal-4ve.com/verify')).includes('punycode-host'));
  assert.ok(signalIds(analyzeUrl('https://paypal.com@evil.example/verify')).includes('embedded-userinfo'));
  const subdomainBrand = analyzeUrl('https://paypal.com.account-check.xyz/login');
  assert.ok(signalIds(subdomainBrand).includes('brand-lookalike'));
  assert.equal(analyzeUrl('https://www.paypal.com/signin').verdict, 'safe');
  assert.ok(!signalIds(analyzeUrl('https://www.paypal.com/signin')).includes('brand-lookalike'));
});

test('partial brand words and ordinary subdomains do not trigger false brand flags', () => {
  assert.ok(!signalIds(analyzeUrl('https://pineapple.example/')).includes('brand-lookalike'));
  const nested = analyzeUrl('https://login.secure.example.com/account');
  assert.ok(signalIds(nested).includes('subdomain-depth'));
  assert.ok(!signalIds(nested).includes('brand-lookalike'));
});

test('risk weights use sign to communicate direction and signals are sorted by magnitude', () => {
  const result = analyzeUrl(SAMPLES.phishing);
  const weights = result.signals.map((signal) => signal.weight);
  const sorted = [...weights].sort((a, b) => b - a);
  assert.deepEqual(weights, sorted);
  assert.ok(weights.some((weight) => weight > 0));
  assert.ok(result.signals.every((signal) => typeof signal.label === 'string' && signal.detail.length > 10));
  // Trust signals never appear for this link, and weights never exceed a clamp-friendly range.
  assert.ok(weights.every((weight) => Number.isInteger(weight) && Math.abs(weight) <= 30));
});
