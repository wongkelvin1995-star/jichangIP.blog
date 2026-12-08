import { describe, expect, it } from 'vitest';
import { computeConsistency } from '../src/lib/scoring/consistency';
import { computeReputation, gradeFor } from '../src/lib/scoring/reputation';
import type { ReputationSignals } from '../src/lib/types';

const clean: ReputationSignals = {
  abuse: { confidence: 0, totalReports: 0, distinctUsers: 0, lastReportedAt: null },
  anonymity: { tor: false, vpn: false, proxy: false, relay: false },
  hosting: false,
  blacklist: { checked: ['Example BL'], listed: [] },
};

const none: ReputationSignals = {
  abuse: null,
  anonymity: { tor: null, vpn: null, proxy: null, relay: null },
  hosting: null,
  blacklist: null,
};

describe('computeReputation', () => {
  it('full coverage, no signals → 100, not provisional', () => {
    const r = computeReputation(clean);
    expect(r.coverage).toBe(1);
    expect(r.score).toBe(100);
    expect(r.provisional).toBe(false);
    expect(r.grade?.key).toBe('excellent');
    expect(r.range).toEqual({ min: 100, max: 100 });
  });

  it('missing data is NOT counted as zero risk: no data → no score', () => {
    const r = computeReputation(none);
    expect(r.coverage).toBe(0);
    expect(r.score).toBeNull();
    expect(r.grade).toBeNull();
    expect(r.range).toEqual({ min: 0, max: 100 });
  });

  it('coverage below 70% hides numeric score', () => {
    // 只有 Tor 列表 + 滥用 = 10 + 35 = 45%
    const r = computeReputation({ ...none, abuse: clean.abuse, anonymity: { tor: false, vpn: null, proxy: null, relay: null } });
    expect(r.coverage).toBeCloseTo(0.45);
    expect(r.score).toBeNull();
  });

  it('70%–99% coverage → provisional score with range', () => {
    // 滥用 35 + 托管 15 + 黑名单 20 + Tor 10 = 80%
    const r = computeReputation({ ...clean, anonymity: { tor: false, vpn: null, proxy: null, relay: null } });
    expect(r.coverage).toBeCloseTo(0.8);
    expect(r.score).toBe(100);
    expect(r.provisional).toBe(true);
    // 未覆盖 proxy(20)+vpn(15)+relay(5)=40 → 组封顶 30
    expect(r.range).toEqual({ min: 70, max: 100 });
  });

  it('hosting deducts 15, explained', () => {
    const r = computeReputation({ ...clean, hosting: true });
    expect(r.score).toBe(85);
    expect(r.deductions.find((d) => d.dimension === 'hosting')?.points).toBe(15);
  });

  it('abuse tiers', () => {
    const at = (c: number, n = 0) => computeReputation({ ...clean, abuse: { confidence: c, totalReports: n, distinctUsers: 0, lastReportedAt: null } }).score;
    expect(at(100)).toBe(65);
    expect(at(60)).toBe(75);
    expect(at(30)).toBe(85);
    expect(at(5)).toBe(92);
    expect(at(0, 2)).toBe(97);
  });

  it('anonymity group is de-duplicated and capped at 30', () => {
    const r = computeReputation({ ...clean, anonymity: { tor: true, vpn: true, proxy: true, relay: true } });
    expect(r.verifiedDeduction).toBe(30);
    expect(r.score).toBe(70);
    const sum = r.deductions.filter((d) => d.dimension === 'anonymity').reduce((s, d) => s + d.points, 0);
    expect(sum).toBe(30);
  });

  it('blacklist: dedupe list names, cap 20', () => {
    const r = computeReputation({ ...clean, blacklist: { checked: ['A', 'B', 'C'], listed: ['A', 'A', 'B', 'C'] } });
    expect(r.dimensions.find((d) => d.key === 'blacklist')?.verifiedDeduction).toBe(20);
    expect(r.score).toBe(80);
  });

  it('worst case never goes below 0', () => {
    const r = computeReputation({
      abuse: { confidence: 100, totalReports: 999, distinctUsers: 50, lastReportedAt: null },
      anonymity: { tor: true, vpn: true, proxy: true, relay: true },
      hosting: true,
      blacklist: { checked: ['A', 'B'], listed: ['A', 'B'] },
    });
    expect(r.score).toBe(0);
    expect(r.grade?.key).toBe('strong');
  });

  it('grade boundaries', () => {
    expect(gradeFor(95).key).toBe('excellent');
    expect(gradeFor(94).key).toBe('good');
    expect(gradeFor(85).key).toBe('good');
    expect(gradeFor(84).key).toBe('attention');
    expect(gradeFor(70).key).toBe('attention');
    expect(gradeFor(69).key).toBe('elevated');
    expect(gradeFor(50).key).toBe('elevated');
    expect(gradeFor(49).key).toBe('strong');
  });
});

describe('computeConsistency', () => {
  const base = {
    exitIps: [] as string[],
    exitCountry: 'JP',
    dnsResolverCountries: null,
    webrtcPublicIps: null,
    ipv4: undefined,
    ipv6: undefined,
    geoCountries: [] as string[],
  };

  it('nothing measurable → no score (unknown is not pass)', () => {
    const r = computeConsistency(base);
    expect(r.score).toBeNull();
    expect(r.items.every((i) => !i.applicable)).toBe(true);
  });

  it('webrtc with no public candidates is not applicable', () => {
    const r = computeConsistency({ ...base, webrtcPublicIps: [] });
    expect(r.items.find((i) => i.key === 'webrtc')?.applicable).toBe(false);
  });

  it('webrtc exposing a different IP scores 0 on that item', () => {
    const r = computeConsistency({ ...base, exitIps: ['198.51.100.1', '198.51.100.1'], webrtcPublicIps: ['203.0.113.9'], geoCountries: ['JP', 'JP'] });
    expect(r.items.find((i) => i.key === 'webrtc')?.value).toBe(0);
    // multiExit 25*1 + webrtc 20*0 + geo 15*1 = 40/60
    expect(r.score).toBe(67);
  });

  it('DNS resolver in another country is neutral (0.5), not 0', () => {
    const r = computeConsistency({ ...base, exitIps: ['198.51.100.1', '198.51.100.1'], dnsResolverCountries: ['US'], geoCountries: ['JP', 'JP'] });
    expect(r.items.find((i) => i.key === 'dns')?.value).toBe(0.5);
  });

  it('single-stack is consistent', () => {
    const r = computeConsistency({ ...base, ipv4: { ip: '198.51.100.1', country: 'JP' }, ipv6: null });
    expect(r.items.find((i) => i.key === 'ipFamilies')?.value).toBe(1);
  });
});
