import { describe, expect, it } from 'vitest';
import { checkPublicIp, maskIp, parseIp, reverseForDnsbl } from '../src/lib/ip-validation';

describe('parseIp', () => {
  it('parses IPv4', () => {
    expect(parseIp('8.8.8.8')?.normalized).toBe('8.8.8.8');
  });
  it('rejects malformed IPv4', () => {
    for (const s of ['1.2.3', '1.2.3.4.5', '256.1.1.1', '01.2.3.4', '1.2.3.-1', '', ' ', 'abc']) expect(parseIp(s)).toBeNull();
  });
  it('normalizes IPv6 per RFC 5952', () => {
    expect(parseIp('2001:0DB8:0000:0000:0000:0000:0000:0001')?.normalized).toBe('2001:db8::1');
    expect(parseIp('2606:4700:4700::1111')?.normalized).toBe('2606:4700:4700::1111');
    expect(parseIp('::1')?.normalized).toBe('::1');
  });
  it('maps ::ffff:a.b.c.d to IPv4', () => {
    const p = parseIp('::ffff:1.1.1.1');
    expect(p?.family).toBe(4);
    expect(p?.normalized).toBe('1.1.1.1');
  });
  it('rejects zone ids, brackets, double ::, overlong input', () => {
    for (const s of ['fe80::1%eth0', '[2001:db8::1]', '1::2::3', 'a'.repeat(80), '2001:db8:::1']) expect(parseIp(s)).toBeNull();
  });
  it('rejects non-string input', () => {
    expect(parseIp(123 as unknown)).toBeNull();
    expect(parseIp(null)).toBeNull();
  });
});

describe('checkPublicIp', () => {
  it('accepts public addresses', () => {
    for (const s of ['1.1.1.1', '8.8.8.8', '2606:4700:4700::1111', '2001:4860:4860::8888']) expect(checkPublicIp(s).ok).toBe(true);
  });
  it.each([
    ['10.0.0.1', 'private'],
    ['172.16.5.4', 'private'],
    ['192.168.1.1', 'private'],
    ['127.0.0.1', 'loopback'],
    ['169.254.1.1', 'link-local'],
    ['100.64.0.1', 'shared-cgnat'],
    ['192.0.2.10', 'documentation'],
    ['198.51.100.1', 'documentation'],
    ['203.0.113.7', 'documentation'],
    ['224.0.0.1', 'multicast'],
    ['240.0.0.1', 'reserved'],
    ['255.255.255.255', 'reserved'],
    ['0.0.0.0', 'unspecified'],
    ['198.18.0.1', 'benchmark'],
    ['::1', 'loopback'],
    ['::', 'unspecified'],
    ['fe80::1', 'link-local'],
    ['fd00::1', 'unique-local'],
    ['ff02::1', 'multicast'],
    ['2001:db8::1', 'documentation'],
    ['3fff::1', 'documentation'],
    ['2002::1', 'reserved'],
    ['::ffff:10.0.0.1', 'private'],
    ['not-an-ip', 'invalid'],
  ])('blocks %s as %s', (ip, reason) => {
    const r = checkPublicIp(ip);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe(reason);
  });
});

describe('maskIp', () => {
  it('masks IPv4 and IPv6', () => {
    expect(maskIp('203.0.113.45')).toBe('203.0.*.*');
    expect(maskIp('2001:db8:abcd:12::1')).toBe('2001:db8:abcd:****:****');
    expect(maskIp(null)).toBe('—');
    expect(maskIp('garbage')).toBe('***');
  });
});

describe('reverseForDnsbl', () => {
  it('reverses IPv4 octets', () => {
    expect(reverseForDnsbl(parseIp('192.0.2.1')!)).toBe('1.2.0.192');
  });
  it('reverses IPv6 nibbles', () => {
    const r = reverseForDnsbl(parseIp('2001:db8::1')!);
    expect(r.startsWith('1.0.0.0.')).toBe(true);
    expect(r.endsWith('8.b.d.0.1.0.0.2')).toBe(true);
    expect(r.split('.').length).toBe(32);
  });
});
