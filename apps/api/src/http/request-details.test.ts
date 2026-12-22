import { describe, expect, it } from 'vitest';
import { clientIp } from './client-ip.ts';
import { parseDevice } from './device.ts';

describe('HU-CUE-001 · dispositivo', () => {
  const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0';
  it.each([
    ['mobile', 'Android', 'Firefox', '(Android 16; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0'],
    ['mobile', 'Android', 'Chrome', `(Linux; Android 10; K) ${chrome} Mobile Safari/537.36`],
    ['tablet', 'Android', 'Chrome', `(Linux; Android 10; K) ${chrome} Safari/537.36`],
    ['mobile', 'iOS', 'Safari', '(iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/1 Safari/604.1'],
    ['desktop', 'Windows', 'Edge', `(Windows NT 10.0; Win64) ${chrome} Safari/537.36 Edg/143.0`],
    ['desktop', 'macOS', 'Safari', '(Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1'],
    ['desktop', 'Linux', 'Firefox', '(X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0'],
    ['unknown', 'unknown', 'unknown', 'curl/8.0'],
  ])('HU-CUE-001 · %s · %s · %s', (type, os, browser, userAgent) => {
    expect(parseDevice(`Mozilla/5.0 ${userAgent}`)).toEqual({ type, os, browser });
  });

  it('HU-CUE-001 · sin User-Agent', () => {
    expect(parseDevice()).toEqual({ type: 'unknown', os: 'unknown', browser: 'unknown' });
  });
});

describe('HU-CUE-001 · IP de quien llama', () => {
  const ipFrom = (headers: Record<string, string>, trustForwardedFor = false) =>
    clientIp((name) => headers[name], trustForwardedFor);

  it.each([
    ['1.1.1.1', '1.1.1.1'],
    [' 203.0.113.9 ', '203.0.113.9'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002::9', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['::ffff:203.0.113.9', '203.0.113.9'],
    ['::ffff:cb00:7109', '203.0.113.9'],
    ['0:0:0:0:0:FFFF:203.0.113.9', '203.0.113.9'],
  ])('HU-CUE-001 · %s cuenta como %s', (value, expected) => {
    expect(ipFrom({ 'cf-connecting-ip': value })).toBe(expected);
  });

  it.each([
    '',
    ' ',
    'x',
    '1.1.1',
    '256.1.1.1',
    '01.1.1.1',
    '1::2::3',
    'fe80::1%eth0',
    '1.1.1.1, 2.2.2.2',
  ])('HU-CUE-001 · "%s" no es una IP', (value) => {
    expect(ipFrom({ 'cf-connecting-ip': value })).toBeUndefined();
  });

  it('HU-CUE-001 · x-forwarded-for solo vale en local, y después de Cloudflare', () => {
    const forwarded = { 'x-forwarded-for': '2.2.2.2, 3.3.3.3' };
    expect(ipFrom(forwarded)).toBeUndefined();
    expect(ipFrom(forwarded, true)).toBe('2.2.2.2');
    expect(ipFrom({ ...forwarded, 'cf-connecting-ip': '1.1.1.1' }, true)).toBe('1.1.1.1');
    expect(ipFrom({}, true)).toBeUndefined();
  });
});
