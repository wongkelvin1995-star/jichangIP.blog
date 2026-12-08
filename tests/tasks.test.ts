import { describe, expect, it } from 'vitest';
import { deriveIntelTasks, providerStateToStatus } from '../src/lib/client/tasks';
import type { IntelligenceResult, ProviderRun } from '../src/lib/types';

const run = (id: ProviderRun['id'], state: ProviderRun['state'], message = ''): ProviderRun => ({
  id,
  name: id,
  state,
  latencyMs: null,
  message,
  thirdParty: id !== 'cloudflare',
  docs: '',
});

function intel(providers: ProviderRun[], over: Partial<IntelligenceResult> = {}): IntelligenceResult {
  return {
    subject: { ip: '203.0.113.1', family: 4, mode: 'manual' },
    observedAt: '2026-12-07T00:00:00Z',
    scoringVersion: '1.0.0',
    providers,
    asn: { number: null, org: null, source: null },
    geo: [],
    rdap: null,
    ipType: { value: 'unknown', basis: [] },
    usageTypeRaw: null,
    signals: { abuse: null, anonymity: { tor: null, vpn: null, proxy: null, relay: null }, hosting: null, blacklist: null },
    ...over,
  };
}

const ALL = ['cloudflare', 'ipinfo', 'maxmind', 'abuseipdb', 'rdap', 'tor', 'dnsbl'] as const;

describe('providerStateToStatus', () => {
  it('只有 ok 映射为通过', () => {
    expect(providerStateToStatus('ok')).toBe('pass');
    expect(providerStateToStatus('not_configured')).toBe('not_configured');
    expect(providerStateToStatus('timeout')).toBe('timeout');
    expect(providerStateToStatus('error')).toBe('unknown');
    expect(providerStateToStatus('skipped')).toBe('unsupported');
  });
});

describe('deriveIntelTasks：缺失数据绝不计为通过', () => {
  for (const state of ['not_configured', 'timeout', 'error'] as const) {
    it(`全部数据源 ${state} 时没有任何任务为 pass`, () => {
      const tasks = deriveIntelTasks(intel(ALL.map((id) => run(id, state, state))));
      const statuses = Object.values(tasks).map((t) => t!.status);
      expect(statuses.length).toBeGreaterThan(0);
      expect(statuses).not.toContain('pass');
    });
  }

  it('全部未配置时显示“数据源未配置”而不是“未知”', () => {
    const tasks = deriveIntelTasks(intel(ALL.map((id) => run(id, 'not_configured'))));
    expect(tasks.abuse?.status).toBe('not_configured');
    expect(tasks.blacklist?.status).toBe('not_configured');
  });

  it('任一数据源超时时显示“请求超时”', () => {
    const tasks = deriveIntelTasks(intel([run('abuseipdb', 'timeout', '4000ms')]));
    expect(tasks.abuse?.status).toBe('timeout');
  });

  it('只有 1 个定位来源时不能判定为一致', () => {
    const tasks = deriveIntelTasks(
      intel([run('cloudflare', 'ok')], { geo: [{ source: 'cloudflare', country: 'JP', region: null, city: null }] }),
    );
    expect(tasks.geo?.status).toBe('unknown');
  });

  it('两个定位来源国家一致时通过', () => {
    const tasks = deriveIntelTasks(
      intel([run('cloudflare', 'ok'), run('ipinfo', 'ok')], {
        geo: [
          { source: 'cloudflare', country: 'JP', region: null, city: null },
          { source: 'ipinfo', country: 'JP', region: null, city: null },
        ],
      }),
    );
    expect(tasks.geo?.status).toBe('pass');
  });
});
